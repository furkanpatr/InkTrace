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

  function bridgeGaps(edges,w,h,offsets,mag,low,lineArt) {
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
      for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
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
        if(steps===4 && (Math.min(forward,back)<.95 || (!lineArt&&!support)))continue
        const score=forward+back-.12*length+.04*support
        if(score>best){best=score;route=path}
      }
      if(route)for(const k of route)edges[k]=2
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
      extractInk(gray,w,h,edges,queue,detail,smooth)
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
    if (bridge) bridgeGaps(edges,w,h,offsets,mag,low,lineArt)

    const out = new Uint8Array(n)
    const start = -Math.floor(weight/2), stop = start+Number(weight)
    const tone = lineArt || prediction ? gray : work.blur
    for (let i = 0; i < n; i++) {
      if (edges[i] < 2 && !(black && tone[i] < 85)) continue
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
