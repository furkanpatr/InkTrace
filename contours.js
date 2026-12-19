'use strict'

;(() => {
  // Reuse only scratch space. The returned image belongs to the caller.
  let scratch
  function workspace(n) {
    if (scratch?.edges.length !== n) {
      const tmp = new Float32Array(n)
      scratch = {
        tmp, queue: new Int32Array(tmp.buffer),
        edges: new Uint8Array(n), direction: new Uint8Array(n)
      }
    }
    return scratch
  }

  function gradients(gray, w, h, smooth, work) {
    const {tmp, direction} = work
    const n = gray.length
    const a = work.blur ??= new Float32Array(n)
    const mag = work.mag ??= new Float32Array(n)
    a.set(gray)
    for (let pass = 0; pass < smooth; pass++) {
      for (let i = 0; i < n; i++) {
        tmp[i] = i%w === 0 || i%w === w-1 ? a[i] : (a[i-1]+2*a[i]+a[i+1])/4
      }
      for (let i = w; i < n-w; i++) a[i] = (tmp[i-w]+2*tmp[i]+tmp[i+w])/4
    }
    mag.fill(0)
    for (let y = 1; y < h-1; y++) for (let x = 1; x < w-1; x++) {
      const i = y*w+x, p = a[i+w+1]-a[i-w-1], q = a[i-w+1]-a[i+w-1]
      const dx = p+q+2*(a[i+1]-a[i-1]), dy = p-q+2*(a[i+w]-a[i-w])
      mag[i] = dx*dx+dy*dy
      direction[i] = Math.abs(dx)*.414 > Math.abs(dy) ? 0 :
        Math.abs(dy)*.414 > Math.abs(dx) ? 1 : dx*dy > 0 ? 2 : 3
    }
    return mag
  }

  // Select the steepest negative curvature of each TEED probability ridge.
  function ridge(a, i, w) {
    const horizontal = a[i-1]+a[i+1], vertical = a[i-w]+a[i+w]
    const diag = (a[i-w-1]+a[i+w+1])/2+a[i], cross = (a[i-w+1]+a[i+w-1])/2+a[i]
    const min = Math.min(horizontal, vertical, diag, cross)
    return min === horizontal ? 0 : min === vertical ? 1 : min === diag ? 2 : 3
  }

  // Merge the two flanks of narrow dark strokes only when there is
  // a clear intensity valley. Preserve white gaps between separate lines.
  function centerStrokes(gray, w, h, edges, direction, steps) {
    for (let y = 1; y < h-1; y++) for (let x = 1; x < w-1; x++) {
      const i = y*w+x
      if (edges[i] !== 2) continue
      const axis = direction[i], d = steps[axis]
      for (let gap = 2; gap <= 3; gap++) {
        if (axis !== 0 && y+gap >= h-1) break
        if (axis === 3 ? x-gap < 1 : axis !== 1 && x+gap >= w-1) break
        const j = i+gap*d
        if (edges[j] !== 2 || direction[j] !== axis) continue
        const mid = i+d
        if (Math.max(gray[mid],gray[j-d])+32 >= Math.min(gray[i-d],gray[j+d])) continue
        edges[i] = edges[j] = 0
        edges[mid] = 3
        break
      }
    }
  }

  // Only switch to ink extraction on sparse, near-white line drawings.
  // Reject filled shapes and photos using the ratio of narrow, dark pixels.
  function isLineArt(gray,w,h) {
    let white=0,dark=0,narrow=0
    for(let i=0;i<gray.length;i++){
      if(gray[i]>=245)white++
      if(gray[i]>=160)continue
      dark++
      const x=i%w
      if(((x<2||gray[i-2]>200)&&(x>=w-2||gray[i+2]>200))||
         ((i<2*w||gray[i-2*w]>200)&&(i>=gray.length-2*w||gray[i+2*w]>200)))narrow++
    }
    return white>=gray.length*.78 && dark>0 && narrow>=dark*.58
  }
  window.isLineArt=isLineArt

  // Direct thresholding needs a predominantly white drawing surface.
  window.hasPaperBackground=function(gray){
    let white=0
    for(const value of gray)if(value>=245)white++
    return white>gray.length*.55
  }

  // A photographic hairline has lighter pixels on both sides along
  // several consecutive samples. A shadow or isolated pore does not.
  function keepHairlines(gray,w,h,edges,detail,smooth){
    const contrast=24+(100-detail)*.32+smooth*3
    for(const [along,across] of [[1,w],[w,1],[w+1,w-1],[w-1,w+1]]){
      for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
        const i=y*w+x
        if(edges[i]>=2)continue
        let j=-1
        for(;j<=1;j++){
          const p=i+j*along,v=gray[p]
          if(v>gray[p-across]||v>=gray[p+across]||
             Math.min(gray[p-2*across],gray[p+2*across])-v<contrast)break
        }
        if(j===2)edges[i]=2
      }
    }
  }

  const defaults={detail:60,weight:1,smooth:2,bridge:true,curves:true,
    strength:'balanced',preserveDots:false,black:false,shadow:false}
  window.stencilProfiles={
    auto:defaults,
    bold:{...defaults,detail:45,weight:3,smooth:3},
    fine:{...defaults,detail:79,smooth:1,strength:'light',curves:false},
    portrait:{...defaults,detail:75,smooth:1,strength:'light',curves:false},
    mandala:{...defaults,detail:67,preserveDots:true},
    geometry:{...defaults,detail:64,curves:false},
    script:{...defaults,detail:74,preserveDots:true,strength:'light',curves:false},
    botanical:{...defaults,detail:78,smooth:1},
    animal:{...defaults,detail:82,smooth:1,curves:false,strength:'light'},
    blackwork:{...defaults,detail:50,black:true,bridge:false,curves:false},
    tribal:{...defaults,detail:62,black:true,strength:'light',curves:false},
    dotwork:{...defaults,detail:77,bridge:false,curves:false,preserveDots:true}
  }

  function extractInk(gray,w,h,edges,queue,detail,smooth){
    const cutoff=85+detail*1.35
    const min=1+Math.ceil(smooth/2)
    for(let i=0;i<gray.length;i++){
      if(edges[i]||gray[i]>=cutoff)continue
      let end=1
      queue[0]=i
      edges[i]=2
      for(let k=0;k<end;k++){
        const j=queue[k],x=j%w
        for(let y=j-w;y<=j+w;y+=w){
          for(let p=y-(x>0);p<=y+(x<w-1);p++){
            if(gray[p]<cutoff&&!edges[p]){
              edges[p]=2
              queue[end++]=p
            }
          }
        }
      }
      if(end<min)for(let k=0;k<end;k++)edges[queue[k]]=1
    }
  }

  // Ignore diagonal shortcuts at staircase corners when following a one-pixel line.
  function traceTip(i,m,w){
    let p=i,prev=-1,count=0
    const startX=i%w,startY=Math.floor(i/w)
    for(;count<5;count++){
      let next=-1
      if(p<w||p>=m.length-w||p%w===0||p%w===w-1)break
      for(let dy=-w;dy<=w;dy+=w)for(let dx=-1;dx<=1;dx++){
        const k=p+dy+dx
        if(k===p||k===prev||m[k]<2)continue
        if(dx&&dy&&(m[p+dx]>=2||m[p+dy]>=2))continue
        next=next===-1?k:-2
      }
      if(next<0)break
      prev=p;p=next
    }
    if(!count)return null
    const dx=startX-p%w,dy=startY-Math.floor(p/w),len=Math.hypot(dx,dy)
    if(!len)return null
    return {i,x:startX,y:startY,u:dx/len,v:dy/len,count}
  }

  // For longer gaps, require a short existing path around the opposite
  // side of the shape. Estimate its centre to bend away from the interior.
  function arcCenter(a,b,m,w,offsets,length){
    const seen=new Set([a.i]),q=[a.i]
    let sx=0,sy=0
    const limit=Math.min(112,Math.ceil(length*10+25))
    for(let n=0;n<q.length;n++){
      if(q.length>limit)return null
      const i=q[n]
      sx+=i%w;sy+=Math.floor(i/w)
      for(const d of offsets){
        const j=i+d
        if(m[j]>=2&&!seen.has(j)&&Math.abs(j%w-i%w)<=1){
          seen.add(j)
          q.push(j)
        }
      }
    }
    if(!seen.has(b.i)||q.length<length*2.5)return null
    const x=(a.x+b.x)/2-sx/q.length,y=(a.y+b.y)/2-sy/q.length
    const side=(x*(a.y-b.y)+y*(b.x-a.x))/length
    if(Math.abs(side)<length*.21)return null
    return Math.sign(side)
  }

  function completeCurves(m,w,h,offsets,loopsOnly=false){
    const tips=new Map()
    for(let i=w;i<m.length-w;i++){
      if(m[i]<2)continue
      const a=traceTip(i,m,w)
      if(a)tips.set(i,a)
      if(tips.size>3000)return
    }
    const choices=new Map()
    function offer(a,b,score,path){
      if(!choices.has(a)||choices.get(a).score<score)choices.set(a,{b,score,path})
    }
    for(const a of tips.values()){
      for(let y=a.y;y<=Math.min(h-2,a.y+13);y++){
        for(let x=Math.max(1,a.x-13);x<=Math.min(w-2,a.x+13);x++){
          const j=y*w+x
          if(j<=a.i||m[j]<2)continue
          const b=tips.get(j)
          if(!b)continue
          const dx=x-a.x,dy=y-a.y,L=Math.hypot(dx,dy)
          if(L<2||L>13)continue
          const f=(dx*a.u+dy*a.v)/L,g=-(dx*b.u+dy*b.v)/L
          const side=L>=4?arcCenter(a,b,m,w,offsets,L):null
          if(side){
            if(Math.max(a.count,b.count)<3)continue
            const compact = Math.abs(a.u*b.u+a.v*b.v)>.76
            if(f<-.55||g<-.55||f+g<(compact?-.12:.1))continue
          }else{
            if(loopsOnly||Math.max(a.count,b.count)<3)continue
            if(L>6.5||f<-.06||g<-.06||f+g<.86)continue
            if(L>4.5&&(f+g<1.18||Math.min(a.count,b.count)<3))continue
            if(L>5.6&&f+g<1.65)continue
          }
          const bow=side?side*(L>8 ? .42 : .23):(a.v*dx-a.u*dy+b.v*dx-b.u*dy)*.13/L
          const path=[]
          let clear=true
          for(let s=1;s<Math.ceil(L*3);s++){
            const t=s/Math.ceil(L*3),curve=bow*4*t*(1-t)
            const px=Math.round(a.x+dx*t-dy*curve),py=Math.round(a.y+dy*t+dx*curve)
            const k=py*w+px
            if(px<1||px>=w-1||py<1||py>=h-1){clear=false;break}
            if(k===a.i||k===j||k===path[path.length-1])continue
            if(m[k]>=2){clear=false;break}
            for(const d of offsets){
              const p=k+d
              if(m[p]<2||p===a.i||p===j)continue
              if(Math.abs(p%w-a.x)<=1&&Math.abs(Math.floor(p/w)-a.y)<=1)continue
              if(Math.abs(p%w-x)<=1&&Math.abs(Math.floor(p/w)-y)<=1)continue
              clear=false;break
            }
            if(!clear)break
            // Prefer an eight-connected diagonal over an extra corner pixel.
            const last=path.length>1?path[path.length-2]:a.i
            if(path.length&&Math.abs(last%w-px)<=1&&Math.abs(Math.floor(last/w)-py)<=1)path.pop()
            path.push(k)
          }
          if(!clear||!path.length)continue
          const score=f+g-L*.16+(side ? .8 : 0)
          offer(a,b,score,path);offer(b,a,score,path)
        }
      }
    }
    // Only mutual best matches may draw, never crossing another repair.
    const added=new Set()
    for(const [a,{b,path}] of choices){
      if(a.i>b.i||choices.get(b)?.b!==a)continue
      if(path.some(k=>added.has(k)||offsets.some(d=>added.has(k+d))))continue
      for(const k of path){m[k]=2;added.add(k)}
    }
    if(!loopsOnly)finishJoins(m,w,h,offsets)
    if(!loopsOnly&&added.size)completeCurves(m,w,h,offsets,true)
  }
  // Complete interrupted joins only when the continuation meets a nearby
  // stroke head-on. Sideways jumps between parallel veins are excluded.
  function finishJoins(m,w,h,offsets) {
    const pending=[]
    for(let i=w;i<m.length-w;i++){
      if(m[i]<2)continue
      const a=traceTip(i,m,w)
      if(!a||a.count<3)continue
      let best=null
      for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
        const j=i+dy*w+dx
        if(m[j]<2||a.x+dx<1||a.x+dx>=w-1||a.y+dy<1||a.y+dy>=h-1)continue
        const len=Math.hypot(dx,dy),forward=(a.u*dx+a.v*dy)/len
        if(len<2||len>5.1||forward<.94)continue
        const target=traceTip(j,m,w)
        if(target){
          if((target.u*dx+target.v*dy)/len>.5)continue
        }else{
          // Reject an opposing line beyond the target, e.g. a deliberate crossing gap.
          const across=j+dy*w+dx
          if(m[across]>=2||offsets.some(d=>m[across+d]>=2&&
            Math.max(Math.abs((across+d)%w-j%w),Math.abs(Math.floor((across+d)/w)-Math.floor(j/w)))>1))continue
          const nearby=offsets.filter(d=>m[j+d]>=2)
          if(nearby.length<2||nearby.length>3)continue
          if(nearby.some(d=>((j+d)%w-j%w)*dx+(Math.floor((j+d)/w)-Math.floor(j/w))*dy < -.64*len))continue
        }
        const steps=Math.max(Math.abs(dx),Math.abs(dy))
        const path=[]
        for(let t=1;t<steps;t++){
          const k=i+Math.round(dx*t/steps)+w*Math.round(dy*t/steps)
          if(m[k]>=2||offsets.some(d=>{
            const p=k+d
            return m[p]>=2&&p!==i&&p!==j&&
              (Math.abs(p%w-j%w)>1||Math.abs(Math.floor(p/w)-Math.floor(j/w))>1)
          }))break
          path.push(k)
        }
        if(path.length!==steps-1)continue
        const score=forward-.06*len+(target ? .1 : 0)
        if(!best||score>best.score)best={score,path}
      }
      if(best)pending.push(best)
    }
    const added=new Set()
    for(const {path} of pending.sort((a,b)=>b.score-a.score)){
      if(path.some(k=>added.has(k)||offsets.some(d=>added.has(k+d))))continue
      for(const k of path){m[k]=2;added.add(k)}
    }
  }

  function bridgeGaps(edges,w,h,offsets,mag,low,lineArt,strength) {
    const reach=strength==='light'?2:strength==='strong'?6:4
    // Estimate the tangent over a few pixels, not just the last staircase step.
    function tangent(i) {
      let p=i,previous=-1
      for(let step=0;step<4;step++){
        let next=-1
        if(p<w||p>=edges.length-w||p%w===0||p%w===w-1)break
        for(const d of offsets){
          const k=p+d
          if(k===previous||edges[k]<2)continue
          if(next!==-1){next=-1;break}
          next=k
        }
        if(next===-1)break
        previous=p;p=next
      }
      if(p===i)return null
      const x=i%w-p%w,y=Math.floor(i/w)-Math.floor(p/w)
      return [x,y,Math.hypot(x,y)]
    }
    if(w<3||h<3)return
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x
      if(edges[i]<2)continue
      const a=tangent(i)
      if(!a)continue
      let best=0,route
      for(let dy=-reach;dy<=reach;dy++)for(let dx=-reach;dx<=reach;dx++){
        const steps=Math.max(Math.abs(dx),Math.abs(dy))
        if(steps<2||x+dx<1||x+dx>=w-1||y+dy<1||y+dy>=h-1)continue
        const j=i+dy*w+dx
        if(edges[j]<2)continue
        const length=Math.hypot(dx,dy)
        const forward=(a[0]*dx+a[1]*dy)/(a[2]*length)
        if(forward<.83)continue
        const b=tangent(j)
        if(!b)continue
        const back=-(b[0]*dx+b[1]*dy)/(b[2]*length)
        if(back<.83)continue
        const path=[]
        let clear=true,support=0
        for(let s=1;s<steps;s++){
          const k=i+Math.round(s*dy/steps)*w+Math.round(s*dx/steps)
          if(edges[k]>=2){clear=false;break}
          // Never cross a third line or form a T with a nearby contour.
          for(const d of offsets){
            const p=k+d
            if(p!==i&&p!==j&&edges[p]>=2){clear=false;break}
          }
          if(!clear)break
          if(!lineArt&&mag[k]>=low*.88)support++
          path.push(k)
        }
        if(!clear)continue
        if(steps>=4 && (Math.min(forward,back)<.95 || (!lineArt&&!support&&strength!=='strong')))continue
        if(steps>4 && Math.min(forward,back)<.98)continue
        const score=forward+back-.12*length+.04*support
        if(score>best){best=score;route=path}
      }
      if(route)for(const k of route)edges[k]=2
    }
  }

  // Operate on a copy so a drag never mutates the source image or the undo history.
  window.repairMask = function(mask,w,h,strength,curves){
    const m=mask.map(v=>v?2:0)
    const offsets=[-w-1,-w,-w+1,-1,1,w-1,w,w+1]
    bridgeGaps(m,w,h,offsets,null,0,true,strength)
    if(curves&&strength!=='light')completeCurves(m,w,h,offsets)
    return m
  }

  // Flag likely interruptions, including gaps too wide to close automatically.
  // Require two stroke ends, facing each other, with a clear intervening path.
  window.findGaps = function(mask,w,h){
    const m=mask.map(v=>v?2:0)
    const tips=new Map(),pairs=[],used=new Set()
    for(let i=w;i<m.length-w;i++){
      if(!m[i])continue
      const a=traceTip(i,m,w)
      if(a&&a.count>=2)tips.set(i,a)
    }
    for(const a of tips.values()){
      if(used.has(a.i))continue
      let best,score=0
      for(let y=a.y;y<=Math.min(h-2,a.y+12);y++){
        for(let x=Math.max(1,a.x-12);x<=Math.min(w-2,a.x+12);x++){
          const j=y*w+x
          if(j<=a.i||!m[j]||used.has(j))continue
          const b=tips.get(j)
          if(!b)continue
          const dx=x-a.x,dy=y-a.y,L=Math.hypot(dx,dy)
          if(L<2||L>12)continue
          const f=(a.u*dx+a.v*dy)/L,g=-(b.u*dx+b.v*dy)/L
          if(Math.min(f,g)<.64)continue
          const n=Math.max(Math.abs(dx),Math.abs(dy))
          let s=f+g-.07*L
          for(let k=1;k<n;k++)if(m[a.i+Math.round(dx*k/n)+w*Math.round(dy*k/n)]){s=0;break}
          if(s>score){score=s;best=b}
        }
      }
      if(best){
        used.add(best.i)
        pairs.push({x:(a.x+best.x)/2,y:(a.y+best.y)/2,r:Math.hypot(a.x-best.x,a.y-best.y)/2+3})
      }
    }
    return pairs
  }

  // Thin only confident stroke interiors, keeping endpoints and connectivity.
  // Two passes remove opposite sides of a stroke in turn (Zhang-Suen).
  function thin(m,w,h){
    const pending=new Int32Array(m.length)
    for(let round=0;round<10;round++){
      let changed=false
      for(let pass=0;pass<2;pass++){
        let n=0
        for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
          const i=y*w+x
          if(!m[i])continue
          const a=m[i-w],b=m[i-w+1],c=m[i+1],d=m[i+w+1]
          const e=m[i+w],f=m[i+w-1],g=m[i-1],k=m[i-w-1]
          const count=a+b+c+d+e+f+g+k
          if(count<2||count>6)continue
          if(pass?(a*c*g||a*e*g):(a*c*e||c*e*g))continue
          if((a<b)+(b<c)+(c<d)+(d<e)+(e<f)+(f<g)+(g<k)+(k<a)===1)pending[n++]=i
        }
        for(let j=0;j<n;j++)m[pending[j]]=0
        if(n)changed=true
      }
      if(!changed)break
    }
  }

  function combineInk(edges,mask,w,h,style,mag,protectFaint,rgba){
    if(['portrait','animal','botanical'].includes(style)){
      // Retain dark accents even when the model only sees their boundaries.
      // Require nearby pigment for model contours on shaded skin.
      if(!mask.includes(1))return
      const scale=style==='portrait' ? .079 : .039
      const r=Math.max(6,Math.min(32,Math.round(Math.min(w,h)*scale)))
      for(let i=0;i<edges.length;i++){
        if(mask[i]){edges[i]=2;continue}
        if(edges[i]<2)continue
        if(protectFaint&&style==='portrait'&&mag[i]>.58&&
           i%w>w*.2&&i%w<w*.8&&i>=r*w&&i<edges.length-r*w)continue
        // Blue pigment can have almost no luminance contrast against
        // a shaded fill. Retain the model contour across that region.
        if(protectFaint&&style==='animal'&&rgba&&
           rgba[4*i+2]-rgba[4*i]>28)continue
        const x=i%w,left=Math.min(x,r),right=Math.min(w-x-1,r)
        let count=0
        for(let row=i-Math.min(Math.floor(i/w),r)*w;row<=i+r*w&&row<edges.length&&count<5;row+=w){
          for(let j=row-left;j<=row+right;j++)count+=mask[j]
        }
        if(count<5)edges[i]=0
      }
      return
    }
    const solid=style==='blackwork'||style==='tribal'
    const strokes=style==='fine'||style==='script'||style==='geometry'||style==='mandala'
    if(style==='geometry')thin(mask,w,h)
    if(solid||strokes||style==='dotwork'){
      for(let i=0;i<edges.length;i++){
        const support=edges[i]>=2 && mag[i]>.92
        let nearby=false
        if(support&&!mask[i]&&(style==='dotwork'||style==='mandala')){
          for(let dy=-3;dy<=3&&!nearby;dy++)for(let dx=-3;dx<=3;dx++){
            if(i%w+dx>=0&&i%w+dx<w&&mask[i+dy*w+dx]){nearby=true;break}
          }
        }
        edges[i]=mask[i]||nearby?2:0
      }
      return
    }
    // For shaded drawings, use TEED for structure and local contrast
    // for secondary strokes. Avoid repeating the existing contour.
    const hint=mask.slice()
    thin(mask,w,h)
    for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
      const i=y*w+x
      if(edges[i]>=2&&!hint[i]){
        let near=false
        for(let dy=-2;dy<=2&&!near;dy++)for(let dx=-2;dx<=2;dx++){
          if(hint[i+dy*w+dx]){near=true;break}
        }
        if(!near&&mag[i]<.64&&style!=='portrait')edges[i]=0
      }
      if(!mask[i]||mag[i]<.58||edges[i]>=2)continue
      if(edges[i-1]===2||edges[i+1]===2||edges[i-w]===2||edges[i+w]===2)continue
      edges[i]=3
    }
  }

  window.renderStencil = function(gray, w, h, prediction, options) {
    const {detail, weight, smooth, black, bridge, shadow} = options
    const n = w*h, work = workspace(n)
    const {edges, queue, direction} = work
    const lineArt=options.lineArt??isLineArt(gray,w,h)
    const mag = lineArt ? null : prediction || gradients(gray,w,h,smooth,work)
    const t = detail/100
    const high = prediction ? .958-.49*t*t : (8+240*(1-t)**1.6)**2
    const low = prediction ? .44+(high-.44)*.52 : high*.24
    const steps = [1,w,w+1,w-1]
    edges.fill(0)
    const offsets = [-w-1,-w,-w+1,-1,1,w-1,w,w+1]
    if(lineArt){
      extractInk(gray,w,h,edges,queue,detail,options.preserveDots?0:smooth)
    }else{
      for (let y = 1; y < h-1; y++) for (let x = 1; x < w-1; x++) {
        const i = y*w+x
        if (mag[i] <= low) continue
        if (prediction) direction[i] = ridge(mag,i,w)
        const d = steps[direction[i]]
        if (mag[i] >= mag[i-d] && mag[i] > mag[i+d]) edges[i] = 1
      }

      // Grow strong contours through faint neighbors and reject small islands.
      const minLength = 2+smooth*(prediction ? 3 : 1)
      for (let i = 0; i < n; i++) {
        if (edges[i] !== 1 || mag[i] < high) continue
        let end = 1
        queue[0] = i
        edges[i] = 2
        for (let j = 0; j < end; j++) for (const d of offsets) {
          const k = queue[j]+d
          if (edges[k] === 1) {
            edges[k] = 2
            queue[end++] = k
          }
        }
        // Preserve short, high-confidence veins while still rejecting specks.
        const fine = end>=4 && mag[i]>=(prediction ? Math.min(.99,high+.08) : high*2)
        if (!fine && end < minLength) for (let j = 0; j < end; j++) edges[queue[j]] = 0
      }
      centerStrokes(gray,w,h,edges,direction,steps)
    }
    const separated=!lineArt&&prediction&&options.photoMask
    if(separated)combineInk(edges,separated.slice(),w,h,options.style,mag,options.protectFaint,options.rgba)
    if(!lineArt&&options.keepHairlines)keepHairlines(gray,w,h,edges,detail,smooth)
    if (bridge) bridgeGaps(edges,w,h,offsets,mag,low,lineArt,options.strength)

    if(lineArt&&bridge&&options.curves!==false&&options.strength!=='light')completeCurves(edges,w,h,offsets)
    const out = new Uint8Array(n)
    const start = -Math.floor(weight/2), stop = start+Number(weight)
    const tone = lineArt || prediction ? gray : work.blur
    for (let i = 0; i < n; i++) {
      if (edges[i] < 2 && !(black && !separated && tone[i] < 85)) continue
      if (weight === 1) { out[i] = 1; continue }
      const x = i%w, y = Math.floor(i/w)
      for (let v = Math.max(start,-y); v < Math.min(stop,h-y); v++) {
        const j = i+v*w
        out.fill(1,j+Math.max(start,-x),j+Math.min(stop,w-x))
      }
    }
    // Staggered halftone dots. Shadow is a separate value, never overwrites ink.
    if (shadow) for (let y = 2; y < h-2; y += 5) {
      for (let x = 2+(y%2)*2; x < w-2; x += 5) {
        const i = y*w+x
        const value = (tone[i]+tone[i-1]+tone[i+1]+tone[i-w]+tone[i+w])/5
        if (value >= 192 || out[i]) continue
        out[i] = 2
        if (value < 128) for (const d of offsets) {
          if (!out[i+d] && (value < 64 || Math.abs(d) === w || Math.abs(d) === 1)) out[i+d] = 2
        }
      }
    }
    return out
  }
})()
