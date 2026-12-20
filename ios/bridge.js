'use strict'
;(() => {
 const port=window.webkit.messageHandlers.ink
 const send=(action,values={})=>port.postMessage({action,lang:$('lang').value,...values})
 const footer=document.querySelector('footer')
 const info=document.createElement('button')
 footer.querySelector('span').remove()
 info.innerHTML='<span data-en="Privacy & licenses">Gizlilik ve lisanslar</span>'
 info.onclick=()=>send('info',{lang:$('lang').value})
 footer.prepend(info)
 $('upload').onclick=()=>send('pick')
 if(navigator.language.startsWith('en'))$('lang').value='en'
 translate()
 window.InkIOS={
  async receive(base64,mime){
   const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
   await load(new File([bytes],'photo',{type:mime}))
  },
  share(blob,name){
   const reader=new FileReader()
   reader.onload=()=>send('share',{name,data:reader.result.split(',')[1]})
   reader.onerror=()=>status(tr('Paylaşım hazırlanamadı.','Unable to prepare sharing.'))
   reader.readAsDataURL(blob)
  },
  pdf(canvas,pages,variants){
   const bitmaps=[], ids=new Map()
   const standard=variants?null:canvas.toDataURL()
   const sheets=pages.map(page=>page.tiles.map(tile=>{
    const src=variants?variants(tile.width):standard
    if(!ids.has(src)){
     ids.set(src,bitmaps.length)
     bitmaps.push(src.split(',')[1])
    }
    return {...tile,bitmap:ids.get(src)}
   }))
   send('pdf',{sheets,bitmaps})
  }
 }
})()
