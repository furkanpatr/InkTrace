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
  return {rect, render, gray}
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
