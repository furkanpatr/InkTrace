'use strict'
;(()=>{
 const library=$('library'),auto=$('autoSave'),button=$('projectsBtn')
 const controls=[...document.querySelectorAll('aside input,aside select,#brushBox input,#colors input')]
 const prefs={auto:false,guideDone:false}
 let session,delay,queue=Promise.resolve()
 const ready=projectStore.preferences().then(values=>Object.assign(prefs,values)).catch(()=>{}).then(()=>{
  auto.checked=prefs.auto
  $('guide').hidden=prefs.guideDone
 })
 function ask(title,body,action){
  const dialog=$('question')
  if(dialog.open)return Promise.resolve(false)
  $('askTitle').textContent=title
  $('askBody').textContent=body
  $('confirmAction').textContent=action
  return new Promise(resolve=>{
   dialog.oncancel=()=>resolve(false)
   $('cancelAction').onclick=()=>{dialog.close();resolve(false)}
   $('confirmAction').onclick=()=>{dialog.close();resolve(true)}
   dialog.showModal()
  })
 }
 function message(text){
  $('libraryStatus').textContent=text
  $('projectNotice').textContent=text
 }
 function serialize(state){
  return {...state,edits:state.edits.map(({kind,indices,size,color,points})=>
   indices?{kind,indices:Array.from(indices)}:{kind,size,color,points})}
 }
 function deserialize(state){
  return {...state,edits:state.edits.map(edit=>{
   if(edit.kind==='repair')return {...edit,indices:new Uint32Array(edit.indices)}
   const path=new Path2D(),p=edit.points
   path.moveTo(p[0],p[1])
   for(let i=0;i<p.length;i+=2)path.lineTo(p[i],p[i+1])
   return {...edit,path}
  })}
 }
 function thumbnail(){
  const c=document.createElement('canvas'),scale=160/Math.max(w,h)
  c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale))
  c.getContext('2d').drawImage(photo,0,0,c.width,c.height)
  return c.toDataURL('image/jpeg',.78)
 }
 function start(id=null,image=null){
  clearTimeout(delay)
  session={id,image,dirty:false,modified:!!id,revision:0}
  button.dataset.state=id?'ok':''
  message('')
  if(!id&&!sample)ready.then(()=>{if(prefs.auto&&!session.id)changed(false)})
 }
 function changed(edit=true){
  if(!session)return
  if(!edit&&session.deleted)return
  session.deleted=false
  session.modified||=edit
  session.dirty=true
  session.revision++
  clearTimeout(delay)
  if(prefs.auto&&(session.modified||!sample||session.id)){
   button.dataset.state='pending'
   delay=setTimeout(()=>save(),650)
  }else button.dataset.state=''
 }
 async function save(){
  clearTimeout(delay)
  if(!session)return false
  const target=session,revision=target.revision
  try{
   target.id??=crypto.randomUUID()
   target.image??=original.toDataURL()
   const values=Object.fromEntries(controls.map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]))
   const data={format:1,image:target.image,sample,values,state:serialize(snapshot()),past:past.map(serialize)}
   const meta={id:target.id,updated:Date.now(),thumb:thumbnail(),width:w,height:h,realism:realism()}
   button.dataset.state='pending'
   const pending=queue.then(()=>projectStore.put(meta,data))
   queue=pending.catch(()=>{})
   await pending
   if(session===target&&revision===target.revision){
    target.dirty=false
    button.dataset.state='ok'
    message('')
   }
   return true
  }catch{
   if(session===target){
    button.dataset.state='error'
    message(tr('Proje kaydedilemedi. Boş alanı kontrol et veya PNG indir.','Could not save. Check free space or export a PNG.'))
   }
   return false
  }
 }
 async function beforeSwitch(){
  await ready
  if(!session)return true
  if(session.dirty&&prefs.auto&&(session.modified||!sample||session.id))await save()
  if(!session.dirty||!session.modified||(sample&&!editor.canUndo()&&!past.length&&!session.id))return true
  return ask(tr('Kaydetmeden geçilsin mi?','Continue without saving?'),
   tr('Son değişiklikler kaybolacak. Kaydetmek için vazgeçip Projeler’i aç.','Recent changes will be lost. Cancel and open Projects to save.'),
   tr('Devam et','Continue'))
 }
 async function openProject(id){
  if(!await beforeSwitch())return
  const data=await projectStore.get(id)
  if(data?.format!==1)throw Error('format')
  const img=new Image()
  img.src=data.image
  await img.decode()
  const canvas=document.createElement('canvas')
  canvas.width=img.width;canvas.height=img.height
  canvas.getContext('2d').drawImage(img,0,0)
  const state=deserialize(data.state),history=data.past.map(deserialize)
  version++
  library.close()
  original=canvas;sample=data.sample
  past.length=future.length=0
  past.push(...history)
  for(const el of controls){
   if(!Object.hasOwn(data.values,el.id))continue
   if(el.type==='checkbox')el.checked=data.values[el.id]
   else el.value=data.values[el.id]
  }
  beforeCrop=null
  chooseColor($('penColor').value)
  $('brush').oninput()
  frame.dataset.mirror=checked('flip')?'1':'0'
  $('purple').onchange()
  tonePanel();update()
  mount(state.region,{...state,saved:true})
  start(id,data.image)
  stage.scrollIntoView({block:'nearest'})
 }
 async function refresh(){
  const list=$('projectList')
  list.replaceChildren()
  try{
   await queue
   const rows=await projectStore.list()
   $('libraryStatus').textContent=rows.length?tr('Son çalışmalar','Recent projects'):tr('Henüz kayıtlı proje yok.','No saved projects yet.')
   for(const row of rows){
    const item=document.createElement('div'),open=document.createElement('button'),remove=document.createElement('button')
    const img=new Image()
    img.src=row.thumb;img.alt=''
    const date=new Date(row.updated).toLocaleString(tr('tr-TR','en-US'),{dateStyle:'short',timeStyle:'short'})
    const caption=document.createElement('span')
    caption.append(row.realism?'Realism':'Stencil',' · '+row.width+' × '+row.height,document.createElement('br'),date)
    open.append(img,caption)
    open.onclick=async()=>{
     try{await openProject(row.id)}
     catch{$('libraryStatus').textContent=tr('Proje açılamadı.','Cannot open project.')}
    }
    remove.textContent=tr('Sil','Delete')
    remove.className='red'
    remove.onclick=async()=>{
     if(!await ask(tr('Proje silinsin mi?','Delete project?'),date+' · '+tr('Bu işlem geri alınamaz.','This cannot be undone.'),remove.textContent))return
     try{
      await queue
      await projectStore.remove(row.id)
      if(session?.id===row.id){
       clearTimeout(delay)
       session.id=session.image=null
       session.deleted=true
       session.dirty=false
       button.dataset.state=''
      }
      await refresh()
     }catch{$('libraryStatus').textContent=tr('Silinemedi.','Delete failed.')}
    }
    item.append(open,remove);list.append(item)
   }
  }catch{message(tr('Cihazdaki projelere erişilemiyor.','Local projects are unavailable.'))}
 }
 button.onclick=async()=>{
  await ready
  library.showModal()
  if(session?.dirty&&prefs.auto&&(session.modified||!sample||session.id)&&!await save())return
  await refresh()
 }
 $('closeLibrary').onclick=()=>library.close()
 $('saveProject').onclick=async()=>{
  if(await save()){
   await refresh()
   $('libraryStatus').textContent=tr('Cihaza kaydedildi.','Saved on this device.')
  }
 }
 auto.onchange=async()=>{
  auto.disabled=true
  try{
   clearTimeout(delay)
   await projectStore.setPreferences({...prefs,auto:auto.checked})
   prefs.auto=auto.checked
   if(prefs.auto&&session&&(!sample||session.modified))await $('saveProject').onclick()
   else $('libraryStatus').textContent=prefs.auto?tr('Otomatik kayıt açık.','Autosave on.'):tr('Otomatik kayıt kapalı. Önceki kayıtlar korunur.','Autosave off. Existing saves remain.')
  }catch{
   auto.checked=prefs.auto
   message(tr('Tercih kaydedilemedi.','Could not save preference.'))
  }finally{auto.disabled=false}
 }
 $('gotIt').onclick=()=>{
  $('guide').hidden=true
  prefs.guideDone=true
  projectStore.setPreferences(prefs).catch(()=>{})
 }
 $('showGuide').onclick=()=>{
  library.close()
  $('guide').hidden=false
  $('guide').scrollIntoView({block:'nearest'})
 }
 $('reset').onclick=async()=>{
  if(!session)return
  if(session.modified&&!await ask(tr('Çalışma sıfırlansın mı?','Reset this project?'),
   tr('Çizimler, kırpma ve ayarlar kaldırılacak.','This clears strokes, cropping and settings.'),tr('Sıfırla','Reset')))return
  resetStudio()
  changed()
  session.modified=false
 }
 document.addEventListener('input',e=>{
  if(controls.includes(e.target))changed()
  else if(e.target===split&&session?.modified)changed(false)
 })
 document.addEventListener('click',e=>{
  if(e.target.closest('#colors button'))changed()
  else if(session?.modified&&e.target.closest('.view button,.tools button,.tabs button'))changed(false)
 })
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&session?.dirty&&prefs.auto&&(session.modified||!sample||session.id))save()
 })
 window.projects={start,changed,beforeSwitch}
 if(original)start()
})()
