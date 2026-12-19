'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
global.window = {}
require('./contours.js')
const {renderStencil} = window

const width = 64, height = 40
const index = (x, y) => y * width + x

test('fine strokes on a dark photo do not turn skin or soft shadows black', () => {
  const gray=Uint8Array.from({length:width*height},(_,i)=>65+i%width)
  assert.equal(window.hasPaperBackground(gray),false)
  for(let x=9;x<54;x++)gray[index(x,20)]=8
  gray[index(30,10)]=0
  for(const prediction of [null,new Float32Array(gray.length)]){
    const result=renderStencil(gray,width,height,prediction,{
      ...window.stencilProfiles.auto,lineArt:false,keepHairlines:true
    })
    assert.equal(result[index(30,20)],1)
    assert.equal(result[index(30,10)],0)
    assert.ok(result.filter(Boolean).length<gray.length*.12)
  }
})

// Supply the same source drawing to the classic pipeline and to a simulated
// TEED probability map. This tests postprocessing without loading model weights.
function render(engine, segments, bridge = true) {
  const gray = new Uint8Array(width * height).fill(255)
  const prediction = engine === 'classic' ? null : new Float32Array(gray.length).fill(.44)
  for (const [x0, x1, y] of segments) {
    for (let x = x0; x <= x1; x++) {
      gray[index(x,y)] = 0
      if (prediction) prediction[index(x,y)] = .98
    }
  }
  return renderStencil(gray, width, height, prediction, {
    detail: 60, weight: 1, smooth: 2, black: false, shadow: false, bridge,
    lineArt: prediction ? false : undefined
  })
}

// A diagonal connection counts, but a pair of missing endpoints must never
// pass a negative test simply because the source strokes were both lost.
function connected(mask, start, finish) {
  assert.equal(mask[start], 1, 'missing first stroke')
  assert.equal(mask[finish], 1, 'missing second stroke')
  const visited = new Set([start])
  for (const i of visited) {
    if (i === finish) return true
    const x = i % width, y = Math.floor(i / width)
    for (let v = Math.max(0,y-1); v <= Math.min(height-1,y+1); v++) {
      for (let u = Math.max(0,x-1); u <= Math.min(width-1,x+1); u++) {
        const j = index(u,v)
        if (mask[j]) visited.add(j)
      }
    }
  }
  return false
}

for (const engine of ['classic', 'TEED mock']) {
  test(engine + ' preserves separate one-pixel parallel strokes', () => {
    const mask = render(engine, [[8,55,16],[8,55,19]])
    for (let x = 10; x <= 53; x++) {
      const column = [15,16,17,18,19,20].map(y => mask[index(x,y)])
      assert.deepEqual(column, [0,1,0,0,1,0], 'column ' + x)
    }
    assert.equal(connected(mask, index(20,16), index(20,19)), false)
  })

  test(engine + ' keeps a four-pixel vein', () => {
    const mask = render(engine, [[20,23,16]])
    for (let x = 20; x <= 23; x++) assert.equal(mask[index(x,16)], 1, 'vein pixel ' + x)
  })

  test(engine + ' rejects an isolated speck', () => {
    const mask = render(engine, [[20,20,16]])
    assert.equal(mask.some(Boolean), false)
  })

  for (const [gap, shift, bridge, expected] of [
    [2,0,true,true], [2,0,false,false],
    [2,1,true,true], [2,1,false,false],
    [8,0,true,false]
  ]) {
    test(engine + ' gap=' + gap + ' offset=' + shift + ' bridge=' + bridge, () => {
      const mask = render(engine, [[7,25,18],[26+gap,55,18+shift]], bridge)
      assert.equal(connected(mask, index(14,18), index(46,18+shift)), expected)
    })
  }
}

test('line art retains two-pixel strokes and optional single dots',()=>{
  const gray=new Uint8Array(width*height).fill(255)
  for(const i of [0,1,120])gray[i]=0
  const opt={detail:60,weight:1,smooth:2,bridge:true}
  assert.equal(window.isLineArt(gray,width,height),true)
  const result=renderStencil(gray,width,height,null,opt)
  assert.equal(result[0]+result[1],2)
  assert.equal(result[120],0)
  assert.equal(renderStencil(gray,width,height,null,{...opt,smooth:0})[120],1)
})

test('photo and filled shape stay in contour mode',()=>{
  const gray=new Uint8Array(width*height).fill(155)
  assert.equal(window.isLineArt(gray,width,height),false)
  gray.fill(255)
  for(let y=10;y<25;y++)gray.fill(0,index(14,y),index(33,y))
  assert.equal(window.isLineArt(gray,width,height),false)
})

test('linking does not cross a third stroke',()=>{
  const parts=[[8,22,14],[26,45,14]]
  for(let y=7;y<=21;y++)parts.push([24,24,y])
  const m=render('classic',parts)
  assert.equal(m[index(23,14)]+m[index(25,14)],0)
})

test('curve repair closes an interrupted outline without moving fine ink',()=>{
  const gray=new Uint8Array(width*height).fill(255)
  for(let y=10;y<=25;y++)for(let x=18;x<=32;x++){
    if(y===25||x===18||x===32||(y===10&&(x<=21||x>=29)))gray[index(x,y)]=0
  }
  const opt={detail:60,weight:1,smooth:2,lineArt:true,bridge:true}
  const base=renderStencil(gray,width,height,null,{...opt,curves:false})
  const fixed=renderStencil(gray,width,height,null,{...opt,curves:true})
  assert(fixed.every((v,i)=>v>=base[i]))
  assert(fixed.reduce((s,v)=>s+v,0)>base.reduce((s,v)=>s+v,0))
  assert(fixed.some((v,i)=>v&&i%width===25&&Math.floor(i/width)<10))
  assert.deepEqual(renderStencil(gray,width,height,null,{...opt,bridge:false}),base)
})

test('curve completion leaves two separated straight lines open',()=>{
  const m=render('classic',[[5,21,14],[30,49,14]])
  assert.equal(connected(m,index(12,14),index(38,14)),false)
})

test('repair strength sets distinct limits and leaves the input unchanged',()=>{
  for(const [strength,limit] of [['light',1],['balanced',3],['strong',5]]){
    for(let gap=1;gap<=6;gap++){
      const src=new Uint8Array(width*height)
      src.fill(1,index(8,18),index(20,18))
      src.fill(1,index(20+gap,18),index(52,18))
      const original=src.slice()
      const result=window.repairMask(src,width,height,strength,false)
      assert.equal(window.findGaps(src,width,height).length,1)
      assert.equal(window.findGaps(result,width,height).length,gap<=limit?0:1)
      assert.deepEqual(original,src)
    }
  }
})

test('isolated dots and parallel strokes are not flagged as facing gaps',()=>{
  const src=new Uint8Array(width*height)
  src.fill(1,index(8,12),index(46,12))
  src.fill(1,index(8,15),index(46,15))
  for(let x=8;x<50;x+=3)src[index(x,25)]=1
  assert.deepEqual(window.findGaps(src,width,height),[])
})
