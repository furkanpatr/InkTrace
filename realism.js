'use strict'

// Separable running sums keep the blur cost independent of the radius.
function realismLayers(gray,w,h,rgba){
 const scratch=new Float32Array(gray.length)
 function blur(src,r){
  const dst=new Float32Array(gray.length)
  for(let y=0;y<h;y++){
   const offset=y*w
   let sum=0
   for(let x=-r;x<w;x++){
    if(x+r<w)sum+=src[offset+x+r]
    if(x>r)sum-=src[offset+x-r-1]
    if(x>=0)scratch[offset+x]=sum/(Math.min(x+r,w-1)-Math.max(x-r,0)+1)
   }
  }
  for(let x=0;x<w;x++){
   let sum=0
   for(let y=-r;y<h;y++){
    if(y+r<h)sum+=scratch[(y+r)*w+x]
    if(y>r)sum-=scratch[(y-r-1)*w+x]
    if(y>=0)dst[y*w+x]=sum/(Math.min(y+r,h-1)-Math.max(y-r,0)+1)
   }
  }
  return dst
 }
 const scale=Math.max(w,h)/600
 const fine=blur(gray,Math.max(1,Math.round(scale)))
 const mid=blur(fine,Math.max(2,Math.round(4*scale)))
 const broad=blur(blur(mid,Math.max(3,Math.round(14*scale))),Math.max(3,Math.round(18*scale)))
 const hist=new Uint32Array(256)
 for(const v of gray)hist[v]++
 function quantile(q){
  let left=gray.length*q
  for(let i=0;i<256;i++)if((left-=hist[i])<=0)return i
 }
 // A strand is continuous along its axis and has contrast across it.
 // Compare opposite samples to distinguish that pattern from isolated grain.
 const strands=new Int8Array(gray.length)
 const step=Math.max(1,Math.round(scale*.8))
 const axes=[step,w*step,(w+1)*step,(w-1)*step]
 for(let y=step;y<h-step;y++)for(let x=step;x<w-step;x++){
  const i=y*w+x, v=gray[i]
  let best=0
  for(let k=0;k<4;k++){
   const along=axes[k],across=axes[k^1]
   const error=Math.abs(v-gray[i-along])+Math.abs(v-gray[i+along])
   const a=gray[i-across]-v,b=gray[i+across]-v
   if(a*b<=0)continue
   const signal=Math.min(Math.abs(a),Math.abs(b))-.55*error
   if(signal>Math.abs(best))best=a>0?signal:-signal
  }
  strands[i]=Math.round(Math.max(-48,Math.min(48,best)))
 }
 const background=borderMask(rgba,w,h,blur,gray,fine,strands)
 return {fine,mid,broad,background,strands,low:Math.min(55,quantile(.018)),high:Math.max(178,quantile(.96))}
}

// Compare border colours with the centre. Flood only from the outside,
// so matching details enclosed by the subject survive.
function borderMask(data,w,h,blur,gray,fine,strands){
 const n=w*h, rim=new Float32Array(4096), core=new Float32Array(4096)
 const bins=new Uint16Array(n), queue=new Uint32Array(n), mask=new Uint8Array(n)
 const chroma=new Uint8Array(n),grain=new Uint8Array(n)
 let coreColour=0,rimColour=0,coreDetail=0,rimDetail=0
 let coreRG=0,rimRG=0
 let tail=0,inside=0,outside=0
 for(let i=0;i<n;i++){
  const x=i%w,y=Math.floor(i/w),j=4*i
  const bin=bins[i]=(data[j]>>4)*256+(data[j+1]>>4)*16+(data[j+2]>>4)
  const d=Math.max(Math.abs((x+.5)/w-.5),Math.abs((y+.5)/h-.5))
  if(d>.44)rimRG+=data[j]-data[j+1]
  if(d<.22)coreRG+=data[j]-data[j+1]
  chroma[i]=Math.max(data[j],data[j+1],data[j+2])-Math.min(data[j],data[j+1],data[j+2])
  grain[i]=Math.abs(gray[i]-fine[i])
  if(d>.44){rim[bin]++;outside++;rimColour+=chroma[i];rimDetail+=grain[i]}
  if(d<.22){core[bin]++;inside++;coreColour+=chroma[i];coreDetail+=grain[i]}
 }
 if(!inside||!outside)return mask
 const radius=Math.max(1,Math.round(Math.max(w,h)/175))
 const texture=blur(grain,radius*2)
 const focus=coreDetail/inside
 const vivid=focus<3 && coreColour/inside>40 && coreColour/inside>3*rimColour/outside
 const defocused=focus>5&&focus>3*rimDetail/outside&&
  coreColour/inside>Math.max(30,1.6*rimColour/outside)
 const darkBackdrop=rim[0]>.35*outside
 const busyRim=rimDetail/outside>focus && rimDetail/outside>4
 const likely=new Uint8Array(4096)
 for(let k=0;k<4096;k++){
  let a=0,b=0
  for(let r=-1;r<=1;r++)for(let g=-1;g<=1;g++)for(let v=-1;v<=1;v++){
   const red=(k>>8)+r,green=((k>>4)&15)+g,blue=(k&15)+v
   if(red<0||red>15||green<0||green>15||blue<0||blue>15)continue
   const t=k+r*256+g*16+v
   a+=rim[t];b+=core[t]
  }
  likely[k]=a/outside>.00012+1.32*b/inside
 }
 function visit(i){
  if(mask[i])return
  // Keep textured dark hair and fabric against a similarly dark flat backdrop.
  if(darkBackdrop&&texture[i]>1.2)return
  if(vivid ? chroma[i]<coreColour/inside*.6 : likely[bins[i]]){
   mask[i]=1;queue[tail++]=i
  }
 }
 for(let x=0;x<w;x++){visit(x);visit(n-w+x)}
 for(let y=0;y<n;y+=w){visit(y);visit(y+w-1)}
 for(let head=0;head<tail;head++){
  const i=queue[head]
  if(i%w)visit(i-1)
  if(i%w<w-1)visit(i+1)
  if(i>=w)visit(i-w)
  if(i<n-w)visit(i+w)
 }
 if(tail>(vivid ? .97 : .87)*n||tail<.06*n)return null
 const density=blur(mask,radius*2)
 for(let i=0;i<n;i++){
  if(density[i]>.62)mask[i]=1
  if(density[i]<.28)mask[i]=0
 }
 // Track connected foreground regions. Only reject peripheral fragments
 // when there is a clear central subject to compare them with.
 let anchor=0,anchorSize=0
 const fragments=[]
 for(let i=0;i<n;i++){
  if(mask[i])continue
  mask[i]=2
  queue[0]=i
  tail=1
  let central=0
  for(let head=0;head<tail;head++){
   const j=queue[head]
   if(Math.abs(j%w-w/2)<.22*w&&Math.abs(Math.floor(j/w)-h/2)<.22*h)central++
   if(j%w)collect(j-1)
   if(j%w<w-1)collect(j+1)
   if(j>=w)collect(j-w)
   if(j<n-w)collect(j+w)
  }
  const minArea=vivid ? .018 : .004
  if(tail<n*minArea){
   for(let j=0;j<tail;j++)mask[queue[j]]=1
  }else if(central>anchor){
   anchor=central;anchorSize=tail
  }else if(!central)fragments.push({start:i,size:tail})
 }
 function collect(i){
  if(!mask[i]){mask[i]=2;queue[tail++]=i}
 }
 if(!mask.includes(2))return null
 // Estimate crop contact before discarding fragments, so clearing one edge
 // cannot change how strongly the opposite edge is feathered.
 let contact=0
 for(let x=0;x<w;x++)contact+=(mask[x]===2)+(mask[n-w+x]===2)
 for(let y=0;y<n;y+=w)contact+=(mask[y]===2)+(mask[y+w-1]===2)
 if(anchor>inside*.2){
  for(const {start,size} of fragments){
   // In monochrome portraits, disconnected clothes may flank a pale beard.
   const portraitLike=coreColour/inside<15 && focus>3
   const limit=vivid ? .45 : busyRim ? .12 : portraitLike ? .025 : .05
   if(size>anchorSize*limit)continue
   mask[start]=1
   tail=1;queue[0]=start
   for(let head=0;head<tail;head++){
    const j=queue[head]
    if(j%w)discard(j-1)
    if(j%w<w-1)discard(j+1)
    if(j>=w)discard(j-w)
    if(j<n-w)discard(j+w)
   }
  }
 }
 function discard(i){
  if(mask[i]===2){mask[i]=1;queue[tail++]=i}
 }
 for(let i=0;i<n;i++)if(mask[i]===2)mask[i]=0
 // Refine mixed boundary pixels with local colour evidence while leaving
 // the interior intact, including enclosed highlights and fine markings.
 const soft=blur(mask,Math.max(1,Math.round(radius*.7)))
 for(let i=0;i<n;i++){
  const t=soft[i]
  if(t===0||t===1)continue
  const bin=bins[i],a=rim[bin]/outside,b=core[bin]/inside
  const evidence=(a-b)/(a+b+.0003)
  soft[i]=t+t*(1-t)*evidence*.85
 }
 // In a tight crop the subject itself contributes to the border palette.
 // Feather the mask into nearby foreground instead of cutting across it.
 const closeup=Math.min(1,Math.max(0,(contact/(2*w+2*h)-.06)*8))
 if(closeup&&!vivid&&!darkBackdrop&&!busyRim){
  const surround=blur(mask,Math.max(2,Math.round(Math.min(w,h)*.18)))
  for(let i=0;i<n;i++){
   const keep=Math.max(0,Math.min(1,(.81-surround[i])*2.55))
   soft[i]*=1-closeup*keep
  }
 }
 // Grass and other textured surrounds may contain small colour islands
 // touching the silhouette. Test their neighbourhood against the core palette.
 if(busyRim){
  const difference=coreRG/inside-rimRG/outside
  for(let i=0;i<n;i++){
   const k=bins[i]
   const chromatic=(data[i*4]-data[i*4+1]-rimRG/outside)*Math.sign(difference)
   grain[i]=Math.abs(difference)>18 ? +(chromatic>Math.abs(difference)*.55)
    : +(core[k]/inside>rim[k]/outside+.0001)
  }
  const support=blur(grain,radius*3)
  const nearby=blur(mask,radius*6)
  for(let i=0;i<n;i++){
   grain[i]=+(nearby[i]>.45 && texture[i]<focus*.55 && gray[i]>105)
  }
  const lowContrast=blur(grain,radius*2)
  for(let i=0;i<n;i++){
   const away=Math.max(0,Math.min(1,1.5-support[i]*4))
   // A blurred patch at the frame edge can share the subject's colours.
   const x=i%w,y=Math.floor(i/w)
   const margin=Math.min(x,w-1-x,y,h-1-y)
   const border=Math.max(0,1-margin/(radius*14))
   const blurred=Math.max(0,1-texture[i]/focus)
   const peripheral=Math.max(0,Math.min(1,(nearby[i]-.25)*3))
   const pale=Math.max(0,Math.min(1,(gray[i]-80)/50))
   const flat=Math.min(1,lowContrast[i]*2.4)
   soft[i]=Math.max(soft[i],away*pale,border*blurred,peripheral*flat*pale)
  }
 }
 if(defocused&&!vivid){
  // Sparse edges (a shelf or a whisker) do not imply an entire patch
  // is in focus. Estimate support from a denser field of local detail.
  for(let i=0;i<n;i++)grain[i]=grain[i]>focus*.42?1:0
  const nearDetail=blur(grain,radius*3)
  // Learn the colour of in-focus texture, rather than treating a single
  // sharp whisker as proof that the wall behind it is foreground.
  const focused=new Float32Array(4096),total=new Uint32Array(4096)
  for(let i=0;i<n;i++){
   total[bins[i]]++
   if(nearDetail[i]>.5)focused[bins[i]]++
  }
  for(let i=0;i<n;i++){
   const k=bins[i]
   grain[i]=Math.round(255*Math.min(1,(focused[k]+1)*1.65/(total[k]+4)))
  }
  const colour=blur(grain,radius*2)
  // Estimate the local backdrop without giving thin bright strands extra weight.
  const local=blur(gray,radius*3)
  for(let i=0;i<n;i++){
   const support=.25*nearDetail[i]+.55*colour[i]/255+.20*local[i]/255
   const falloff=Math.max(0,Math.min(1,(.57-support)/.22))
   soft[i]=Math.max(soft[i],falloff*falloff*(3-2*falloff))
  }
  // Smooth away isolated patches but retain narrow, well aligned light
  // strokes (e.g. whiskers) near the boundary of the subject.
  for(let i=0;i<n;i++)grain[i]=soft[i]<.35?1:0
  const proximity=blur(grain,radius*5)
  for(let i=0;i<n;i++){
   const distance=Math.max(0,1-proximity[i]*7)
   soft[i]=Math.max(soft[i],distance)
   if(strands[i]<-10&&gray[i]>local[i]+18&&proximity[i]>.01){
    soft[i]=Math.min(soft[i],.68)
   }
  }
 }
 return soft
}

// Keep dark local texture in a separate layer from broad grey washes.
// Return black ink opacity for both the paper and transparent previews.
function realismInk(gray,w,h,layers,detail,shade,fade,clean,widthCm=12){
 const {fine,mid,broad,low,high,background,strands}=layers
 const opacity=new Uint8ClampedArray(gray.length)
 const gain=1/(high-low)
 const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
 const small=smooth((16-widthCm)/13)
 for(let y=0,i=0;y<h;y++){
  const dy=(2*y+1)/h-1
  for(let x=0;x<w;x++,i++){
   const dx=(2*x+1)/w-1
   const distance=dx*dx+dy*dy
   const feather=clean&&background ? .007 : .012
   const edge=fade?smooth((1.14-distance)/(feather*fade)):1
   const strand=strands[i],coherent=smooth(Math.abs(strand)/9)
   const quiet=1-smooth(Math.abs(gray[i]-fine[i])/18)
   const blend=(.25*quiet+.55*small)*(1-.8*coherent)
   const lum=fine[i]+.45*(1-blend)*(gray[i]-fine[i])
   const tone=Math.max(0,(high-lum)*gain)
   const light=smooth((lum-160)/80)
   const micro=(fine[i]-gray[i])*1.25*(1-blend)+(mid[i]-fine[i])*(1.08-.28*small)
   // Lift faint strands without sharpening strong edges or flat white paper.
   const lift=light*1.65*smooth((Math.abs(micro)-.4)/2)/(1+Math.abs(micro)/12)
   const texture=micro*(1+lift)+(broad[i]-mid[i])*.71+strand*(.52-.32*small)
   const wash=shade*.011*(tone+.08*tone*(1-tone))
   const line=texture*gain*detail*.020
   const bg=clean&&background?background[i]:0
   const outline=bg*(1-bg)*.95*smooth(Math.abs(micro)/8)
   const ink=line>=0?wash+line:wash+line/(1-line/(wash+.001))
   opacity[i]=255*edge*Math.min(1,Math.max(0,ink)*(1-smooth(bg))+outline)
  }
 }
 return opacity
}
