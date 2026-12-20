'use strict'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const web = path.join(__dirname, 'Web')
fs.mkdirSync(path.join(web,'vendor'), {recursive:true})
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
const scripts = [...html.matchAll(/<script src="([^"?]+)(?:[^"]*)"/g)].map(m=>m[1])
const assets = ['demo.js','vendor/offline.js','edges.js','photo-ink.js','contours.js',
 'editor.js','export.js','realism.js','storage.js','preview.js','studio.js','projects.js']
assert.deepEqual(scripts,assets)
for (const file of [...assets,'LICENSE','vendor/TEED-LICENSE.txt','vendor/ORT-LICENSE.txt','vendor/ThirdPartyNotices.txt']) {
 fs.copyFileSync(path.join(root,file),path.join(web,file))
}
fs.copyFileSync(path.join(__dirname,'bridge.js'),path.join(web,'bridge.js'))
// WKWebView can reject dynamic imports from a blob worker loaded from file://.
// Bundle the pinned ORT factory into the worker instead. The iOS build
// only uses one thread and supplies the WASM bytes directly.
const edgesPath = path.join(web,'edges.js')
const edges = fs.readFileSync(edgesPath,'utf8')
const embed = `
function bundledWorker(){
 const glue=localModule.split('export default ortWasmThreaded;')[0]
   .replaceAll('import.meta.url','self.location.href')
   .replace('new URL("ort-wasm-simd-threaded.wasm",self.location.href)','new URL(self.location.href)')
 const runtime=runtimeSource.replace('(await import(/*webpackIgnore:true*/e)).default','ortWasmThreaded')
 return glue+'\\n'+runtime
}
`
assert.ok(edges.includes('[runtimeSource,'))
const bundle = fs.readFileSync(path.join(web,'vendor/offline.js'),'utf8')
for(const marker of ['export default ortWasmThreaded;', '(await import(/*webpackIgnore:true*/e)).default']){
 assert.ok(bundle.includes(marker), 'Review pinned iOS runtime packaging')
}
fs.writeFileSync(edgesPath,edges.replace('[runtimeSource,','[bundledWorker(),')
 .replace('fail(e.message)','fail(window.edgeFailure=e.message)')
 .replace('fail(data.error)','fail(window.edgeFailure=data.error)')+embed)
fs.writeFileSync(path.join(web,'index.html'),html.replace('</body>','<script src="bridge.js"></script></body>'))
console.log('Offline iOS resources ready')
