'use strict'
;(() => {
  function download(blob, name) {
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

  function print(canvas, widthCm, lang = 'tr') {
    const width = Number(widthCm)
    const scale = width / canvas.width
    const height = canvas.height * scale
    const cols = Math.ceil(width / 18)
    const rows = Math.ceil(height / 27 - 1e-10)
    const en = lang.startsWith('en')
    if (!(width > 0 && height > 0 && rows * cols <= 100)) {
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
          @page {size:A4 portrait;margin:9mm}
          html,body {display:block!important;margin:0!important;padding:0!important;
            width:auto!important;height:auto!important;overflow:visible!important;background:white!important}
          body > :not(#printPages) {display:none!important}
          #printPages {display:block!important}
          #printPages .printPage {position:relative;display:block;width:19cm;height:27.95cm;
            margin:0 auto;break-inside:avoid;break-after:page}
          #printPages .printPage:last-child {break-after:auto}
          #printPages .printTile {position:absolute;left:5mm;top:4mm;overflow:hidden}
          #printPages canvas {display:block;position:absolute;max-width:none;max-height:none}
          #printPages svg {position:absolute;left:0;top:0;width:19cm;height:27.8cm}
          #printPages small {position:absolute;bottom:0;left:0;width:100%;text-align:center;
            font:7pt/1 sans-serif;color:black}
        }`
      document.head.append(style)
    }
    container.replaceChildren()
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const page = document.createElement('section')
        page.className = 'printPage'
        const x = col * 18, y = row * 27
        const tw = Math.min(18, width - x), th = Math.min(27, height - y)
        // Copy whole source pixels. Clip fractional edges in CSS to keep
        // adjoining tiles on the same pixel grid, including the last tile.
        const sx = Math.floor(x / scale), sy = Math.floor(y / scale)
        const tile = document.createElement('div')
        tile.className = 'printTile'
        tile.style.width = tw + 'cm'
        tile.style.height = th + 'cm'
        const out = document.createElement('canvas')
        out.width = Math.min(canvas.width, Math.ceil((x + tw) / scale)) - sx
        out.height = Math.min(canvas.height, Math.ceil((y + th) / scale)) - sy
        out.style.width = out.width * scale + 'cm'
        out.style.height = out.height * scale + 'cm'
        out.style.left = (sx * scale - x) + 'cm'
        out.style.top = (sy * scale - y) + 'cm'
        out.getContext('2d').drawImage(canvas, sx, sy, out.width, out.height, 0, 0, out.width, out.height)
        tile.append(out)
        const marks = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        marks.setAttribute('viewBox', '0 0 190 278')
        const lines = document.createElementNS(marks.namespaceURI, 'path')
        const right = 5 + 10 * tw, bottom = 4 + 10 * th
        lines.setAttribute('d', `M1 4h3M5 0v3M${right + 1} 4h3M${right} 0v3
          M1 ${bottom}h3M5 ${bottom + 1}v3M${right + 1} ${bottom}h3M${right} ${bottom + 1}v3`)
        lines.setAttribute('stroke', 'black')
        lines.setAttribute('stroke-width', '0.2')
        marks.append(lines)
        const label = document.createElement('small')
        label.textContent = `InkTrace · ${en ? 'Row' : 'Satır'} ${row + 1}/${rows} · ${en ? 'Column' : 'Sütun'} ${col + 1}/${cols} · ${width} × ${height.toFixed(2)} cm · 100%`
        page.append(tile, marks, label)
        container.append(page)
      }
    }
    window.print()
  }

  window.InkExport = {png, svg, print}
})()
