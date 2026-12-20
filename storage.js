'use strict'
;(() => {
 const native=window.webkit?.messageHandlers?.projects
 let opening
 function open(){
  if(!opening){
   opening=new Promise((resolve,reject)=>{
    const request=indexedDB.open('InkTraceProjects',1)
    request.onupgradeneeded=()=>{
     request.result.createObjectStore('meta')
     request.result.createObjectStore('data')
    }
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
     const db=request.result
     db.onversionchange=()=>{db.close();opening=null}
     resolve(db)
    }
   }).catch(error=>{opening=null;throw error})
  }
  return opening
 }
 // Separate stores keep full-size photos out of gallery reads. Save both
 // in one transaction so a quota failure leaves the previous version intact.
 async function transact(names,mode,run){
  const db=await open()
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(names,mode)
   tx.onabort=()=>reject(tx.error||new Error('Storage aborted'))
   try{
    const result=run(...names.map(name=>tx.objectStore(name)))
    tx.oncomplete=()=>resolve(result?.result)
   }catch(error){
    tx.abort()
    reject(error)
   }
  })
 }
 window.projectStore={
  async preferences(){
   const raw=native?await native.postMessage({op:'preferences'}):localStorage.getItem('InkTraceSettings')
   const values=JSON.parse(raw)
   return {auto:values?.auto===true,guideDone:values?.guideDone===true}
  },
  async setPreferences({auto,guideDone}){
   const data=JSON.stringify({auto:!!auto,guideDone:!!guideDone})
   if(native)await native.postMessage({op:'setPreferences',data})
   else localStorage.setItem('InkTraceSettings',data)
  },
  async list(){
   const rows=native?(await native.postMessage({op:'list'})).map(row=>JSON.parse(row))
    :await transact(['meta'],'readonly',meta=>meta.getAll())
   return rows.sort((a,b)=>b.updated-a.updated)
  },
  async get(id){
   if(native)return JSON.parse(await native.postMessage({op:'get',id}))
   return (await transact(['data'],'readonly',data=>data.get(id.toLowerCase())))??null
  },
  async put(meta,data){
   const id=meta.id.toLowerCase()
   if(native){
    await native.postMessage({op:'put',id,meta:JSON.stringify(meta),data:JSON.stringify(data)})
    return
   }
   await transact(['meta','data'],'readwrite',(m,d)=>{m.put(meta,id);d.put(data,id)})
  },
  async remove(id){
   if(native){await native.postMessage({op:'remove',id});return}
   const key=id.toLowerCase()
   await transact(['meta','data'],'readwrite',(m,d)=>{m.delete(key);d.delete(key)})
  }
 }
})()
