'use strict'
;(() => {
  function ruler() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('class','scaleBar')
    svg.setAttribute('viewBox','0 0 50 4')
    svg.style.overflow = 'visible'
    svg.innerHTML = `<path stroke="black" stroke-width=".2" fill="none"
      d="M0 1V3H50V1 M10 1V3 M20 1V3 M30 1V3 M40 1V3"/>
      <text x="-2" y="3" text-anchor="end" style="font:2.5px sans-serif;fill:black">5 cm</text>`
    return svg
  }

  // Reuse the final print sheets. Scaling is confined to the screen preview.
  function confirm(container, en) {
    const dialog = document.createElement('dialog')
    dialog.id = 'printPreview'
    dialog.setAttribute('aria-labelledby','previewTitle')
    dialog.innerHTML = `
      <style>
        #printPreview{background:var(--panel);color:white;border:1px solid var(--line);
          border-radius:16px;width:min(94vw,520px);padding:14px;max-height:94dvh}
        #printPreview::backdrop{background:#000b}
        #printPreview .controls{display:flex;justify-content:space-between;gap:8px;align-items:center}
        #printPreview button{min-height:44px;min-width:44px}
        #printPreview p{font-size:13px;color:var(--muted);margin:10px 0}
        #printPreview #printPages{display:block;position:relative;overflow:hidden;background:white;
          margin:10px auto 0;width:min(100%,max(154px,calc((94dvh - 218px)*.70707)));aspect-ratio:210/297}
        #printPreview .printPage{position:absolute;left:50%;top:50%}
      </style>
      <div class="controls">
        <strong id="previewTitle">${en?'Print preview':'Baskı önizlemesi'}</strong>
        <button id="prevSheet" aria-label="${en?'Previous page':'Önceki sayfa'}">‹</button>
        <span aria-live="polite" id="sheetCount"></span>
        <button id="nextSheet" aria-label="${en?'Next page':'Sonraki sayfa'}">›</button>
      </div>
      <p>${en?'Print on A4 at 100% (actual size). Check that the scale bar measures 5 cm.':
        'A4 kâğıda %100 ölçekte (gerçek boyut) yazdır. Çıktıdaki cetvelin 5 cm olduğunu kontrol et.'}</p>
      <div class="controls">
        <button id="cancelPrint">${en?'Back':'Geri'}</button>
        <button class="orange" id="confirmPrint">${window.InkIOS?(en?'Share PDF':'PDF paylaş'):(en?'Print / PDF':'Yazdır / PDF')}</button>
      </div>`
    const sheets = [...container.children]
    const find = id => dialog.querySelector('#'+id)
    const previous = find('prevSheet'), next = find('nextSheet')
    let index = 0
    function show(i) {
      index = i
      const scale = container.getBoundingClientRect().width / (21 * 96 / 2.54)
      sheets.forEach((sheet,n) => {
        sheet.hidden = n !== i
        sheet.style.transform = 'translate(-50%,-50%) scale('+scale+')'
      })
      previous.disabled = i === 0
      next.disabled = i === sheets.length-1
      find('sheetCount').textContent = (i+1)+'/'+sheets.length
    }
    previous.hidden = next.hidden = sheets.length === 1
    previous.onclick = () => show(index-1)
    next.onclick = () => show(index+1)
    find('cancelPrint').onclick = () => dialog.close()
    find('confirmPrint').onclick = () => dialog.close('print')
    dialog.onkeydown = e => e.stopPropagation()
    dialog.querySelector('p').before(container)
    document.body.append(dialog)
    dialog.showModal()
    show(0)
    const observer = new ResizeObserver(() => show(index))
    observer.observe(container)
    return new Promise(resolve => {
      dialog.onclose = () => {
        observer.disconnect()
        const print = dialog.returnValue === 'print'
        for (const sheet of sheets) {
          sheet.hidden = false
          sheet.style.transform = ''
        }
        if (!print) container.replaceChildren()
        document.body.append(container)
        dialog.remove()
        resolve(print)
      }
    })
  }
  window.InkPreview = {ruler, confirm}
})()
