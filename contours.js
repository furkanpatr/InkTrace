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

  function bridgeGaps(edges, w, h, offsets) {
    // Only join opposing endpoints in line with their existing strokes.
    function endpoint(i) {
      let step = 0
      for (const d of offsets) if (edges[i+d] >= 2) {
        if (step) return 0
        step = -d
      }
      return step
    }
    for (let y = 1; y < h-1; y++) for (let x = 1; x < w-1; x++) {
      const i = y*w+x
      if (edges[i] < 2) continue
      const d = endpoint(i)
      if (d <= 0) continue
      const dx = d === 1 ? 1 : d-w
      for (let k = 2; k <= 3; k++) {
        const j = i+k*d
        if (j >= edges.length-w || x+k*dx < 1 || x+k*dx >= w-1) break
        if (edges[j] < 2) continue
        if (endpoint(j) === -d) for (let m = 1; m < k; m++) edges[i+m*d] = 2
        break
      }
    }
  }

  window.renderStencil = function(gray, w, h, prediction, options) {
    const {detail, weight, smooth, black, bridge, shadow} = options
    const n = w*h, work = workspace(n)
    const {edges, queue, direction} = work
    const mag = prediction || gradients(gray,w,h,smooth,work)
    const t = detail/100
    const high = prediction ? .958-.49*t*t : (8+240*(1-t)**1.6)**2
    const low = prediction ? .44+(high-.44)*.52 : high*.24
    const steps = [1,w,w+1,w-1]
    edges.fill(0)
    for (let y = 1; y < h-1; y++) for (let x = 1; x < w-1; x++) {
      const i = y*w+x
      if (mag[i] <= low) continue
      if (prediction) direction[i] = ridge(mag,i,w)
      const d = steps[direction[i]]
      if (mag[i] >= mag[i-d] && mag[i] > mag[i+d]) edges[i] = 1
    }

    // Grow strong contours through faint neighbors and reject small islands.
    const offsets = [-w-1,-w,-w+1,-1,1,w-1,w,w+1]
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
      if (end < minLength) for (let j = 0; j < end; j++) edges[queue[j]] = 0
    }
    centerStrokes(gray,w,h,edges,direction,steps)
    if (bridge) bridgeGaps(edges,w,h,offsets)

    const out = new Uint8Array(n)
    const start = -Math.floor(weight/2), stop = start+Number(weight)
    const tone = prediction ? gray : work.blur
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
