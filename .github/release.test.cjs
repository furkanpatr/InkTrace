'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {generateKeyPairSync} = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {settings,upload} = require('./release.cjs')
const env = {
  RUNNER_TEMP:os.tmpdir(), BUNDLE_ID:'com.example.inktrace', BUILD_NUMBER:'32.2',
  GITHUB_EVENT_NAME:'workflow_dispatch', GITHUB_REF:'refs/heads/main',
  GITHUB_REPOSITORY:'furkanpatr/InkTrace', UPLOAD_REQUESTED:'true',
  APPLE_TEAM_ID:'TESTTEAM12', ASC_ISSUER_ID:'00000000-0000-0000-0000-000000000000',
  ASC_KEY_ID:'TESTKEY123', ASC_PRIVATE_KEY:generateKeyPairSync('ec',{namedCurve:'prime256v1'})
    .privateKey.export({type:'pkcs8',format:'pem'})
}
const config = settings(env)
test('Reject malformed archive settings',()=>{
  for (const bad of [{BUNDLE_ID:'bad/id'}, {BUILD_NUMBER:'0.1'}, {BUILD_NUMBER:'1.100'}])
    assert.throws(()=>settings({...env,...bad}), /Invalid/)
})
test('Never export on push, unapproved refs, forks, missing opt-in or invalid credentials',()=>{
  let called = false
  for (const bad of [{GITHUB_EVENT_NAME:'push'}, {GITHUB_REF:'refs/heads/other'},
    {GITHUB_REPOSITORY:'other/InkTrace'}, {UPLOAD_REQUESTED:'false'}, {APPLE_TEAM_ID:''},
    {ASC_PRIVATE_KEY:'bad'}, {ASC_KEY_ID:'../'}, {ASC_ISSUER_ID:'missing'}]) {
    assert.throws(()=>upload(config,{...env,...bad},()=>{called=true}))
  }
  assert.equal(called,false)
})
for (const fail of [false,true]) test('Mock export cleans up credentials on '+(fail?'failure':'success'),()=>{
  let file
  function mock(args) {
    file = args[args.indexOf('-authenticationKeyPath')+1]
    assert.equal(fs.readFileSync(file,'utf8'),env.ASC_PRIVATE_KEY)
    assert(!args.join(' ').includes('PRIVATE KEY'))
    if(process.platform!=='win32') assert.equal(fs.statSync(file).mode&0o777,0o600)
    const xml = fs.readFileSync(args[args.indexOf('-exportOptionsPlist')+1],'utf8')
    for(const value of ['app-store-connect','automatic','upload',env.APPLE_TEAM_ID])
      assert(xml.includes('<string>'+value+'</string>'))
    assert(args.includes('-allowProvisioningUpdates'))
    if (fail) throw Error('mock failure')
  }
  if(fail) assert.throws(()=>upload(config,env,mock),/mock failure/)
  else upload(config,env,mock)
  assert(file && !fs.existsSync(path.dirname(file)))
})
