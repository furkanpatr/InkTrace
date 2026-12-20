'use strict'
const $=id=>document.getElementById(id)
const [photo,ink,frame,stage,split]=['photo','ink','frame','stage','split'].map($)
const sliders=['detail','weight','smooth'].map($)
const tabs=[...document.querySelectorAll('.tabs button')]
const tools=[...document.querySelectorAll('[data-tool]')]
const base=document.createElement('canvas')
const trace=$('trace'),reference=$('reference')
let traceMask=null,traceDirty=true
const checked=id=>$(id).checked
const tr=(a,b)=>$('lang').value==='tr'?a:b
let w=0,h=0,gray,original,sample,version=0,prediction=null,timer,mode=1,tool='compare',busy=false
let paper=false
let tones=null
const realism=()=>checked('realism')
const toneControls=['texture','shade','fade'].map($)
function tonePanel(){
 const enabled=realism()
 for(const id of ['stencilPanel','stencilOptions','repairSettings','svg'])$(id).hidden=enabled
 $('tonePanel').hidden=!enabled
 tools.find(b=>b.dataset.tool==='repair').disabled=enabled
 tabs[2].querySelector('span').textContent=enabled?'Realism':'Stencil'
 for(const s of toneControls)s.previousElementSibling.querySelector('output').value=s.value+'%'
}
for(const s of toneControls)s.oninput=()=>{tonePanel();update()}
$('fadeBackground').oninput=update
$('realism').onchange=()=>{
 if(!realism())tones=null
 tonePanel()
 if(tool==='crop')cancelCrop()
 activate('compare',2)
 if(gray)engine()
}
let suggested='auto'
let subjectBounds=null
const activeStyle=()=>$('style').value==='smart'?suggested:$('style').value
function showSuggestion(){
 const name=$('style').querySelector('option[value="'+suggested+'"]').textContent
 $('smart').textContent=tr('Otomatik','Automatic')+' · '+name
}
const drawingMode=()=>paper&&checked('lineArt')
let region, beforeCrop, sourcePixels, separation
const past=[], future=[]
const editor=createEditor({frame,stage,overlay:$('overlay'),photo,onCrop:crop,onRepair:repairArea,onChange(newEdit){
 if(newEdit)future.length=0
 compose()
 window.projects?.changed()
}})
function status(message){
 const hints={
  pan:tr('Yakınlaştırıp sürükle.','Zoom in and drag.'),
  repair:tr('Onarılacak bölgeyi sürükleyerek seç. Yalnız bu alan için otomatik bağlamayı kapat.','Drag over a gap. Disable automatic linking to repair only the selection.'),
  crop:tr('Alanı çiz. İptal için tekrar Kırp’a bas veya Esc kullan.','Drag a rectangle. Press Crop again or Esc to cancel.'),
  lasso:tr('Dövmenin çevresini çiz. Dışarıdaki çizgiler silinir.','Trace around the tattoo to erase everything outside.'),
  pen:tr('Çizgi eklemek için sürükle.','Drag to add lines.'),
  eraser:tr('Çizgileri silmek için sürükle.','Drag to erase lines.'),
  compare:mode===1?tr('Karşılaştırmak için çizgiyi sürükle.','Drag the divider to compare.'):tr('Düzenlemek için bir araç seç.','Choose a tool to edit.')
 }
 $('status').textContent=message||(busy?tr('Cihazında işleniyor…','Processing on your device…'):
 (realism()?'Realism':drawingMode()?tr('Çizim modu','Line art'):checked('ai')?'TEED '+tr('hazır','ready'):tr('Klasik kontur','Classic outline'))+' · '+hints[tool])
}
function translate(){
 document.documentElement.lang=$('lang').value
 document.title='InkTrace — '+tr('Stencil atölyesi','Stencil studio')
 document.querySelectorAll('[data-en]').forEach(el=>{
  el.dataset.tr??=el.textContent
  el.textContent=tr(el.dataset.tr,el.dataset.en)
 })
 split.setAttribute('aria-label',tr('Orijinal fotoğraf yüzdesi','Original photo percentage'))
 tonePanel();showSuggestion();info();status();layout();if(gray&&!busy)inspect()
}
$('lang').onchange=translate
function printWidths(){
 if(!checked('multiPrint'))return [+$('cm').value]
 return $('widths').value.trim().split(/\s*[-–;]\s*|\s+/).map(part=>
  /^\d{1,3}([.,]\d)?$/.test(part)?Number(part.replace(',','.')):NaN)
}
function info(){
 if(!w)return
 $('example').hidden=sample
 $('meta').textContent=(sample?tr('Örnek','Sample')+' · Chelsea':tr('Fotoğraf','Photo'))+' · '+w+' × '+h+' px'
 const multi=checked('multiPrint'), widths=printWidths()
 $('cm').parentElement.hidden=$('cm').disabled=multi
 $('multiFields').hidden=$('widths').disabled=!multi
 if(multi){
  const pages=InkExport.plan(widths,w,h)
  const error=widths.some(n=>!(n>=1&&n<=180))?
   tr('1–180 cm arası enler gir (8-9-10).','Enter widths from 1 to 180 cm (8-9-10).'):
   !pages?tr('En fazla 100 kopya ve 100 A4.','Maximum 100 copies and 100 A4 sheets.'):''
  $('widths').setCustomValidity(error)
  $('size').textContent=error||widths.length+tr(' adet',' print'+(widths.length===1?'':'s'))+' · '+pages.length+' × A4'
  return
 }
 const width=widths[0],height=width*h/w
 $('size').textContent=$('cm').validity.valid?
 height.toFixed(1)+' cm '+tr('boy','high')+' · '+Math.ceil(width/18)*Math.ceil(height/27-1e-10)+' × A4 · '+Math.round(w*2.54/width)+' ppi':''
}
function layout(){
 if(!w)return
 const scale=Math.min((stage.clientWidth-36)/w,(stage.clientHeight-36)/h)
 frame.style.width=w*scale+'px';frame.style.height=h*scale+'px'
}
window.onresize=layout
// The photo stays below this transparent preview. Only the original ink
// canvas is used by detection, edits and opaque exports.
function refreshTrace(){
 if(trace.hidden||!traceDirty||!traceMask)return
 if(trace.width!==w||trace.height!==h){trace.width=w;trace.height=h}
 const ctx=trace.getContext('2d')
 const data=ctx.createImageData(w,h)
 const alphaScale=realism()?1:255
 for(let i=0;i<traceMask.length;i++)data.data[4*i+3]=traceMask[i]*alphaScale
 ctx.putImageData(data,0,0)
 editor.apply(ctx,true)
 traceDirty=false
}
function updateReference(){
 const amount=+reference.value
 const active=mode===2&&(tool==='pen'||tool==='eraser')&&amount>0
 $('referenceValue').value=amount+'%'
 reference.setAttribute('aria-valuetext',amount+'%')
 frame.style.setProperty('--reference',amount/100)
 frame.classList.toggle('tracing',active)
 trace.hidden=!active
 refreshTrace()
}
reference.oninput=updateReference
function show(i){
 mode=i
 tabs.forEach((b,n)=>b.setAttribute('aria-pressed',n===i))
 split.hidden=$('divider').hidden=i!==1
 const pos=[100,+split.value,0][i]
 $('divider').style.left=pos+'%'
 photo.style.clipPath=checked('flip')?'inset(0 0 0 '+(100-pos)+'%)':'inset(0 '+(100-pos)+'% 0 0)'
 updateReference()
}
function activate(name,i=2){
 if(realism()&&name==='repair')name='compare'
 if(name!=='crop')beforeCrop=null
 tool=name
 editor.tool(name)
 tools.forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===name))
 $('brushBox').hidden=!['pen','eraser'].includes(name)
 $('colors').hidden=name!=='pen'
 show(i);status()
 if(name!=='compare'){
  const rect=stage.getBoundingClientRect()
  if(rect.top<0||rect.bottom>innerHeight)stage.scrollIntoView({block:'nearest'})
 }
}
tabs.forEach((b,n)=>b.onclick=()=>activate('compare',n))
function currentView(){
 return {mode,tool,split:split.value,view:editor.view()}
}
function cancelCrop(){
 if(!beforeCrop)return
 const previous=beforeCrop
 editor.restoreView(previous.view)
 split.value=previous.split
 activate(previous.tool,previous.mode)
}
tools.forEach(b=>b.onclick=()=>{
 if(b.dataset.tool!=='crop')return activate(b.dataset.tool)
 if(beforeCrop)return cancelCrop()
 beforeCrop=currentView()
 editor.fit()
 activate('crop',0)
})
window.addEventListener('keydown',e=>{if(e.key==='Escape')cancelCrop()})
split.oninput=()=>show(1)
$('plus').onclick=()=>editor.zoom(1.35)
$('minus').onclick=()=>editor.zoom(1/1.35)
$('fit').onclick=()=>editor.fit()
function snapshot(){
 return {...(beforeCrop||currentView()),region,cm:$('cm').value,edits:editor.edits(),lineArt:checked('lineArt')}
}
function restoreCrop(from,to){
 to.push(snapshot())
 const state=from.pop()
 mount(state.region,state)
 window.projects.changed()
}
$('undo').onclick=()=>{
 if(beforeCrop)return cancelCrop()
 if(editor.canUndo())editor.undo()
 else if(past.length)restoreCrop(past,future)
}
$('redo').onclick=()=>{
 if(beforeCrop)return cancelCrop()
 if(editor.canRedo())editor.redo()
 else if(future.length)restoreCrop(future,past)
}
$('brush').oninput=()=>{
 editor.brush(+$('brush').value)
 $('brushSize').value=$('brush').value+' px'
}
function chooseColor(value){
 $('penColor').value=value
 editor.color(value)
 for(const b of $('colors').querySelectorAll('button'))b.setAttribute('aria-pressed',b.value===value)
}
for(const [value,label] of Object.entries({
 '#000000':'Siyah / Black','#7738c8':'Mor / Purple','#2563eb':'Mavi / Blue',
 '#dc2626':'Kırmızı / Red','#f97316':'Turuncu / Orange','#159568':'Yeşil / Green','#e83891':'Pembe / Pink'
})){
 const button=document.createElement('button')
 button.value=value
 button.title=label
 button.setAttribute('aria-label',label)
 button.style.setProperty('--color',value)
 button.onclick=()=>chooseColor(value)
 $('colors').append(button)
}
$('penColor').oninput=e=>chooseColor(e.target.value)
function compose(){
 if(!gray)return
 const ctx=ink.getContext('2d')
 ctx.drawImage(base,0,0)
 editor.apply(ctx)
 traceDirty=true
 refreshTrace()
 inspect()
 $('undo').disabled=!editor.canUndo()&&!past.length
 $('redo').disabled=!editor.canRedo()&&!future.length
}
function settings(){
 const [detail,weight,smooth]=sliders.map(s=>+s.value)
 return {detail,weight,smooth,lineArt:drawingMode(),keepHairlines:!paper&&checked('lineArt'),black:(paper||!checked('lineArt'))&&$('style').value!=='smart'&&stencilProfiles[activeStyle()].black,
  bridge:checked('bridge'),curves:checked('curves'),shadow:checked('shadow'),
  preserveDots:checked('preserveDots'),strength:$('strength').value}
}
function inkMask(x,y,width,height){
 const data=ink.getContext('2d').getImageData(x,y,width,height).data
 const mask=new Uint8Array(width*height)
 for(let i=0;i<mask.length;i++)mask[i]=Math.min(data[i*4],data[i*4+1],data[i*4+2])<160?1:0
 return mask
}
function repairArea(x,y,width,height){
 if(!gray||busy)return
 if(timer)draw()
 // Include context for tangent estimation, but commit only pixels inside the drag.
 const left=Math.max(0,x-18),top=Math.max(0,y-18)
 const W=Math.min(w,x+width+18)-left,H=Math.min(h,y+height+18)-top
 const mask=inkMask(left,top,W,H)
 const result=repairMask(mask,W,H,$('strength').value,drawingMode()&&checked('curves'))
 const indices=[]
 for(let v=y;v<y+height;v++)for(let u=x;u<x+width;u++){
  const k=(v-top)*W+u-left
  if(!mask[k]&&result[k])indices.push(v*w+u)
 }
 if(!indices.length)return status(tr('Bu alanda güvenle birleştirilebilecek uç bulunamadı.','No compatible ends in this area.'))
 editor.addRepair(indices)
 status(tr('Seçim onarıldı. Geri ile kaldırabilirsin.','Area repaired. Use Undo to revert.'))
}
let autoAdded=null
function inspect(){
 const layer=$('inspection'),label=$('review')
 layer.hidden=label.hidden=busy||realism()||!(checked('preview')||checked('detect'))
 if(layer.hidden)return
 if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
 const ctx=layer.getContext('2d')
 ctx.clearRect(0,0,w,h)
 const mask=inkMask(0,0,w,h)
 const summary=[]
 if(checked('preview')){
  const added=autoAdded?.slice()||new Uint8Array(w*h)
  for(const edit of editor.edits())if(edit.kind==='repair')for(const i of edit.indices)added[i]=1
  let count=0
  ctx.fillStyle='#009b76'
  const size=Math.max(1,Math.ceil(w/Math.max(1,frame.clientWidth)))
  for(let i=0;i<added.length;i++)if(added[i]&&mask[i]){
   ctx.fillRect(i%w+.5-size,Math.floor(i/w)+.5-size,size*2,size*2)
   count++
  }
  summary.push(tr('Yeşil onarım','Green repairs')+' · '+count+' px')
 }
 if(checked('detect')){
  const pairs=findGaps(mask,w,h)
  const scale=Math.max(.5,w/Math.max(1,frame.clientWidth))
  ctx.strokeStyle='#e82439';ctx.lineWidth=1.8*scale
  for(const {x,y,r} of pairs){
   ctx.beginPath();ctx.arc(x+.5,y+.5,Math.max(r,6*scale),0,2*Math.PI);ctx.stroke()
  }
  summary.push(tr('Kırmızı olası kopukluk','Possible gaps in red')+' · '+pairs.length)
 }
 label.textContent=summary.join('   /   ')+tr('  (yalnızca önizleme)','  (preview only)')
}
// Use the first requested width for preview and PNG. Limit the number of
// distinct bitmaps for large print batches without changing physical sizes.
function detailWidth(cm){
 return Number.isFinite(cm)&&cm>0?Math.max(3,Math.min(16,Math.round(cm))):12
}
function renderTones(canvas,cm){
 tones??=realismLayers(gray,w,h,sourcePixels)
 const mask=realismInk(gray,w,h,tones,...toneControls.map(s=>+s.value),checked('fadeBackground'),cm)
 const ctx=canvas.getContext('2d'),image=ctx.createImageData(w,h)
 for(let i=0;i<mask.length;i++){
  const j=i*4
  image.data[j]=image.data[j+1]=image.data[j+2]=255-mask[i]
  image.data[j+3]=255
 }
 ctx.putImageData(image,0,0)
 return mask
}
function draw(){
 clearTimeout(timer);timer=null
 if(!gray||busy)return
 if(realism()){
  traceMask=renderTones(base,detailWidth(printWidths()[0]))
  return compose()
 }
 const opts=settings(),map=checked('ai')?prediction:null
 if(map&&!opts.lineArt&&checked('isolate')){
  opts.style=activeStyle()
  opts.protectFaint=checked('clearShadows')
  opts.rgba=sourcePixels
  const key=opts.style+'-'+opts.detail+'-'+opts.smooth
  if(separation?.key!==key||separation.map!==map){
   separation={key,map,mask:photoInk(gray,sourcePixels,w,h,opts.style,opts.detail,map,opts.smooth)}
  }
  opts.photoMask=separation.mask
  if($('style').value==='smart'&&!opts.photoMask.includes(1))delete opts.photoMask
 }
 function render(options){
  const result=renderStencil(gray,w,h,map,options)
  if(paper)return result
  return cleanPhoto(result,gray,w,h,activeStyle(),checked('clearBackground'),checked('clearShadows'),sourcePixels,subjectBounds)
 }
 const mask=render(opts)
 traceMask=mask
 autoAdded=null
 if(checked('preview')&&opts.bridge){
  const raw=render({...opts,bridge:false})
  autoAdded=raw.map((v,i)=>!v&&mask[i]===1?1:0)
 }
 const ctx=base.getContext('2d'),image=ctx.createImageData(w,h)
 const pixels=new Uint32Array(image.data.buffer)
 for(let i=0;i<mask.length;i++)pixels[i]=mask[i]?0xff000000:0xffffffff
 ctx.putImageData(image,0,0)
 compose()
}
function engine(){
 stopInference()
 clearTimeout(timer)
 $('ai').disabled=drawingMode()
 $('skinSetting').hidden=drawingMode()||!checked('ai')
 $('curveSetting').hidden=!drawingMode()
 $('dotSetting').hidden=!drawingMode()
 $('hd').disabled=drawingMode()||!checked('ai')
 busy=!realism()&&!drawingMode()&&checked('ai')&&!prediction
 if(busy)$('inspection').hidden=$('review').hidden=true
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
$('lineArt').onchange=()=>{if(gray)engine()}
$('hd').onchange=()=>{prediction=null;separation=null;if(gray)engine()}
function update(){
 $('curves').disabled=$('strength').value==='light'
 sliders.forEach((s,i)=>s.previousElementSibling.querySelector('output').value=s.value+(i===1?' px':''))
 clearTimeout(timer);timer=setTimeout(draw,85)
}
function preset(i){
 $('style').selectedIndex=i
 const smart=$('style').value==='smart'
 $('clearBackground').checked=$('clearShadows').checked=smart
 $('isolate').checked=smart?suggested!=='auto':i>=2
 const p=stencilProfiles[activeStyle()]
 sliders.forEach(s=>s.value=p[s.id])
 for(const id of ['bridge','curves','preserveDots','shadow'])$(id).checked=p[id]
 $('strength').value=p.strength
 update()
}
$('style').onchange=e=>{
 preset(e.target.selectedIndex)
 if(!gray)return
 // Sparse, pale drawings and solid blackwork can escape narrow-line detection.
 if(paper&&$('style').selectedIndex>=2&&!checked('lineArt')){
  $('lineArt').checked=true;engine()
 }
}
for(const s of [...sliders,$('clearBackground'),$('clearShadows'),$('bridge'),$('curves'),$('shadow'),$('strength'),$('preserveDots'),$('isolate')])s.oninput=update
for(const s of [$('detect'),$('preview')])s.onchange=()=>{
 if(s.checked)activate('compare',2)
 draw()
}
$('flip').onchange=()=>{
 frame.dataset.mirror=checked('flip')?'1':'0'
 show(mode)
}
$('purple').onchange=()=>ink.classList.toggle('purple',checked('purple'))
$('cm').oninput=$('widths').oninput=$('multiPrint').onchange=()=>{
 info()
 if(realism())update()
}
function mount(area,state){
 stopInference()
 traceMask=null;traceDirty=true
 trace.width=trace.height=0
 $('printPages')?.replaceChildren()
 gray=null;prediction=null;tones=null
 region=area
 w=area.width;h=area.height
 for(const c of [ink,photo,base]){c.width=w;c.height=h}
 const ctx=photo.getContext('2d')
 ctx.drawImage(original,area.x,area.y,w,h,0,0,w,h)
 const data=ctx.getImageData(0,0,w,h).data
 sourcePixels=data
 separation=null
 gray=new Uint8Array(w*h)
 for(let i=0;i<gray.length;i++)gray[i]=Math.round(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2])
 paper=hasPaperBackground(gray)
 $('photoCleanup').hidden=paper
 $('smart').disabled=paper
 const previous=stencilProfiles[activeStyle()]
 subjectBounds=paper?null:focusBounds(gray,w,h)
 suggested=paper?'auto':suggestStyle(gray,w,h,subjectBounds,sourcePixels)
 showSuggestion()
 if(!state&&!sample&&!paper)preset($('smart').index)
 else if(!state?.saved&&$('style').value==='smart'){
  if(paper)preset(0)
  else{
   // Re-evaluate a new crop without undoing manual slider or cleanup edits.
   const next=stencilProfiles[suggested]
   if(previous!==next){
    for(const slider of sliders)if(+slider.value===previous[slider.id])slider.value=next[slider.id]
    for(const id of ['bridge','curves','preserveDots','shadow']){
     if(checked(id)===previous[id])$(id).checked=next[id]
    }
    if($('strength').value===previous.strength)$('strength').value=next.strength
    update()
   }
  }
 }
 $('lineArt').checked=state?.lineArt??isLineArt(gray,w,h)
 split.value=state?.split??50
 $('cm').value=state?.cm??Math.max(1,Math.min(12,Math.floor(270*w/h)/10))
 layout();editor.reset(w,h)
 if(state?.edits)editor.restoreEdits(state.edits)
 if(state?.view)editor.restoreView(state.view)
 activate(state?.tool??'compare',state?.mode??1);info();engine()
}
function crop(x,y,width,height){
 const previous=snapshot()
 past.push(previous)
 future.length=0
 mount({x:region.x+x,y:region.y+y,width,height},{mode:previous.mode,split:previous.split,lineArt:previous.lineArt})
 window.projects.changed()
}
function reset(){
 if(!original)return
 for(const id of ['hd','flip','purple','shadow','transparent','preview','detect'])$(id).checked=false
 $('ai').checked=$('bridge').checked=$('curves').checked=true
 $('brush').value=6;$('brush').oninput()
 reference.value=reference.defaultValue
 $('multiPrint').checked=false
 $('widths').value=$('widths').defaultValue
 chooseColor('#000000')
 $('flip').onchange();$('purple').onchange()
 past.length=future.length=0
 preset(0);mount({x:0,y:0,width:original.width,height:original.height})
}
function resetStudio(){
 $('realism').checked=false
 $('fadeBackground').checked=true
 for(const s of toneControls)s.value=s.defaultValue
 tonePanel();reset()
}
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
  if(original&&(!await window.projects.beforeSwitch()||id!==version))return
  original=c;sample=!file
 }catch{
  if(id===version)status(tr('Görsel açılamadı.','Unable to open image.'))
  return
 }finally{if(file)URL.revokeObjectURL(url)}
 reset()
 window.projects?.start()
}
$('upload').onclick=()=>$('file').click()
$('file').onchange=e=>{if(e.target.files.length)load(e.target.files[0]);e.target.value=''}
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length)load(e.dataTransfer.files[0])}
$('example').onclick=()=>load()
function outputCanvas(transparent=false,source=ink){
 if(timer)draw()
 if(!checked('flip')&&!transparent)return source
 const c=document.createElement('canvas')
 c.width=w;c.height=h
 const ctx=c.getContext('2d')
 if(checked('flip')){ctx.translate(w,0);ctx.scale(-1,1)}
 if(transparent){
  const data=base.getContext('2d').getImageData(0,0,w,h)
  for(let i=0;i<data.data.length;i+=4){
   data.data[i+3]=255-data.data[i]
   data.data[i]=data.data[i+1]=data.data[i+2]=0
  }
  const layer=document.createElement('canvas')
  layer.width=w;layer.height=h
  layer.getContext('2d').putImageData(data,0,0)
  ctx.drawImage(layer,0,0)
  editor.apply(ctx,true)
 }else ctx.drawImage(source,0,0)
 return c
}
$('save').onclick=()=>InkExport.png(outputCanvas(checked('transparent')),checked('transparent'))
$('svg').onclick=()=>InkExport.svg(outputCanvas(true))
function printVariants(canvas,widths){
 const cache=new Map([[detailWidth(widths[0]),canvas.toDataURL()]])
 const copy=document.createElement('canvas')
 copy.width=w;copy.height=h
 return width=>{
  const key=detailWidth(width)
  if(!cache.has(key)){
   renderTones(copy,key)
   editor.apply(copy.getContext('2d'))
   cache.set(key,outputCanvas(false,copy).toDataURL())
  }
  return cache.get(key)
 }
}
$('printBtn').onclick=async()=>{
 info()
 const input=$(checked('multiPrint')?'widths':'cm')
 if(!input.validity.valid)$('printSettings').open=true
 if(!input.reportValidity())return
 $('printBtn').disabled=true
 try{
  const canvas=outputCanvas(),widths=printWidths()
  const variants=realism()&&widths.length>1?printVariants(canvas,widths):null
  await InkExport.print(canvas,widths,$('lang').value,variants)
 }
 catch{status(tr('Baskı hazırlanamadı.','Could not prepare print.'))}
 finally{$('printBtn').disabled=busy}
}
window.addEventListener('afterprint',()=>$('printPages')?.replaceChildren())
translate()
load()
