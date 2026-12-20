'use strict'

// Keep paths in source pixels so changes to the underlying stencil can be replayed.
window.createEditor = function createEditor({frame, stage, overlay, photo, onCrop, onRepair, onChange}) {
  const preview = overlay.getContext('2d')
  let erasePattern = null
  const history = []
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
  let cursor = 0, mode = 'compare', width = 1, height = 1, size = 8
  let scale = 1, dx = 0, dy = 0, drag = null, color = '#000000'
  frame.style.transformOrigin = 'center'
  overlay.style.touchAction = 'none'

  function transform() {
    // Keep at least a quarter of the viewport (or image) reachable.
    const limit = (view, image) => (view + image) / 2 - Math.min(view, image) / 4
    const x = limit(stage.clientWidth, frame.offsetWidth * scale)
    const y = limit(stage.clientHeight, frame.offsetHeight * scale)
    dx = clamp(dx, -x, x)
    dy = clamp(dy, -y, y)
    frame.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')'
  }

  function fit() {
    cancel()
    dx = dy = 0
    scale = 1
    transform()
  }

  function zoom(factor, x = 0, y = 0) {
    if (drag || !Number.isFinite(factor)) return
    const next = clamp(scale * factor, 1, 12)
    if (next === 1) return fit()
    dx = x + (dx - x) * next / scale
    dy = y + (dy - y) * next / scale
    scale = next
    transform()
  }

  stage.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey || !event.deltaY || drag) return
    if (mode !== 'pan' && scale === 1) return
    event.preventDefault()
    const r = stage.getBoundingClientRect()
    zoom(event.deltaY < 0 ? 1.2 : 1 / 1.2,
      event.clientX - r.left - r.width / 2, event.clientY - r.top - r.height / 2)
  }, {passive: false})

  function point(event) {
    const box = overlay.getBoundingClientRect()
    const u = (event.clientX - box.left) / box.width
    return {
      x: clamp((frame.dataset.mirror === '1' ? 1 - u : u) * width, 0, width),
      y: clamp((event.clientY - box.top) * height / box.height, 0, height)
    }
  }

  function rect(a, b) {
    const x = Math.round(Math.min(a.x, b.x)), y = Math.round(Math.min(a.y, b.y))
    return [x, y, Math.round(Math.max(a.x, b.x)) - x, Math.round(Math.max(a.y, b.y)) - y]
  }

  function paint(ctx, edit, live = false, transparent = false) {
    ctx.save()
    const {kind, path, size} = edit
    if (transparent && (kind === 'eraser' || kind === 'lasso')) ctx.globalCompositeOperation = 'destination-out'
    if (kind === 'repair' && !live) {
      ctx.fillStyle = '#000'
      for (const i of edit.indices) ctx.fillRect(i % width, Math.floor(i / width), 1, 1)
    } else if (kind === 'crop' || kind === 'repair' || kind === 'lasso') {
      const selection = new Path2D()
      if (kind !== 'lasso') selection.rect(...rect(edit.start, edit.last))
      else {
        selection.addPath(path)
        selection.closePath()
      }
      const mask = new Path2D(selection)
      mask.rect(0, 0, width, height)
      ctx.fillStyle = live ? 'rgba(0,0,0,.45)' : '#fff'
      ctx.fill(mask, 'evenodd')
      if (live) {
        const unit = width / overlay.getBoundingClientRect().width
        ctx.lineWidth = 2 * unit
        ctx.strokeStyle = '#fff'
        ctx.stroke(selection)
        ctx.setLineDash([5 * unit, 5 * unit])
        ctx.strokeStyle = '#e44a12'
        ctx.stroke(selection)
      }
    } else {
      ctx.lineWidth = size
      ctx.lineJoin = ctx.lineCap = 'round'
      ctx.strokeStyle = kind === 'pen' ? edit.color : '#fff'
      ctx.stroke(path)
      // Reveal the same part of the reference while dragging the eraser.
      // History and exported pixels never include this live overlay.
      if (live && kind === 'eraser' && frame.classList.contains('tracing')) {
        ctx.globalAlpha = Number(frame.style.getPropertyValue('--reference'))
        erasePattern ??= ctx.createPattern(photo, 'no-repeat')
        ctx.strokeStyle = erasePattern
        ctx.stroke(path)
      }
    }
    ctx.restore()
  }

  function cancel() {
    const old = drag
    drag = null
    erasePattern = null
    if (old && stage.hasPointerCapture(old.id)) stage.releasePointerCapture(old.id)
    preview.clearRect(0, 0, width, height)
    if (mode === 'pan') stage.style.cursor = 'grab'
  }

  function tool(name) {
    cancel()
    mode = name
    stage.style.touchAction = mode === 'pan' ? 'none' : ''
    stage.style.cursor = mode === 'pan' ? 'grab' : ''
    overlay.style.cursor = mode === 'pan' ? 'inherit' : 'crosshair'
    overlay.style.pointerEvents = mode === 'compare' ? 'none' : 'auto'
  }

  stage.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0 || mode === 'compare' || !event.isPrimary) return
    if (mode !== 'pan' && event.target !== overlay) return
    if (mode === 'pan' && event.target.closest('button,input,a,select')) return
    event.preventDefault()
    stage.setPointerCapture(event.pointerId)
    const start = point(event)
    drag = {id: event.pointerId, kind: mode, size, color, start, last: start,
      x: event.clientX - dx, y: event.clientY - dy, path: new Path2D(), points:[start.x,start.y], area: 0}
    if (mode === 'pan') {
      stage.style.cursor = 'grabbing'
      return
    }
    drag.path.moveTo(start.x, start.y)
    drag.path.lineTo(start.x, start.y)
    paint(preview, drag, true)
  })

  function move(event) {
    if (!drag || drag.id !== event.pointerId) return
    if (drag.kind === 'pan') {
      dx = event.clientX - drag.x
      dy = event.clientY - drag.y
      transform()
      return
    }
    const p = point(event)
    const {start, last} = drag
    if (last.x === p.x && last.y === p.y) return
    drag.area += (last.x - start.x) * (p.y - start.y) - (p.x - start.x) * (last.y - start.y)
    drag.last = p
    drag.points.push(p.x,p.y)
    drag.path.lineTo(p.x, p.y)
    preview.clearRect(0, 0, width, height)
    paint(preview, drag, true)
  }
  stage.addEventListener('pointermove', move)
  stage.addEventListener('pointerup', event => {
    if (!drag || drag.id !== event.pointerId) return
    move(event)
    const edit = drag
    cancel()
    if (edit.kind === 'pan') return
    if (edit.kind === 'crop' || edit.kind === 'repair') {
      const [x, y, w, h] = rect(edit.start, edit.last)
      if (edit.kind === 'repair') {
        if (w && h) onRepair(x, y, w, h)
      } else if (w >= 2 && h >= 2) onCrop(x, y, w, h)
      return
    }
    if (edit.kind === 'lasso' && Math.abs(edit.area) < 8) return
    commit(edit)
  })
  function commit(edit) {
    history.length = cursor
    history.push(edit)
    cursor++
    onChange(true)
  }
  for (const name of ['pointercancel', 'lostpointercapture']) {
    stage.addEventListener(name, event => {
      if (drag && drag.id === event.pointerId) cancel()
    })
  }
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && drag) cancel()
  })

  tool('compare')
  return {
    tool, fit, zoom,
    scale: () => scale,
    view: () => ({scale, dx, dy}),
    restoreView(view) {
      cancel()
      scale = view.scale
      dx = view.dx
      dy = view.dy
      transform()
    },
    edits: () => history.slice(0, cursor),
    addRepair(indices) {
      if (indices.length) commit({kind: 'repair', indices: new Uint32Array(indices)})
    },
    restoreEdits(edits) {
      history.length = 0
      for (const edit of edits) history.push(edit)
      cursor = history.length
    },
    brush(px) { if (+px > 0) size = +px },
    color(value) { color = value },
    reset(w, h) {
      width = overlay.width = w
      height = overlay.height = h
      history.length = cursor = 0
      fit()
    },
    canUndo: () => cursor > 0,
    canRedo: () => cursor < history.length,
    undo() { cancel(); if (cursor > 0) { cursor--; onChange() } },
    redo() { cancel(); if (cursor < history.length) { cursor++; onChange() } },
    apply(ctx, transparent = false) {
      for (let i = 0; i < cursor; i++) paint(ctx, history[i], false, transparent)
    }
  }
}
