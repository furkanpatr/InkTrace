'use strict'
// Blob worker runs from file:// without a server or external requests.
function runModel(){
 let session
 const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 onmessage=async({data})=>{
  try{
   const {pixels,w,h,model,wasm,glue}=data
   ort.env.wasm.numThreads=1
   ort.env.wasm.wasmBinary=decode(wasm)
   // Emscripten still resolves a filename with wasmBinary supplied.
   // A blob URL cannot serve as the base of a relative URL.
   const embedded=glue.replace('new URL("ort-wasm-simd-threaded.wasm",import.meta.url)','new URL(import.meta.url)')
   const url=URL.createObjectURL(new Blob([embedded],{type:'text/javascript'}))
   ort.env.wasm.wasmPaths={mjs:url}
   try{session=await ort.InferenceSession.create(decode(model),{executionProviders:['wasm']})}
   finally{URL.revokeObjectURL(url)}
   const n=w*h,input=new Float32Array(n*3)
   for(let i=0;i<n;i++){
    input[i]=pixels[i*4+2]-104.007
    input[i+n]=pixels[i*4+1]-116.669
    input[i+2*n]=pixels[i*4]-122.679
   }
   const result=await session.run({image:new ort.Tensor('float32',input,[1,3,h,w])})
   const edges=result.edges.data.slice()
   if(edges.length!==n||!edges.every(Number.isFinite))throw Error('Model çıktısı geçersiz')
   postMessage({edges},[edges.buffer])
  }catch(error){postMessage({error:String(error)})}
 }
}

let worker
function stopInference(){
 worker?.terminate()
 worker=null
}
function inferEdges(source,done,fail,hd=false){
 stopInference()
 const width=source.width,height=source.height
 const scale=Math.min(1,(hd?1536:768)/Math.max(width,height))
 const fit=n=>Math.max(32,8*Math.round(n*scale/8))
 const w=fit(width),h=fit(height)
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d')
 if(source.mirrored){ctx.translate(w,0);ctx.scale(-1,1)}
 ctx.drawImage(source,0,0,w,h)
 const pixels=ctx.getImageData(0,0,w,h).data
 const url=URL.createObjectURL(new Blob([runtimeSource,'\n(',runModel.toString(),')()'],{type:'text/javascript'}))
 try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
 const current=worker
 current.onerror=e=>{if(worker===current){stopInference();fail(e.message)}}
 current.onmessage=({data})=>{
  if(worker!==current)return
  stopInference()
  if(data.error)return fail(data.error)
  const edges=data.edges
  if(width===w&&height===h)return done(edges)
  const map=new Float32Array(width*height)
  // Resample probabilities to the original canvas without quantizing weak lines.
  for(let y=0;y<height;y++){
   const v=Math.max(0,Math.min(h-1,(y+.5)*h/height-.5))
   const top=Math.floor(v)*w,bottom=Math.min(top+w,(h-1)*w),dy=v%1
   for(let x=0;x<width;x++){
    const u=Math.max(0,Math.min(w-1,(x+.5)*w/width-.5))
    const l=Math.floor(u),r=Math.min(w-1,l+1),dx=u%1
    map[y*width+x]=(edges[top+l]*(1-dx)+edges[top+r]*dx)*(1-dy)
      +(edges[bottom+l]*(1-dx)+edges[bottom+r]*dx)*dy
   }
  }
  done(map)
 }
 worker.postMessage({pixels,w,h,model:localModel,wasm:localWasm,glue:localModule},[pixels.buffer])
}
