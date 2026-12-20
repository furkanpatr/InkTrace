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
 const background=borderMask(rgba,w,h,blur)
 return {fine,mid,broad,background,low:Math.min(55,quantile(.018)),high:Math.max(178,quantile(.96))}
}

// Compare border colours with the centre. Flood only from the outside,
// so matching details enclosed by the subject survive.
function borderMask(data,w,h,blur){
 const n=w*h, rim=new Float32Array(4096), core=new Float32Array(4096)
 const bins=new Uint16Array(n), queue=new Uint32Array(n), mask=new Uint8Array(n)
 let tail=0,inside=0,outside=0
 for(let i=0;i<n;i++){
  const x=i%w,y=Math.floor(i/w),j=4*i
  const bin=bins[i]=(data[j]>>4)*256+(data[j+1]>>4)*16+(data[j+2]>>4)
  const d=Math.max(Math.abs((x+.5)/w-.5),Math.abs((y+.5)/h-.5))
  if(d>.44){rim[bin]++;outside++}
  if(d<.22){core[bin]++;inside++}
 }
 if(!inside||!outside)return mask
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
  if(!mask[i]&&likely[bins[i]]){mask[i]=1;queue[tail++]=i}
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
 if(tail>.87*n||tail<.06*n)return null
 const radius=Math.max(1,Math.round(Math.max(w,h)/175))
 const density=blur(mask,radius*2)
 for(let i=0;i<n;i++){
  if(density[i]>.62)mask[i]=1
  if(density[i]<.28)mask[i]=0
 }
 // Discard small isolated background remnants without touching enclosed
 // details such as pupils or markings within the main foreground.
 for(let i=0;i<n;i++){
  if(mask[i])continue
  mask[i]=2
  queue[0]=i
  tail=1
  for(let head=0;head<tail;head++){
   const j=queue[head]
   if(j%w)collect(j-1)
   if(j%w<w-1)collect(j+1)
   if(j>=w)collect(j-w)
   if(j<n-w)collect(j+w)
  }
  if(tail<n*.004)for(let j=0;j<tail;j++)mask[queue[j]]=1
 }
 function collect(i){
  if(!mask[i]){mask[i]=2;queue[tail++]=i}
 }
 if(!mask.includes(2))return null
 for(let i=0;i<n;i++)if(mask[i]===2)mask[i]=0
 const soft=blur(mask,Math.max(1,Math.round(radius*.7)))
 // In a tight crop the subject itself contributes to the border palette.
 // Feather the mask into nearby foreground instead of cutting across it.
 let contact=0
 for(let x=0;x<w;x++)contact+=2-mask[x]-mask[n-w+x]
 for(let y=0;y<n;y+=w)contact+=2-mask[y]-mask[y+w-1]
 const closeup=Math.min(1,Math.max(0,(contact/(2*w+2*h)-.06)*8))
 if(closeup){
  const surround=blur(mask,Math.max(2,Math.round(Math.min(w,h)*.18)))
  for(let i=0;i<n;i++){
   const keep=Math.max(0,Math.min(1,(.81-surround[i])*2.55))
   soft[i]*=1-closeup*keep
  }
 }
 return soft
}

// Keep dark local texture in a separate layer from broad grey washes.
// Return black ink opacity for both the paper and transparent previews.
function realismInk(gray,w,h,layers,detail,shade,fade,clean){
 const {fine,mid,broad,low,high,background}=layers
 const opacity=new Uint8ClampedArray(gray.length)
 const gain=1/(high-low)
 const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
 for(let y=0,i=0;y<h;y++){
  const dy=(2*y+1)/h-1
  for(let x=0;x<w;x++,i++){
   const dx=(2*x+1)/w-1
   const distance=dx*dx+dy*dy
   const feather=clean&&background ? .007 : .012
   const edge=fade?smooth((1.14-distance)/(feather*fade)):1
   const lum=.55*fine[i]+.45*gray[i]
   const tone=Math.max(0,(high-lum)*gain)
   const light=smooth((lum-160)/80)
   const micro=(fine[i]-gray[i])*1.25+(mid[i]-fine[i])*1.08
   // Lift faint strands without sharpening strong edges or flat white paper.
   const lift=light*1.65*smooth((Math.abs(micro)-.4)/2)/(1+Math.abs(micro)/12)
   const texture=micro*(1+lift)+(broad[i]-mid[i])*.74
   const wash=shade*.011*(tone*(.52+.48*tone)+.5*tone*Math.max(0,1-tone))
   const line=texture*gain*detail*.020
   const bg=clean&&background?background[i]:0
   const outline=bg*(1-bg)*.95*smooth(Math.abs(micro)/8)
   const ink=line>=0?wash+line:wash+line/(1-line/(wash+.001))
   opacity[i]=255*edge*Math.min(1,Math.max(0,ink)*(1-smooth(bg))+outline)
  }
 }
 return opacity
}
