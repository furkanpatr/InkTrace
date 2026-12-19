'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {load,measure}=require('./style-cases.cjs')
const api=load('./contours.js')
for(const rotate of [false,true])for(const {id,results} of measure(api,false,rotate)){
  for(const {label,missed,filled} of results){
    test(id+' / '+label+(rotate?' / rotated':''),()=>{
      assert.equal(missed,0,'missing ink pixels: '+missed)
      assert.equal(filled,0,'unwanted ink pixels: '+filled)
    })
  }
}
