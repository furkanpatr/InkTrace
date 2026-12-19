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

  // A broad defocused margin has little fine texture, even across printed
  // stripes. Clip the response so isolated high-contrast edges cannot dominate.
  function focusBounds(gray,w,h){
    if(Math.min(w,h)<96)return null
    const columns=new Float32Array(w),bins=new Float32Array(24)
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x
      columns[x]+=Math.min(10,Math.abs(gray[i]-(gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w])/4))
    }
    for(let x=0;x<w;x++)bins[Math.floor(x*24/w)]+=columns[x]*24/(w*h)
    const middle=bins.slice(9,15).sort()[3]
    if(middle<2)return null
    function span(start,dir){
      let n=0
      while(n<10&&bins[start+n*dir]<middle*.44)n++
      if(n<4||n>=10||bins[start+n*dir]<middle*.62)return 0
      if(bins[start+(n-1)*dir]-bins[start+(n-2)*dir]>middle*.25)n--
      return Math.round(n*w/24)
    }
    const left=span(0,1),right=span(23,-1)
    if(!left&&!right)return null
    return {left,right,middle}
  }
  window.focusBounds=focusBounds

  // Follow the strongest sustained transition near the focus boundary.
  // Do not search through the central ink for a stronger edge.
  function clearMargins(out,gray,w,h,bounds,rgba){
    const radius=Math.max(5,Math.round(w*.045))
    const detail=new Uint8Array(gray.length)
    for(let i=w+1;i<gray.length-w-1;i++){
      detail[i]=Math.min(10,Math.round(Math.abs(gray[i]-(gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w])/4)))
    }
    const focus=box(detail,w,h,Math.max(4,Math.round(radius*.45)))
    for(const dir of [1,-1]){
      const span=dir===1?bounds.left:bounds.right
      if(!span)continue
      const first=dir===1?0:w-1
      const scores=new Float32Array(radius*2+1)
      const cuts=new Int32Array(h)
      function add(y,sign){
        if(y<0||y>=h)return
        for(let k=0;k<scores.length;k++){
          const i=y*w+first+dir*(span-radius+k)
          scores[k]+=sign*Math.min(100,Math.abs(gray[i-2]-gray[i+2]))
        }
      }
      const band=Math.round(radius*.6)
      for(let y=0;y<band;y++)add(y,1)
      for(let y=0;y<h;y++){
        add(y+band,1);add(y-band-1,-1)
        let best=radius,peak=0
        for(let k=0;k<scores.length;k++){
          const score=scores[k]*(1-.5*Math.abs(k-radius)/radius)
          if(score>peak){best=k;peak=score}
        }
        cuts[y]=span+(peak>band*25?best-radius:0)
      }
      for(let y=0;y<h;y++){
        const base=y*w+first
        let limit=cuts[y]+2
        // A curved shoulder can turn inwards beyond the global boundary.
        // Only extend through the blur if sharp detail resumes on this row.
        let edge=limit
        while(edge<w*.49&&focus[base+dir*edge]<bounds.middle*.44)edge++
        if(edge<w*.49)limit=edge
        if(gray[base]<18&&gray[base+dir*(span-radius)]<18){
          // Preserve shaded ink immediately inside a near-black backdrop.
          limit=span-radius
          while(limit<cuts[y]&&gray[base+dir*limit]<20)limit++
        }else if(rgba){
          // Follow dark cool fabric along the seam, stopping at the first
          // sustained change of colour or luminance.
          let run=0
          for(let x=limit;x<span+radius*2;x++){
            const i=base+dir*x
            if(gray[i]<90&&rgba[4*i+2]-rgba[4*i]>14){run=0;limit=x+1}
            else if(++run>4)break
          }
        }
        const start=y*w+(dir===1?0:w-limit)
        out.fill(0,start,start+limit)
      }
    }
  }

  // Remove a detached peripheral group only across a clear whitespace
  // channel, and only when most of the design remains on the other side.
  function trimDetached(out,w,h){
    const cols=new Uint32Array(w),rows=new Uint32Array(h)
    let total=0
    for(let i=0;i<out.length;i++)if(out[i]===1){cols[i%w]++;rows[Math.floor(i/w)]++;total++}
    function margin(axis,dir){
      let gap=0,count=0
      for(let k=0;k<axis.length*.32;k++){
        const n=axis[dir===1?k:axis.length-1-k]
        count+=n
        if(count>total*.24)break
        gap=n?0:gap+1
        if(count>total*.025&&gap>=axis.length*.045)return k
      }
      return 0
    }
    const left=margin(cols,1),right=margin(cols,-1),top=margin(rows,1),bottom=margin(rows,-1)
    for(let y=0;y<h;y++){
      if(y<top||y>=h-bottom)out.fill(0,y*w,y*w+w)
      else{out.fill(0,y*w,y*w+left);out.fill(0,y*w+w-right,y*w+w)}
    }
  }

  // A narrow line of lettering can lie between two long wrist shadows.
  // Allow a narrow seam in a pair of photos. Keep space for accents.
  function cleanLettering(out,w,h){
    const rows=new Uint32Array(h)
    let total=0
    for(let i=0;i<out.length;i++)if(out[i]===1){rows[Math.floor(i/w)]++;total++}
    const band=Math.ceil(h*.3)
    let sum=0,peak=0,bottom=0
    for(let y=0;y<h;y++){
      sum+=rows[y]-(y>=band?rows[y-band]:0)
      if(sum>peak){peak=sum;bottom=y}
    }
    if(!total||peak<total*.67)return
    for(const dir of [-1,1]){
      let gap=0
      for(let y=dir===1?bottom:bottom-band+1;y>=0&&y<h;y+=dir){
        gap=rows[y]>w*.004?0:gap+1
        if(gap<h*.08)continue
        if(dir===1)out.fill(0,y*w)
        else out.fill(0,0,y*w)
        break
      }
    }
  }

  // Pick an extraction preset from stroke morphology, not object recognition.
  window.suggestStyle=function(gray,w,h,bounds=focusBounds(gray,w,h),rgba){
   if(Math.min(w,h)<16)return 'auto'
   const stride=w
   if(bounds){
     const width=w-bounds.left-bounds.right
     const subject=new Uint8Array(width*h)
     for(let y=0;y<h;y++){
       const i=y*w+bounds.left
       subject.set(gray.subarray(i,i+width),y*width)
     }
     gray=subject;w=width
   }
   const size=Math.min(w,h),r=Math.max(4,Math.round(.035*size)),a=box(gray,w,h,1),bg=background(a,w,h,r)
   const ink=new Uint8Array(w*h)
   const broad=background(a,w,h,Math.max(14,Math.round(.18*size)))
   let fine=0,rough=0,solid=0,count=0,dots=0,mirror=0,wide=0
   let red=0,green=0,blue=0,strong=0
   const rows=new Uint32Array(h)
   for(let i=0;i<ink.length;i++){
     ink[i]=bg[i]-a[i]>Math.max(14,bg[i]*.21)?1:0
     count+=ink[i]
     if(broad[i]-a[i]>Math.max(24,broad[i]*.45)&&!ink[i])wide++
     if(bg[i]-a[i]>Math.max(40,bg[i]*.36)){rows[Math.floor(i/w)]++;strong++}
     if(rgba){
       const k=4*(bounds?Math.floor(i/w)*stride+bounds.left+i%w:i)
       const R=rgba[k],G=rgba[k+1],B=rgba[k+2]
       if(R-G>50&&R-B>30&&G<B+8)red++
       if(G-R>12&&G-B>6)green++
       if(B-R>40&&B-G>12)blue++
     }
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
   // Lettering often occupies one narrow band, even on a broad wrist.
   if(w>h&&strong>n*.01){
     const band=Math.ceil(h*.24)
     let sum=0
     for(let y=0;y<h;y++){
       sum+=rows[y]-(y>=band?rows[y-band]:0)
       if(sum>strong*.8)return 'script'
     }
   }
   if(size<64&&strong>n*.01&&coverage<.16&&solid>0)return 'blackwork'
   // Combine colour accents with texture. A single warm skin tone should
   // not be enough to change a monochrome preset.
   if(rough<n*.1&&wide>n*.08){
     if(red>n*.1&&blue>n*.01)return 'portrait'
     if(blue>n*.2&&red>n*.01)return 'animal'
   }
   if(green>n*.002&&red>n*.004&&rough>n*.12&&fine>count*.2)return 'botanical'
   if(coverage<.12&&wide/n>.1)return 'tribal'
   if(!count)return 'auto'
   if(bounds&&fine/count>.3&&wide/n>.05){
     return rough/n>.18?'animal':'portrait'
   }
   if(coverage>.12&&solid/count>.1&&rough/n<.12&&wide/n<.07&&mirror/count<.32)return 'tribal'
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

  // Track detached stretches of a limb silhouette up to the first branch.
  function trimSides(out,gray,w,h,r){
    for(const dir of [1,-1]){
      const start=dir===1?0:w-1
      let first=0,last=-1,prev=-1,evidence=0
      const ends=new Int32Array(h)
      function finish(){
        if(last-first+1<Math.max(9,r*2)||evidence<(last-first+1)*.55)return
        for(let y=first;y<=last;y++){
          for(let x=0;x<ends[y];x++)out[y*w+start+dir*x]=0
        }
      }
      for(let y=0;y<h;y++){
        const i=y*w+start
        let x=0
        while(x<w*.16&&out[i+dir*x]!==1)x++
        let end=x
        while(end<w&&out[i+dir*end]===1)end++
        let next=end
        while(next<w&&next-end<r*.55&&!out[i+dir*next])next++
        const isolated=x<w*.16&&end-x<=Math.max(4,r*.5)&&next-end>=r*.55
        if(!isolated||Math.abs(x-prev)>3){
          finish();first=y;last=-1;evidence=0
        }
        if(!isolated){first=y+1;prev=-1;continue}
        last=y;prev=x;ends[y]=end
        const outside=gray[i+dir*Math.max(0,x-3)]
        const inside=gray[i+dir*Math.min(w-1,end+2)]
        if(Math.abs(outside-inside)>14)evidence++
      }
      finish()
    }
  }

  // In coarse hair, single dark pixels have high local contrast but the
  // average across several strands lacks a continuous ink valley.
  function filterTexture(out,gray,w,h,r,rgba){
    const blur=box(gray,w,h,3)
    const residual=Uint8Array.from(gray,(v,i)=>Math.abs(v-blur[i]))
    const texture=box(residual,w,h,Math.max(4,Math.round(r*.35)))
    if(!texture.some(value=>value>=24))return null
    const ref=background(blur,w,h,Math.max(5,Math.round(r*.52)))
    const warmth=rgba&&box(Int16Array.from(gray,(_,i)=>rgba[4*i]-rgba[4*i+2]),w,h,2)
    const surrounding=warmth&&box(warmth,w,h,Math.max(6,Math.round(r*.5)))
    const pigmentTone=warmth&&Uint8Array.from(blur,(v,i)=>Math.max(0,Math.min(255,v+warmth[i])))
    const field=pigmentTone&&box(pigmentTone,w,h,Math.max(6,Math.round(r*.55)))
    const nearby=box(out,w,h,Math.max(3,Math.round(r*.24)))
    for(let i=0;i<out.length;i++){
      if(texture[i]<24||out[i]===2)continue
      const x=i%w,y=Math.floor(i/w)
      if(x>w*.23&&x<w*.77&&y>h*.23&&y<h*.77)continue
      const valley=ref[i]-blur[i]
      const pigment=warmth&&warmth[i]<19&&surrounding[i]-warmth[i]>7&&valley>4
      const ridge=warmth&&warmth[i]<24&&field[i]-pigmentTone[i]>texture[i]*.41
      if(ridge&&nearby[i]>0)out[i]=1
      else if(texture[i]<33)continue
      else if(valley<texture[i]*.49&&!pigment)out[i]=0
      else if(nearby[i]>.08&&pigment)out[i]=1
    }
    return texture
  }

  // Reject unsupported marks as whole components to avoid cutting through
  // connected veins. Broad, smooth shadows lack a two-sided dark ridge.
  window.cleanPhoto=function(mask,gray,w,h,style,removeBackground,reduceShadows,rgba,bounds){
   if(!removeBackground&&!reduceShadows)return mask
   const size=Math.min(w,h),r=Math.max(5,Math.round(size*.06))
   const local=reduceShadows?background(gray,w,h,Math.max(3,Math.round(size*.025))):null
   const out=mask.slice(),queue=new Int32Array(mask.length)
   let texture
   if(removeBackground&&size>=32){
     if(bounds)clearMargins(out,gray,w,h,bounds,rgba)
     if(style==='script')cleanLettering(out,w,h)
     if(size>=160&&(style==='fine'||style==='tribal'))trimDetached(out,w,h)
     if(style==='mandala')texture=filterTexture(out,gray,w,h,r,rgba)
     if(['geometry','botanical','animal','portrait'].includes(style))trimSides(out,gray,w,h,r)
   }
   const density=removeBackground?box(out,w,h,r):null
   const dotted=style==='dotwork'
   // Ignore isolated side clutter only if the subject is denser elsewhere.
   let maxDensity=0
   let largest=0,mainTop=0,total=0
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
       if(local&&(local[p]-gray[p]>Math.max(10,local[p]*.14)||
          (style==='animal'&&rgba&&rgba[4*p+2]-rgba[4*p]>28)))anchors++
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
     const facial=style==='portrait'&&minX>w*.18&&maxX<w*.82&&end>=r*.65
     const lint=texture&&texture[i]>=24&&outer&&end<r*8
     const shade=reduceShadows&&!dotted&&!facial&&anchors<end*.04&&end<r*9
     if(stray||shade||lint)for(let j=0;j<end;j++)out[queue[j]]=0
     else{
       total+=end
       if(end>largest){largest=end;mainTop=minY}
     }
   }
   // A detached group running into the top border above a dominant line
   // drawing is often hair or a necklace. Require a fully blank separator.
   if(removeBackground&&style==='fine'&&largest>total*.5&&mainTop>h*.16&&mainTop<h*.4){
     const top=out.subarray(0,w*mainTop)
     if(top.subarray(0,w*2).includes(3)&&!top.subarray(-w*2).includes(3))top.fill(0)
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
      // On tiny crops a wide search reaches across the entire background.
      // Use the upper quartile to recover compact dark fills, while rejecting
      // the warm shadow at their edges.
      if(size<64&&n>=256){
        const paper=signal.slice().sort()[Math.floor(n*.75)]
        for(let i=0;i<n;i++){
          if(rgba[4*i]-rgba[4*i+2]>28)continue
          if(.8*signal[i]+.2*smooth[i]<paper*(.43+bias*.2-extraNoiseFilter))out[i]=1
        }
        clean(out,w,h,Math.max(4,Math.round(size*.22)),true)
        if(out.includes(1))return out
      }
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
