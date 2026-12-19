'use strict'

// Estimate the local contrast of dark ink on a photograph. This is not
// a skin-tone classifier. The reference changes across the image.
;(()=>{
  function box(a,w,h,r){
    const tmp=new Float32Array(a.length),out=new Float32Array(a.length)
    for(let y=0;y<h;y++){
      let sum=0
      const i=y*w
      for(let x=-r;x<w;x++){
        if(x+r<w)sum+=a[i+x+r]
        if(x>r)sum-=a[i+x-r-1]
        if(x>=0)tmp[i+x]=sum/(Math.min(w-1,x+r)-Math.max(0,x-r)+1)
      }
    }
    for(let x=0;x<w;x++){
      let sum=0
      for(let y=-r;y<h;y++){
        if(y+r<h)sum+=tmp[(y+r)*w+x]
        if(y>r)sum-=tmp[(y-r-1)*w+x]
        if(y>=0)out[y*w+x]=sum/(Math.min(h-1,y+r)-Math.max(0,y-r)+1)
      }
    }
    return out
  }

  // Maxima on opposite sides reject one-sided boundaries such as the
  // silhouette of an arm against dark clothing. Use a monotone queue.
  function background(a,w,h,r){
    const ref=new Uint8Array(a.length)
    const q=new Int32Array(Math.max(w,h))
    function scan(first,len,step){
      let head=0,end=0
      for(let j=0,i=first;j<len;j++,i+=step){
        if(head<end&&q[head]<j-r)head++
        while(head<end&&a[first+step*q[end-1]]<=a[i])end--
        q[end++]=j
        ref[i]=a[first+step*q[head]]
      }
    }
    for(let y=0;y<h;y++)scan(y*w,w,1)
    const left=ref.slice()
    for(let y=0;y<h;y++)scan(y*w+w-1,w,-1)
    for(let i=0;i<a.length;i++)left[i]=Math.min(left[i],ref[i])
    for(let x=0;x<w;x++)scan(x,h,w)
    const top=ref.slice()
    for(let x=0;x<w;x++)scan(x+w*(h-1),h,-w)
    for(let i=0;i<a.length;i++)ref[i]=Math.max(left[i],Math.min(top[i],ref[i]))
    return ref
  }

  function clean(mask,w,h,min,border=false){
    const queue=new Int32Array(mask.length)
    for(let i=0;i<mask.length;i++){
      if(mask[i]!==1)continue
      queue[0]=i;mask[i]=2
      let end=1,touches=0
      for(let j=0;j<end;j++){
        const p=queue[j],x=p%w
        if(x===0||x===w-1||p<w||p>=mask.length-w)touches++
        for(let row=p-w;row<=p+w;row+=w){
          for(let k=row-(x>0);k<=row+(x<w-1);k++){
            if(mask[k]===1){queue[end++]=k;mask[k]=2}
          }
        }
      }
      if(end<min||(border&&touches>Math.max(3,Math.sqrt(end)*.48)&&end<mask.length*.09))for(let j=0;j<end;j++)mask[queue[j]]=0
    }
    for(let i=0;i<mask.length;i++)mask[i]>>=1
    return mask
  }

  // Pick an extraction preset from stroke morphology, not object recognition.
  window.suggestStyle=function(gray,w,h){
   if(Math.min(w,h)<16)return 'auto'
   const size=Math.min(w,h),r=Math.max(4,Math.round(.035*size)),a=box(gray,w,h,1),bg=background(a,w,h,r)
   const ink=new Uint8Array(w*h)
   const broad=background(a,w,h,Math.max(14,Math.round(.18*size)))
   let fine=0,rough=0,solid=0,count=0,dots=0,mirror=0,wide=0
   for(let i=0;i<ink.length;i++){
     ink[i]=bg[i]-a[i]>Math.max(14,bg[i]*.21)?1:0
     count+=ink[i]
     if(broad[i]-a[i]>Math.max(24,broad[i]*.45)&&!ink[i])wide++

   }
   const density=box(ink,w,h,Math.max(2,Math.round(r*.45)))
   for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x,v=gray[i]
    if(ink[i]){
      if(density[i]>.74)solid++
      if(density[i]<.42)fine++
      mirror+=ink[y*w+w-1-x]
    }
    if(a[i]-v>13&&v<gray[i-1]&&v<=gray[i+1]&&v<gray[i-w]&&v<=gray[i+w])dots++
    if(Math.abs(gray[i+1]-v)>24||Math.abs(gray[i+w]-v)>24)rough++
   }
   const n=w*h
   const coverage=count/n
   if(coverage<.008&&wide/n<.04)return 'auto'
   if(coverage<.12&&wide/n>.1)return 'tribal'
   if(!count)return 'auto'
   if(fine/count>.45&&dots/n>.008)return 'dotwork'
   if(coverage<.13)return w>h*1.4?'script':'fine'
   if(mirror/count>.42&&solid/count>.14)return 'blackwork'
   if(solid/count<.09){
     if(coverage>.24&&rough/n>.2)return 'mandala'
     return mirror/count>.28?'geometry':'fine'
   }
   if(rough/n<.1)return 'portrait'
   return coverage>.26?'animal':'botanical'
  }

  // Reject unsupported marks as whole components to avoid cutting through
  // connected veins. Broad, smooth shadows lack a two-sided dark ridge.
  window.cleanPhoto=function(mask,gray,w,h,style,removeBackground,reduceShadows){
   if(!removeBackground&&!reduceShadows)return mask
   const size=Math.min(w,h),r=Math.max(5,Math.round(size*.06))
   const density=removeBackground?box(mask,w,h,r):null
   const local=reduceShadows?background(gray,w,h,Math.max(3,Math.round(size*.025))):null
   const out=mask.slice(),queue=new Int32Array(mask.length)
   const dotted=style==='dotwork'
   // Ignore isolated side clutter only if the subject is denser elsewhere.
   let maxDensity=0
   if(density)for(const value of density)maxDensity=Math.max(maxDensity,value)
   for(let i=0;i<out.length;i++){
     if(out[i]!==1)continue
     let end=1,anchors=0,outer=true,peak=0,minX=w,maxX=0,minY=h,maxY=0
     out[i]=3;queue[0]=i
     for(let j=0;j<end;j++){
       const p=queue[j],x=p%w,y=Math.floor(p/w)
       minX=Math.min(minX,x);maxX=Math.max(maxX,x)
       minY=Math.min(minY,y);maxY=Math.max(maxY,y)
       if(x>w*.14&&x<w*.86&&y>h*.12&&y<h*.88)outer=false
       if(density)peak=Math.max(peak,density[p])
       if(local&&local[p]-gray[p]>Math.max(10,local[p]*.14))anchors++
       for(let row=p-w;row<=p+w;row+=w){
         for(let k=row-(x>0);k<=row+(x<w-1);k++){
           if(out[k]===1){out[k]=3;queue[end++]=k}
         }
       }
     }
     const side=maxX<w*.10||minX>w*.90
     const vertical=maxY-minY>r*2&&maxY-minY>5*(maxX-minX)
     const sparse=peak<(dotted ? .025 : .055)&&end<r*6
     const accent=(style==='fine'||style==='script')&&end<r*3&&maxX-minX<r&&maxY-minY<r
     const stray=removeBackground&&!accent&&outer&&peak<maxDensity*.75&&
       (sparse||side&&!dotted&&(vertical||peak<maxDensity*.4))
     const shade=reduceShadows&&!dotted&&anchors<end*.04&&end<r*9
     if(stray||shade)for(let j=0;j<end;j++)out[queue[j]]=0
   }
   for(let i=0;i<out.length;i++)if(out[i]===3)out[i]=1
   return out
  }

  window.photoInk=function(gray,rgba,w,h,style,detail,confidence,smoothness=2){
    const n=w*h,out=new Uint8Array(n)
    const signal=new Uint8Array(n)
    // A dark, cool pigment usually attenuates red more than warm skin.
    // Neutral inputs keep their full luminance information.
    for(let i=0;i<n;i++)signal[i]=Math.round(.72*rgba[4*i]+.28*gray[i])
    // Let model evidence adjust the local threshold only near a candidate.
    const adjustment=i=>confidence ? (confidence[i]-.64)*.09 : 0
    const size=Math.min(w,h),bias=(detail-60)/100
    const extraNoiseFilter=Math.max(0,smoothness-1)*.009
    if(style==='blackwork'||style==='tribal'){
      const smooth=box(signal,w,h,1)
      const ref=background(smooth,w,h,Math.max(18,Math.round(size*.18)))
      for(let i=0;i<n;i++){
        const red=rgba[4*i],blue=rgba[4*i+2]
        const value=.7*signal[i]+.3*smooth[i]
        const green=rgba[4*i+1]
        const warmth=Math.max(0,red-green, (red-blue)*.35)
        const cool=green-red>2
        const gain=ref[i]-value
        if(Math.abs(red-blue)<12&&Math.abs(red-green)<12&&gain<value*.38)continue
        if(gain>Math.max(14,ref[i]*((cool ? .16 : .30)-bias*.19-adjustment(i)+extraNoiseFilter))+warmth*.65 &&
           (warmth<Math.max(19,red*.25)||gain>value*1.45))out[i]=1
      }
      return clean(out,w,h,Math.max(6,Math.floor(size*.04)),true)
    }
    if(style==='dotwork'){
      const avg=box(signal,w,h,3),field=box(signal,w,h,Math.max(8,Math.round(size*.06)))
      for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
        const i=y*w+x,v=signal[i]
        if(avg[i]-v<Math.max(6,avg[i]*(.105-bias*.16+extraNoiseFilter)))continue
        if(field[i]-v<Math.max(10,field[i]*.09))continue
        if(v>signal[i-1]||v>=signal[i+1]||v>signal[i-w]||v>=signal[i+w])continue
        if(v>signal[i-w-1]||v>signal[i+w+1]||v>signal[i-w+1]||v>signal[i+w-1])continue
        const hue=rgba[i*4]-rgba[i*4+2]
        if(hue>32&&field[i]-v<58)continue
        out[i]=1
        // Keep the actual footprint around dense dark dot centres.
        if(hue<0||field[i]-v>65){
          const limit=v+Math.min(25,(avg[i]-v)*.92)
          for(const d of [-w,-1,1,w])if(signal[i+d]<limit)out[i+d]=1
        }
      }
      return out
    }
    const soft=box(signal,w,h,1)
    const accent={portrait:.39,animal:.36,botanical:.32}[style]
    // Include both shoulders of small strokes after the 3x3 smoothing pass.
    const radius=Math.max(accent?7:5,Math.min(22,Math.round(size*.035)))
    const ref=background(soft,w,h,radius)
    const raw=background(signal,w,h,radius)
    const textured=['mandala','animal','portrait','botanical'].includes(style)
    let mandalaFloor=0
    if(style==='mandala'){
      const hist=new Uint32Array(256)
      for(const value of soft)hist[Math.floor(value)]++
      let total=0
      for(let i=0;i<256;i++){
        total+=hist[i]
        if(total>=n*.87){mandalaFloor=i*.58;break}
      }
    }
    for(let i=0;i<n;i++){
      const v=textured ? .26*signal[i]+.74*soft[i]:.8*signal[i]+.2*soft[i]
      const delta=ref[i]-v
      const threshold=(accent || (textured ? .235:.275))-bias*.36-adjustment(i)+extraNoiseFilter
      if(style==='mandala'&&(rgba[4*i]-rgba[4*i+2]>39||ref[i]<mandalaFloor))continue
      if(raw[i]-signal[i]<Math.max(9,raw[i]*.12))continue
      // Discard the bright-to-dark shoulder at an outer silhouette.
      if(delta>12 && (style==='fine'||style==='geometry'||accent)){
        const x=i%w,r=Math.max(4,Math.round(w*.15))
        const left=x<r&&signal[i-x]<v+10,right=x>=w-r&&signal[i+w-1-x]<v+10
        if(left||right){
          // Leave edge-touching strokes intact where the background recovers
          // before reaching the boundary. Ignore a single dark outer ramp.
          const d=left?-1:1,stop=left?x:w-x-1
          let j=1
          while(j<=stop&&signal[i+j*d]<v+25)j++
          if(j>stop)continue
        }
      }
      if(delta>Math.max(12,ref[i]*threshold))out[i]=1
    }
    if(accent){
      clean(out,w,h,9)
      // Reject isolated texture outside the design, keeping sharp hairlines.
      const field=box(out,w,h,Math.max(9,Math.round(size*.10)))
      const support=box(out,w,h,1)
      for(let i=0;i<n;i++){
        const sharp=soft[i]-signal[i]>22
        if(!sharp && (field[i]<.05 || support[i]<.72))out[i]=0
      }
      return clean(out,w,h,4)
    }
    return clean(out,w,h,style==='fine'?2:style==='script'?7:6,false)
  }
})()
