'use strict'

// Deterministic, 8-bit synthetic regions of interest, not photographs.
// Each style has its own input. All probes refer to fixed source coordinates.
// Optional local comparison: git show 3c7e935:contours.js > tmp/styles-baseline.cjs
const fs = require('node:fs')
const path = require('node:path')
const width = 80, height = 64
const pos = (x,y) => y*width+x
const row = (x,y,n) => Array.from({length:n},(_,i)=>pos(x+i,y))
const col = (x,y,n) => Array.from({length:n},(_,i)=>pos(x,y+i))
const diag = (x,y,n,dy=1) => Array.from({length:n},(_,i)=>pos(x+i,y+dy*i))
const box = (x,y,w,h) => Array.from({length:h},(_,i)=>row(x,y+i,w)).flat()
const dots = (x,y,n,step) => Array.from({length:n},(_,i)=>pos(x+i*step,y))
const cases = []

function fixture(id, build) {
  const gray = new Uint8Array(width*height).fill(255)
  const checks = []
  function put(indices,tone=0) {
    for(const k of indices)gray[k]=tone
    return indices
  }
  function check(label, ink, blank=[]) {
    if(!ink.length)throw Error('Every probe needs a positive control')
    checks.push({label,ink,blank})
  }
  build(put,check)
  cases.push({id,gray,checks})
}

fixture('fine',(put,check)=>{
  const weak=put(diag(10,8,24),180)
  const parallel=put(diag(10,11,24))
  check('faint single-pixel diagonal',weak)
  check('separate parallel strokes',parallel,diag(10,10,24))
  check('short hairline',put(row(50,39,4)),row(50,40,4))
})

fixture('portrait',(put,check)=>{
  const lid=put(row(14,22,36))
  const lashes=[18,25,32,39].flatMap(x=>put(diag(x,16,6),180))
  check('eyelash tips',lashes)
  check('eyelid and lash spacing',lid,[pos(25,19),pos(32,19)])
  const lips=put([...row(20,45,12),...row(41,45,12)])
  check('open lip contour',lips,row(32,45,9))
})

fixture('mandala',(put,check)=>{
  const ring=(r)=>Array.from({length:360},(_,a)=>{
    const t=a*Math.PI/180
    return pos(40+Math.round(r*Math.cos(t)),32+Math.round(r*Math.sin(t)))
  })
  const inside=put(ring(12)),outside=put(ring(20))
  check('inner circle',inside)
  check('outer circle with negative space',outside,ring(16))
  check('cardinal dots',put([pos(40,5),pos(40,59),pos(13,32),pos(67,32)]))
})

fixture('geometry',(put,check)=>{
  put([...row(12,12,20),...row(35,12,24)])
  check('three missing pixels on a straight rail',row(12,12,47))
  check('right angle',put([...col(58,12,36),...row(42,47,17)]),box(53,43,4,3))
  check('deliberate opening',put([...row(12,47,10),...row(31,47,5)]),row(22,47,9))
})

fixture('script',(put,check)=>{
  const stem=put(col(19,24,18))
  check('letter dot',put([pos(19,17)]),col(19,18,6))
  check('thin downstroke',stem,col(20,24,18))
  const counter=put([...row(40,24,12),...row(40,40,12),...col(40,24,17),...col(51,24,17)])
  check('letter counter',counter,box(41,25,10,15))
})

fixture('botanical',(put,check)=>{
  put([...col(36,7,18),...col(36,27,27)])
  check('broken stem',col(36,7,47))
  const veins=[18,32,45].flatMap(y=>put(diag(26,y-10,10),180))
  check('fine veins',veins)
  check('leaf tip',put([...diag(51,14,9),...diag(51,30,9,-1)]),[pos(54,22)])
})

fixture('animal',(put,check)=>{
  const whiskers=[10,18,26].flatMap(y=>put(row(30,y,39),180))
  check('faint whiskers',whiskers)
  check('fur tufts',put([...diag(10,39,7),...diag(17,44,6,-1)]))
  const pupil=put(box(42,40,12,12))
  const glint=put(box(45,42,3,3),255)
  check('eye highlight',pupil.filter(i=>!glint.includes(i)),glint)
})

fixture('blackwork',(put,check)=>{
  const fill=put(box(15,10,48,42))
  const hole=put(box(35,28,2,8),255)
  check('solid block',fill.filter(k=>!hole.includes(k)))
  check('thin negative-space slot',col(34,28,8),hole)
  check('negative border',col(62,10,42),col(63,10,42))
})

fixture('tribal',(put,check)=>{
  const point=put([...diag(17,10,19),...diag(17,46,19,-1)])
  check('sharp tip',point,[pos(36,28)])
  check('inner wedge',put([...diag(17,16,13),...diag(17,40,13,-1)]),row(30,28,5))
  const bands=put([...box(51,12,4,36),...box(57,12,4,36)])
  check('channel between bands',bands,box(55,12,2,36))
})

fixture('dotwork',(put,check)=>{
  check('dense stipple',put(dots(12,11,24,2)),dots(13,11,23,2))
  check('sparse stipple',put(dots(12,28,8,7)),dots(14,28,7,7))
  check('two-pixel dots',put([...dots(12,46,10,5),...dots(12,47,10,5)]),dots(13,47,10,5))
})

function load(name) {
  global.window={}
  require(name)
  return global.window
}
const baselinePath=path.join(__dirname,'tmp','styles-baseline.cjs')
const defaults={detail:60,weight:1,smooth:2,black:false,bridge:true,curves:true,shadow:false}
function measure(api,baseline=false,rotate=false) {
  return cases.map(({id,gray,checks})=>{
    const options=baseline?defaults:api.stencilProfiles[id]
    if(!options)throw Error('Missing profile '+id)
    const input=gray.slice()
    const map=i=>rotate?(i%width)*height+height-1-Math.floor(i/width):i
    if(rotate)for(let i=0;i<gray.length;i++)input[map(i)]=gray[i]
    const mask=api.renderStencil(input,rotate?height:width,rotate?width:height,null,{...options,lineArt:true})
    const results=checks.map(({label,ink,blank})=>{
      const missed=ink.filter(k=>mask[map(k)]!==1).length
      const filled=blank.filter(k=>mask[map(k)]!==0).length
      return {label,missed,filled,ok:missed===0&&filled===0}
    })
    return {id,results,passed:results.filter(r=>r.ok).length}
  })
}

if(require.main===module){
  const baseline=fs.existsSync(baselinePath)?measure(load(baselinePath),true):null
  const api=load('./contours.js')
  const current=api.stencilProfiles?measure(api):null
  if(!current&&!baseline)throw Error('No profiles available')
  console.log('Synthetic line art | 3c7e935 -> active profiles')
  for(const [i,{id,checks}] of cases.entries()){
    const summary=entry=>entry?entry.passed+'/'+checks.length:'-'
    console.log(id,summary(baseline?.[i]),'->',summary(current?.[i]))
    for(const r of (current||baseline)[i].results)if(!r.ok)console.log(' ',r.label,r.missed,'missing,',r.filled,'filled')
  }
  const count=cases.reduce((sum,item)=>sum+item.checks.length,0)
  const score=list=>list?list.reduce((sum,item)=>sum+item.passed,0)+'/'+count:'-'
  console.log('Total',score(baseline),'->',score(current))
}
module.exports={load,measure}
