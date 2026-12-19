'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
global.window = {}
require('./photo-ink.js')
require('./contours.js')

const w = 160, h = 120
const details = {blackwork: 50, tribal: 62, dotwork: 77, script: 74, fine: 79,
  portrait: 75, animal: 82, botanical: 78}
const tones = {light: [240, 196, 164], medium: [194, 138, 104], deep: [139, 91, 66]}
const navy = [10, 17, 31], charcoal = [23, 23, 23]

test('tiny black fills remain separate from warm skin and from each other', () => {
  const side=40,gray=new Uint8Array(side*side),rgba=new Uint8Array(gray.length*4)
  for(let i=0;i<gray.length;i++){
    const x=i%side,y=Math.floor(i/side)
    const ink=y>12&&y<22&&((x>8&&x<17)||(x>20&&x<28))
    rgba.set(ink?[33,32,36,255]:[150,96,78,255],4*i)
    gray[i]=ink?33:110
  }
  const mask=window.photoInk(gray,rgba,side,side,'blackwork',50)
  assert.equal(mask[16*side+12],1)
  assert.equal(mask[16*side+18],0)
  assert.equal(mask[16*side+24],1)
  assert.equal(mask[10],0)
})

test('lettering keeps accents and removes distant border lines only when enabled', () => {
  const gray=new Uint8Array(w*h).fill(180),mask=new Uint8Array(w*h)
  for(let x=30;x<130;x+=8)for(let y=51;y<69;y++)mask[y*w+x]=1
  mask[46*w+30]=1
  mask.fill(1,3*w+60,3*w+88)
  const out=window.cleanPhoto(mask,gray,w,h,'script',true,false)
  assert.equal(out[46*w+30],1)
  assert.equal(out[60*w+38],1)
  assert.equal(out[3*w+70],0)
  assert.equal(window.cleanPhoto(mask,gray,w,h,'script',false,false)[3*w+70],1)
})

test('low luminance contrast does not erase a model edge across blue pigment', () => {
  const f=fixture([36,54,120],false),pred=new Float32Array(w*h)
  const photoMask=new Uint8Array(w*h)
  photoMask.fill(1,5*w+8,5*w+19)
  pred.fill(.95,50*w+40,50*w+110)
  const opts={...window.stencilProfiles.animal,style:'animal',photoMask,
    lineArt:false,protectFaint:true,rgba:f.rgba}
  const mask=window.renderStencil(f.gray,w,h,pred,opts)
  assert.equal(window.cleanPhoto(mask,f.gray,w,h,'animal',true,true,f.rgba)[50*w+70],1)
})

test('out-of-focus striped margins are removed without deleting parallel tattoo strokes', () => {
  const W=288,H=192
  for(const flip of [false,true]){
    const gray=new Uint8Array(W*H),mask=new Uint8Array(W*H)
    const at=(x,y)=>y*W+(flip?W-1-x:x)
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const i=at(x,y),stripe=y%32<3
      gray[i]=x<192?145+((x+y)%2)*14:stripe?70:235
      if(stripe&&(x>200||x>68&&x<165))mask[i]=1
    }
    const bounds=window.focusBounds(gray,W,H)
    assert.ok(bounds)
    const result=window.cleanPhoto(mask,gray,W,H,'animal',true,false,null,bounds)
    assert.equal(result[at(242,96)],0)
    assert.equal(result[at(105,96)],1)
    assert.equal(window.cleanPhoto(mask,gray,W,H,'animal',false,false,null,bounds)[at(242,96)],1)
  }
})

test('repeating lines alone do not define a background', () => {
  const gray=Uint8Array.from({length:w*h},(_,i)=>Math.floor(i/w)%10<3?25:215)
  assert.equal(window.focusBounds(gray,w,h),null)
  assert.equal(window.focusBounds(new Uint8Array(16),4,4),null)
})

test('trim a one-sided limb outline up to its junction, preserving parallel ink', () => {
  for(const flip of [false,true]){
    const mask=new Uint8Array(w*h),gray=new Uint8Array(w*h).fill(160)
    const at=(x,y)=>y*w+(flip?w-x-1:x)
    for(let y=5;y<103;y++){
      for(let x=0;x<9;x++)gray[at(x,y)]=80
      for(const x of [9,50]){mask[at(x,y)]=1;gray[at(x,y)]=15}
    }
    for(let x=9;x<=50;x++)mask[at(x,80)]=1
    const out=window.cleanPhoto(mask,gray,w,h,'geometry',true,false)
    assert.equal(out[at(9,25)],0)
    assert.equal(out[at(9,80)],1)
    assert.equal(out[at(50,25)],1)
    assert.equal(mask[at(9,25)],1)
    for(let y=5;y<103;y++)for(let x=0;x<9;x++)gray[at(x,y)]=160
    assert.equal(window.cleanPhoto(mask,gray,w,h,'geometry',true,false)[at(9,25)],1)
  }
})

test('portrait keeps continuous internal model edges away from dark pigment', () => {
  const gray=new Uint8Array(w*h).fill(140),pred=new Float32Array(w*h)
  const photoMask=new Uint8Array(w*h)
  photoMask.fill(1,10*w+10,10*w+22)
  pred.fill(.96,55*w+45,55*w+110)
  const opts={...window.stencilProfiles.portrait,style:'portrait',photoMask,lineArt:false}
  assert.equal(window.renderStencil(gray,w,h,pred,opts)[55*w+60],0)
  const out=window.renderStencil(gray,w,h,pred,{...opts,protectFaint:true})
  assert.equal(window.cleanPhoto(out,gray,w,h,'portrait',true,true)[55*w+60],1)
})

test('mandala filters coarse edge texture without removing central strokes', () => {
  const gray=new Uint8Array(w*h).fill(130),mask=new Uint8Array(w*h)
  for(let y=0;y<30;y++)for(let x=0;x<w;x++){
    gray[y*w+x]=x%2?20:220
    if(x%2)mask[y*w+x]=1
  }
  mask.fill(1,65*w+30,65*w+130)
  const out=window.cleanPhoto(mask,gray,w,h,'mandala',true,false)
  assert.equal(out[5*w+51],0)
  assert.equal(out[65*w+80],1)
})

test('suggestions use stroke structure and fall back on flat backgrounds', () => {
  const gray=new Uint8Array(w*h).fill(176)
  assert.equal(window.suggestStyle(gray,w,h),'auto')
  for(let y=20;y<100;y++)gray[y*w+60]=20
  for(let y=20;y<100;y++)gray[y*w+95]=20
  assert.equal(window.suggestStyle(gray,w,h),'fine')
  assert.equal(window.suggestStyle(new Uint8Array(1),1,1),'auto')
})

test('photo cleanup separates side clutter and soft shadows without erasing ink', () => {
  const gray=new Uint8Array(w*h).fill(180)
  const mask=new Uint8Array(w*h)
  for(let y=20;y<95;y++){
    for(let x=70;x<76;x++)mask[y*w+x]=1
    mask[y*w+4]=1
    gray.fill(20,y*w+70,y*w+76)
    gray[y*w+4]=25
  }
  for(let x=30;x<56;x++)mask[45*w+x]=1
  const clean=(bg,shade)=>window.cleanPhoto(mask,gray,w,h,'fine',bg,shade)
  const edge=50*w+4,shadow=45*w+40
  assert.equal(clean(true,false)[edge],0)
  assert.equal(clean(true,false)[shadow],1)
  assert.equal(clean(false,true)[edge],1)
  assert.equal(clean(false,true)[shadow],0)
  assert.equal(clean(true,true)[50*w+72],1)
  mask[8*w+10]=mask[8*w+11]=1
  assert.equal(clean(true,false)[8*w+10],1,'small decorative marks near the edge')
  assert.equal(clean(false,false)[edge],1)
  assert.equal(mask[shadow],1)
})

// Sample the same pigments at different illumination levels. The left edge
// contains dark skin pixels below the original fixed grayscale threshold.
function fixture(skin, shaded = true) {
  const gray = new Uint8Array(w*h)
  const rgba = new Uint8ClampedArray(w*h*4)
  function rect(x, y, width, height, pigment) {
    for (let v = y; v < y+height; v++) {
      for (let u = x; u < x+width; u++) {
        const factor = shaded ? .55 + .45*u/(w-1) : 1
        const i = v*w+u
        for (let c = 0; c < 3; c++) rgba[4*i+c] = pigment[c]*factor
        rgba[4*i+3] = 255
        gray[i] = Math.round(.299*rgba[4*i]+.587*rgba[4*i+1]+.114*rgba[4*i+2])
      }
    }
  }
  rect(0, 0, w, h, skin)
  function render(style) {
    const result = window.photoInk(gray, rgba, w, h, style, details[style])
    assert.ok(result instanceof Uint8Array)
    assert.equal(result.length, w*h)
    assert.ok(result.every(p => p === 0 || p === 1), 'expected binary mask')
    return result
  }
  return {rect, render, gray, rgba}
}

function coverage(mask, x, y, width, height) {
  let count = 0
  for (let v = y; v < y+height; v++) {
    for (let u = x; u < x+width; u++) count += mask[v*w+u]
  }
  return count/(width*height)
}

for (const style of Object.keys(details)) {
  test(style + ' leaves uniform dark and light backgrounds blank', () => {
    for (const color of [[42, 42, 42], [96, 62, 50], [238, 198, 174]]) {
      const mask = fixture(color, false).render(style)
      assert.ok(!mask.includes(1), 'false ink on ' + color.join(','))
    }
  })
}

for (const [name, skin] of Object.entries(tones)) {
  for (const style of ['blackwork', 'tribal']) {
    test(style + ' on ' + name + ' skin separates pigment from shading and retains a channel', () => {
      const f = fixture(skin)
      f.rect(44, 26, 22, 68, navy)
      f.rect(74, 26, 22, 68, charcoal)
      const mask = f.render(style)
      assert.ok(coverage(mask, 48, 32, 14, 56) > .90, 'navy fill lost')
      assert.ok(coverage(mask, 78, 32, 14, 56) > .90, 'gray fill lost')
      assert.ok(coverage(mask, 68, 32, 4, 56) < .05, 'negative space filled')
      assert.ok(coverage(mask, 0, 0, 35, h) < .01, 'shadow read as pigment')
      assert.ok(coverage(mask, 105, 0, 55, h) < .01, 'background read as pigment')
    })
  }

  test('dotwork on ' + name + ' skin retains separate marks', () => {
    const f = fixture(skin)
    const centers = [40, 60, 80, 100, 120]
    for (const x of centers) f.rect(x-1, 59, 3, 3, navy)
    const mask = f.render('dotwork')
    for (const x of centers) {
      assert.ok(coverage(mask, x-1, 59, 3, 3) > 0, 'missing mark at ' + x)
      assert.equal(coverage(mask, x+5, 58, 10, 5), 0, 'merged marks')
    }
    assert.ok(coverage(mask, 0, 0, w, 45) < .01, 'false dots in shadow')
  })
}

for (const style of ['portrait','animal','botanical']) {
  test(style + ' preserves ink with weak model response and drops distant outlines', () => {
    const f = fixture(tones.medium)
    f.rect(58, 35, 7, 43, navy)
    f.rect(70, 35, 1, 43, charcoal)
    const photoMask = f.render(style)
    const prediction = new Float32Array(w*h)
    for (let y=20; y<90; y++) prediction[y*w+130]=1
    const opts = {...window.stencilProfiles[style], lineArt:false, style}
    const plain = window.renderStencil(f.gray,w,h,prediction,opts)
    const result = window.renderStencil(f.gray,w,h,prediction,{...opts,photoMask})
    assert.ok(coverage(plain,130,25,1,55)>.9)
    assert.equal(coverage(result,125,25,10,55),0)
    assert.ok(coverage(result,60,38,3,35)>.95)
    assert.ok(coverage(result,70,38,1,35)>.95)
    assert.equal(coverage(result,66,38,3,35),0)
    assert.deepEqual(window.renderStencil(f.gray,w,h,prediction,
      {...opts,photoMask:new Uint8Array(w*h)}),plain)
  })
}

for (const style of ['fine', 'script']) {
  test(style + ' preserves thin lines on grayscale and shaded inputs', () => {
    for (const monochrome of [true, false]) {
      const f = fixture(monochrome ? [255, 255, 255] : tones.medium, !monochrome)
      f.rect(24, 50, 112, 1, monochrome ? [0, 0, 0] : navy)
      f.rect(24, 56, 112, 1, charcoal)
      const mask = f.render(style)
      for (const y of [50, 56]) {
        assert.ok(coverage(mask, 28, y, 104, 1) > .95, 'thin stroke lost at ' + y)
      }
      assert.ok(coverage(mask, 28, 52, 104, 3) < .01, 'parallel strokes merged')
      assert.ok(coverage(mask, 0, 0, w, 38) < .01, 'background marked')
    }
  })
}
