'use strict'
const $=id=>document.getElementById(id)
const [photo,ink,frame,stage,split]=['photo','ink','frame','stage','split'].map($)
const sliders=['detail','weight','smooth'].map($)
const tabs=[...document.querySelectorAll('.tabs button')]
const tools=[...document.querySelectorAll('[data-tool]')]
const base=document.createElement('canvas')
const checked=id=>$(id).checked
const tr=(a,b)=>$('lang').value==='tr'?a:b
let w=0,h=0,gray,original,sample,version=0,prediction=null,timer,mode=1,tool='compare',busy=false
const editor=createEditor({frame,stage,overlay:$('overlay'),onCrop:crop,onChange:compose})
function status(message){
 const hints={
  pan:tr('Yakınlaştırıp sürükle.','Zoom in and drag.'),
  crop:tr('Dikdörtgen çiz. Kırpma önceki fırça ve seçim işlemlerini siler.','Drag a rectangle. Cropping clears brush edits and selections.'),
  lasso:tr('Dövmenin çevresini çiz. Dışarıdaki çizgiler silinir.','Trace around the tattoo to erase everything outside.'),
  pen:tr('Çizgi eklemek için sürükle.','Drag to add lines.'),
  eraser:tr('Çizgileri silmek için sürükle.','Drag to erase lines.'),
  compare:mode===1?tr('Karşılaştırmak için çizgiyi sürükle.','Drag the divider to compare.'):tr('Düzenlemek için bir araç seç.','Choose a tool to edit.')
 }
 $('status').textContent=message||(busy?tr('Cihazında işleniyor…','Processing on your device…'):
 (checked('ai')?'TEED '+tr('hazır','ready'):tr('Klasik kontur','Classic outline'))+' · '+hints[tool])
}
function translate(){
 document.documentElement.lang=$('lang').value
 document.title='InkTrace — '+tr('Stencil atölyesi','Stencil studio')
 document.querySelectorAll('[data-en]').forEach(el=>{
  el.dataset.tr??=el.textContent
  el.textContent=tr(el.dataset.tr,el.dataset.en)
 })
 split.setAttribute('aria-label',tr('Orijinal fotoğraf yüzdesi','Original photo percentage'))
 info();status();layout()
}
$('lang').onchange=translate
function info(){
 if(!w)return
 $('meta').textContent=(sample?tr('Örnek','Sample')+' · Chelsea':tr('Fotoğraf','Photo'))+' · '+w+' × '+h+' px'
 const width=+$('cm').value,height=width*h/w
 $('size').textContent=$('cm').validity.valid?
 height.toFixed(1)+' cm '+tr('boy','high')+' · '+Math.ceil(width/18)*Math.ceil(height/27)+' × A4 · '+Math.round(w*2.54/width)+' ppi':''
}
function layout(){
 if(!w)return
 const scale=Math.min((stage.clientWidth-36)/w,(stage.clientHeight-36)/h)
 frame.style.width=w*scale+'px';frame.style.height=h*scale+'px'
}
window.onresize=layout
function show(i){
 mode=i
 tabs.forEach((b,n)=>b.setAttribute('aria-pressed',n===i))
 split.hidden=$('divider').hidden=i!==1
 const pos=[100,+split.value,0][i]
 $('divider').style.left=pos+'%'
 photo.style.clipPath=checked('flip')?'inset(0 0 0 '+(100-pos)+'%)':'inset(0 '+(100-pos)+'% 0 0)'
}
function activate(name,i=2){
 tool=name
 editor.tool(name)
 tools.forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===name))
 $('brushBox').hidden=!['pen','eraser'].includes(name)
 show(i);status()
}
tabs.forEach((b,n)=>b.onclick=()=>activate('compare',n))
tools.forEach(b=>b.onclick=()=>activate(b.dataset.tool,b.dataset.tool==='crop'?0:2))
split.oninput=()=>show(1)
$('plus').onclick=()=>editor.zoom(1.35)
$('minus').onclick=()=>editor.zoom(1/1.35)
$('fit').onclick=()=>editor.fit()
$('undo').onclick=()=>editor.undo()
$('redo').onclick=()=>editor.redo()
$('brush').oninput=()=>{
 editor.brush(+$('brush').value)
 $('brushSize').value=$('brush').value+' px'
}
function compose(){
 if(!gray)return
 const ctx=ink.getContext('2d')
 ctx.drawImage(base,0,0)
 editor.apply(ctx)
 $('undo').disabled=!editor.canUndo()
 $('redo').disabled=!editor.canRedo()
}
function draw(){
 clearTimeout(timer);timer=null
 if(!gray||busy)return
 const [detail,weight,smooth]=sliders.map(s=>+s.value)
 const mask=renderStencil(gray,w,h,checked('ai')?prediction:null,{
  detail,weight,smooth,black:$('style').selectedIndex===2,bridge:checked('bridge'),shadow:checked('shadow')
 })
 const ctx=base.getContext('2d'),image=ctx.createImageData(w,h)
 const pixels=new Uint32Array(image.data.buffer)
 for(let i=0;i<mask.length;i++)pixels[i]=mask[i]?0xff000000:0xffffffff
 ctx.putImageData(image,0,0)
 compose()
}
function engine(){
 stopInference()
 clearTimeout(timer)
 $('hd').disabled=!checked('ai')
 busy=checked('ai')&&!prediction
 for(const id of ['printBtn','save','svg'])$(id).disabled=busy
 status()
 if(!busy)return draw()
 const fail=()=>{
  $('ai').checked=false;engine()
  status(tr('TEED başlatılamadı. Klasik kontur açık.','TEED unavailable. Using classic outline.'))
 }
 try{inferEdges(photo,map=>{prediction=map;engine()},fail,checked('hd'))}
 catch{fail()}
}
$('ai').onchange=()=>{if(gray)engine()}
$('hd').onchange=()=>{prediction=null;if(gray)engine()}
function update(){
 sliders.forEach((s,i)=>s.previousElementSibling.querySelector('output').value=s.value+(i===1?' px':''))
 clearTimeout(timer);timer=setTimeout(draw,85)
}
function preset(i){
 $('style').selectedIndex=i
 sliders.forEach((s,j)=>s.value=[[60,1,2],[45,3,3],[50,2,2]][i][j])
 update()
}
$('style').onchange=e=>preset(e.target.selectedIndex)
for(const s of [...sliders,$('bridge'),$('shadow')])s.oninput=update
$('flip').onchange=()=>{
 frame.dataset.mirror=checked('flip')?'1':'0'
 show(mode)
}
$('purple').onchange=()=>ink.classList.toggle('purple',checked('purple'))
$('cm').oninput=info
function mount(source){
 stopInference()
 $('printPages')?.replaceChildren()
 gray=null;prediction=null
 w=source.width;h=source.height
 for(const c of [ink,photo,base]){c.width=w;c.height=h}
 const ctx=photo.getContext('2d')
 ctx.drawImage(source,0,0)
 const data=ctx.getImageData(0,0,w,h).data
 gray=new Uint8Array(w*h)
 for(let i=0;i<gray.length;i++)gray[i]=Math.round(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2])
 split.value=50
 $('cm').value=Math.max(1,Math.min(12,Math.floor(270*w/h)/10))
 layout();editor.reset(w,h);activate('compare',1);info();engine()
}
function crop(x,y,width,height){
 const c=document.createElement('canvas')
 c.width=width;c.height=height
 c.getContext('2d').drawImage(photo,x,y,width,height,0,0,width,height)
 mount(c)
}
function reset(){
 if(!original)return
 for(const id of ['hd','flip','purple','shadow','transparent'])$(id).checked=false
 $('ai').checked=$('bridge').checked=true
 $('brush').value=6;$('brush').oninput()
 $('flip').onchange();$('purple').onchange()
 preset(0);mount(original)
}
$('reset').onclick=reset
async function load(file){
 const id=++version
 if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024))
  return status(tr('20 MB veya daha küçük JPG, PNG veya WebP seç.','Choose JPG, PNG or WebP up to 20 MB.'))
 const url=file?URL.createObjectURL(file):demo
 try{
  const img=new Image()
  img.src=url
  await img.decode()
  if(id!==version)return
  const scale=Math.min(1,2400/Math.max(img.width,img.height),Math.sqrt(4000000/(img.width*img.height)))
  const c=document.createElement('canvas')
  c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale))
  const ctx=c.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height)
  original=c;sample=!file
 }catch{
  if(id===version)status(tr('Görsel açılamadı.','Unable to open image.'))
  return
 }finally{if(file)URL.revokeObjectURL(url)}
 reset()
}
$('upload').onclick=()=>$('file').click()
$('file').onchange=e=>{if(e.target.files.length)load(e.target.files[0]);e.target.value=''}
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length)load(e.dataTransfer.files[0])}
$('example').onclick=()=>load()
function outputCanvas(){
 if(timer)draw()
 if(!checked('flip'))return ink
 const c=document.createElement('canvas')
 c.width=w;c.height=h
 const ctx=c.getContext('2d')
 ctx.translate(w,0);ctx.scale(-1,1);ctx.drawImage(ink,0,0)
 return c
}
$('save').onclick=()=>InkExport.png(outputCanvas(),checked('transparent'))
$('svg').onclick=()=>InkExport.svg(outputCanvas())
$('printBtn').onclick=()=>{
 if($('cm').reportValidity())InkExport.print(outputCanvas(),+$('cm').value,$('lang').value)
}
window.addEventListener('afterprint',()=>$('printPages')?.replaceChildren())
translate()
load()
