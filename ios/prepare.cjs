'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const web = path.join(__dirname, 'Web')
fs.mkdirSync(path.join(web,'vendor'), {recursive:true})
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
const scripts = [...html.matchAll(/<script src="([^"?]+)(?:[^"]*)"/g)].map(m=>m[1])
const assets = ['demo.js','vendor/offline.js','edges.js','photo-ink.js','contours.js',
 'editor.js','export.js','realism.js','studio.js']
require('node:assert/strict').deepEqual(scripts,assets)
for (const file of [...assets,'LICENSE','vendor/TEED-LICENSE.txt','vendor/ORT-LICENSE.txt','vendor/ThirdPartyNotices.txt']) {
 fs.copyFileSync(path.join(root,file),path.join(web,file))
}
fs.copyFileSync(path.join(__dirname,'bridge.js'),path.join(web,'bridge.js'))
fs.writeFileSync(path.join(web,'index.html'),html.replace('</body>','<script src="bridge.js"></script></body>'))
console.log('Offline iOS resources ready')
