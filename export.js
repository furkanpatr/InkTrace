'use strict'
;(() => {
  function download(blob, name) {
    if (window.InkIOS) return window.InkIOS.share(blob, name)
    const a = document.createElement('a')
    const url = URL.createObjectURL(blob)
    a.download = name
    a.href = url
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  function png(canvas, transparent = false) {
    canvas.toBlob(blob => {
      if (blob) download(blob, transparent ? 'inktrace-transparent.png' : 'inktrace-stencil.png')
    }, 'image/png')
  }

  function svg(canvas) {
    const {width: w, height: h} = canvas
    const pixels = canvas.getContext('2d').getImageData(0, 0, w, h).data
    const stride = w + 1
    const links = new Uint8Array(stride * (h + 1))
    const dark = p => pixels[p+3]>=128 && !(pixels[p]|pixels[p+1]|pixels[p+2])
    const runs = new Map()
    const rgb = p => (pixels[p]<<16) | (pixels[p+1]<<8) | pixels[p+2]
    // Clockwise unit edges on the pixel grid, omitting shared edges.
    // Each vertex stores a mask of exits: right, down, left, up.
    for (let y = 0, p = 0; y < h; y++) {
      for (let x = 0; x < w; x++, p += 4) {
        if (pixels[p+3]<128) continue
        if (!dark(p)) {
          // Group adjacent pixels of the same ink into horizontal vector runs.
          const color=rgb(p), start=x
          while(x+1<w && pixels[p+7]>=128 && rgb(p+4)===color){x++;p+=4}
          if(!runs.has(color))runs.set(color,[])
          const length=x-start+1
          runs.get(color).push('M'+start+' '+y+'h'+length+'v1h-'+length+'Z')
          continue
        }
        const k = y * stride + x
        if (!y || !dark(p - w * 4)) links[k] |= 1
        if (x === w - 1 || !dark(p + 4)) links[k + 1] |= 2
        if (y === h - 1 || !dark(p + w * 4)) links[k + stride + 1] |= 4
        if (!x || !dark(p - 4)) links[k + stride] |= 8
      }
    }
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path fill="black" fill-rule="evenodd" d="`]
    const step = [1, stride, -1, -stride]
    const direction = mask => 31 - Math.clz32(mask)
    let chunk = ''
    for (let start = 0; start < links.length; start++) {
      while (links[start]) {
        let vertex = start, dir = direction(links[start])
        chunk += 'M' + (start % stride) + ' ' + Math.floor(start / stride)
        do {
          // Coalesce straight runs and close the final segment with Z.
          do {
            links[vertex] &= ~(1 << dir)
            vertex += step[dir]
          } while (vertex !== start && (links[vertex] & (1 << dir)))
          if (vertex === start) break
          chunk += dir % 2 ? 'V' + Math.floor(vertex / stride) : 'H' + (vertex % stride)
          const right = (dir + 1) % 4
          dir = links[vertex] & (1 << right) ? right : direction(links[vertex])
        } while (vertex !== start)
        chunk += 'Z'
        if (chunk.length > 65536) {
          parts.push(chunk)
          chunk = ''
        }
      }
    }
    parts.push(chunk, '"/>')
    for (const [color,paths] of runs) {
      parts.push('<path fill="#'+color.toString(16).padStart(6,'0')+'" d="',paths.join(''),'"/>')
    }
    parts.push('</svg>')
    download(new Blob(parts, {type: 'image/svg+xml'}), 'inktrace-stencil.svg')
  }

  // All copies share an aspect ratio. Place taller copies first so later
  // additions to a row can never increase its height. Units are centimetres.
  function plan(widths, w, h) {
    const pages = [], gap = 0.6
    if (!widths.length || widths.length > 100 || !(w > 0 && h > 0)) return null
    for (const width of [...widths].sort((a,b) => b-a)) {
      if (!(width >= 1 && width <= 180)) return null
      const height = width * h / w
      const cols = Math.ceil(width / 18), rows = Math.ceil(height / 27 - 1e-10)
      const copy = {width, height, cols, rows}
      if (cols * rows > 1) {
        if (pages.length + cols * rows > 100) return null
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            pages.push({tiles:[{...copy,row,col,left:0,top:0}], shelves:[], next:Infinity})
          }
        }
        continue
      }
      let page, shelf
      for (const p of pages) {
        shelf = p.shelves.find(s => s.next + width <= 18 + 1e-10)
        if (shelf) { page = p; break }
      }
      if (!shelf) {
        page = pages.find(p => p.next + height <= 27 + 1e-10)
        if (!page) {
          if (pages.length === 100) return null
          page = {tiles:[], shelves:[], next:0}
          pages.push(page)
        }
        shelf = {top:page.next,next:0}
        page.shelves.push(shelf)
        page.next += height + gap
      }
      page.tiles.push({...copy,row:0,col:0,left:shelf.next,top:shelf.top})
      shelf.next += width + gap
    }
    return pages
  }

  async function print(canvas, widths, lang = 'tr', variants = null) {
    widths = Array.isArray(widths) ? widths : [Number(widths)]
    const pages = plan(widths, canvas.width, canvas.height)
    const en = lang.startsWith('en')
    if (!pages) {
      window.alert(en ? 'Choose a positive size fitting up to 100 A4 pages.' :
        'En fazla 100 A4 sayfasına sığan pozitif bir ölçü girin.')
      return
    }
    let container = document.getElementById('printPages')
    if (!container) {
      container = document.createElement('div')
      container.id = 'printPages'
      document.body.append(container)
    }
    if (!document.getElementById('inkPrintStyle')) {
      const style = document.createElement('style')
      style.id = 'inkPrintStyle'
      style.textContent = `
        #printPages {display:none}
        @media print {
          @page {size:A4 portrait;margin:8mm}
          html,body {display:block!important;margin:0!important;padding:0!important;
            width:auto!important;height:auto!important;overflow:visible!important;background:white!important}
          body > :not(#printPages) {display:none!important}
          #printPages {display:block!important}
        }
          #printPages .printPage {position:relative;display:block;width:19cm;height:28cm;
            margin:0 auto;break-inside:avoid;break-after:page}
          #printPages .printPage:last-child {break-after:auto}
          #printPages .printTile {position:absolute;left:5mm;top:4mm;overflow:hidden}
          #printPages canvas, #printPages img {display:block;position:absolute;max-width:none;max-height:none}
          #printPages svg {position:absolute;left:0;top:0;width:19cm;height:27.8cm}
          #printPages .scaleBar {left:13cm;top:27.6cm;width:5cm;height:4mm}
          #printPages small {position:absolute;bottom:0;left:5mm;
            font:7pt/1 sans-serif;color:black}`
      document.head.append(style)
    }
    container.replaceChildren()
    // Share one decoded bitmap across copies, including clipped oversized tiles.
    const shared = widths.length > 1 && !variants ? canvas.toDataURL() : null
    for (const [index, {tiles}] of pages.entries()) {
      const page = document.createElement('section')
      page.className = 'printPage'
      const marks = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      marks.setAttribute('viewBox', '0 0 190 278')
      const label = document.createElement('small')
      label.textContent = `InkTrace · ${index+1}/${pages.length} · 100%`
      for (const {width,height,row,col,rows,cols,left,top} of tiles) {
        const scale = width / canvas.width
        const x = col * 18, y = row * 27
        const tw = Math.min(18, width - x), th = Math.min(27, height - y)
        // Copy whole source pixels. Clip fractional edges in CSS to keep
        // adjoining tiles on the same pixel grid, including the last tile.
        const sx = Math.floor(x / scale), sy = Math.floor(y / scale)
        const tile = document.createElement('div')
        tile.className = 'printTile'
        tile.style.width = tw + 'cm'
        tile.style.height = th + 'cm'
        tile.style.left = (0.5 + left) + 'cm'
        tile.style.top = (0.4 + top) + 'cm'
        if (shared || variants) {
          const img = new Image()
          img.src = variants ? variants(width) : shared
          img.style.cssText = `width:${width}cm;height:${height}cm;left:${-x}cm;top:${-y}cm`
          tile.append(img)
        } else {
          const out = document.createElement('canvas')
          out.width = Math.min(canvas.width, Math.ceil((x + tw) / scale)) - sx
          out.height = Math.min(canvas.height, Math.ceil((y + th) / scale)) - sy
          out.style.width = out.width * scale + 'cm'
          out.style.height = out.height * scale + 'cm'
          out.style.left = (sx * scale - x) + 'cm'
          out.style.top = (sy * scale - y) + 'cm'
          out.getContext('2d').drawImage(canvas, sx, sy, out.width, out.height, 0, 0, out.width, out.height)
          tile.append(out)
        }
        page.append(tile)
        const lines = document.createElementNS(marks.namespaceURI, 'path')
        lines.setAttribute('transform', `translate(${left*10} ${top*10})`)
        const right = 5 + 10 * tw, bottom = 4 + 10 * th
        lines.setAttribute('d', `M1 4h3M5 0v3M${right + 1} 4h3M${right} 0v3
          M1 ${bottom}h3M5 ${bottom + 1}v3M${right + 1} ${bottom}h3M${right} ${bottom + 1}v3`)
        lines.setAttribute('stroke', 'black')
        lines.setAttribute('stroke-width', '0.2')
        marks.append(lines)
        if (tiles.length === 1) {
          label.textContent += ` · ${width} × ${height.toFixed(2)} cm`
          if (rows * cols > 1) label.textContent += ` · ${en ? 'Row' : 'Satır'} ${row+1}/${rows} · ${en ? 'Column' : 'Sütun'} ${col+1}/${cols}`
        } else {
          const caption = document.createElementNS(marks.namespaceURI, 'text')
          caption.setAttribute('x', 5 + 10 * left + 5 * tw)
          caption.setAttribute('y', bottom + 10 * top + 3.3)
          caption.setAttribute('text-anchor','middle')
          caption.setAttribute('style', 'font:2.4px sans-serif;fill:black')
          caption.textContent = width + ' cm'
          marks.append(caption)
        }
      }
      page.append(marks,label,window.InkPreview.ruler())
      container.append(page)
    }
    if (shared || variants) await Promise.all([...container.querySelectorAll('img')].map(img => img.decode()))
    if (!await window.InkPreview.confirm(container, en)) return
    if (window.InkIOS) {
      container.replaceChildren()
      return window.InkIOS.pdf(canvas, pages, variants)
    }
    window.print()
  }

  window.InkExport = {png, svg, print, plan}
})()
