'use strict'
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {createPrivateKey} = require('node:crypto')

function check(ok, message) {
  if (!ok) throw new Error(message)
}

function settings(env) {
  const {BUNDLE_ID:bundle, BUILD_NUMBER:build, RUNNER_TEMP:temp} = env
  check(temp && path.isAbsolute(temp), 'Expected a runner temporary directory')
  check(/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(bundle || ''), 'Invalid IOS_BUNDLE_ID')
  check(/^[1-9]\d{0,3}\.[1-9]\d?$/.test(build || ''), 'Invalid build number')
  const archive = path.join(temp, 'InkTrace.xcarchive')
  return {bundle, build, temp, archive}
}

function verify({archive, bundle, build}) {
  const app = path.join(archive, 'Products/Applications/InkTrace.app')
  const read = key => execFileSync('/usr/libexec/PlistBuddy',
    ['-c', 'Print :'+key, path.join(app, 'Info.plist')], {encoding:'utf8'}).trim()
  for (const [key, expected] of Object.entries({
    CFBundleIdentifier:bundle, CFBundleVersion:build, DTPlatformName:'iphoneos',
    'CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconName':'AppIcon'
  })) check(read(key) === expected, 'Unexpected '+key)
  for (const name of ['Assets.car','PrivacyInfo.xcprivacy','Web/index.html','Web/bridge.js',
    'Web/vendor/offline.js','Web/LICENSE','Web/vendor/TEED-LICENSE.txt',
    'Web/vendor/ORT-LICENSE.txt','Web/vendor/ThirdPartyNotices.txt']) {
    check(fs.statSync(path.join(app,name)).size > 0, 'Empty resource '+name)
  }
  execFileSync('plutil', ['-lint', path.join(app,'PrivacyInfo.xcprivacy')])
  return bundle+' '+read('CFBundleShortVersionString')+' ('+build+')'
}

function upload(config, env, execute) {
  check(env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_REF === 'refs/heads/main' &&
    env.GITHUB_REPOSITORY === 'furkanpatr/InkTrace' && env.UPLOAD_REQUESTED === 'true',
    'Upload requires a manual main branch run')
  const {APPLE_TEAM_ID:team, ASC_ISSUER_ID:issuer, ASC_KEY_ID:id, ASC_PRIVATE_KEY:key} = env
  check(/^[A-Z0-9]{10}$/.test(team || ''), 'Missing or invalid APPLE_TEAM_ID')
  check(/^[A-Z0-9]{10}$/.test(id || ''), 'Missing or invalid ASC_KEY_ID')
  check(/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(issuer || ''), 'Missing or invalid ASC_ISSUER_ID')
  let valid = false
  try {
    const parsed = createPrivateKey(key)
    valid = key.trim().startsWith('-----BEGIN PRIVATE KEY-----') &&
      parsed.asymmetricKeyDetails.namedCurve === 'prime256v1'
  } catch {}
  check(valid, 'ASC_PRIVATE_KEY must contain the original Apple .p8 text')
  const dir = fs.mkdtempSync(path.join(config.temp,'inktrace-sign-'))
  try {
    const file = path.join(dir,'AuthKey_'+id+'.p8')
    const plist = path.join(dir,'ExportOptions.plist')
    fs.writeFileSync(file, key.trim()+'\n', {mode:0o600})
    fs.writeFileSync(plist, '<plist version="1.0"><dict>'+
      '<key>method</key><string>app-store-connect</string>'+
      '<key>destination</key><string>upload</string>'+
      '<key>teamID</key><string>'+team+'</string>'+
      '<key>signingStyle</key><string>automatic</string>'+
      '<key>manageAppVersionAndBuildNumber</key><false/>'+
      '<key>uploadSymbols</key><true/></dict></plist>')
    execute(['-exportArchive','-archivePath',config.archive,'-exportPath',path.join(dir,'export'),
      '-exportOptionsPlist',plist,'-allowProvisioningUpdates','-authenticationKeyPath',file,
      '-authenticationKeyID',id,'-authenticationKeyIssuerID',issuer])
  } finally {
    fs.rmSync(dir,{recursive:true,force:true})
  }
}

function xcode(args) {
  const env = {...process.env}
  delete env.ASC_PRIVATE_KEY
  try {
    execFileSync('xcodebuild',args,{stdio:'inherit',env})
  } catch {
    throw new Error('Xcode failed. Check the preceding build or distribution diagnostics.')
  }
}

if (require.main === module) {
  const config = settings(process.env)
  const action = process.argv[2]
  check(['archive','upload'].includes(action), 'Expected archive or upload')
  if (action === 'archive') {
    xcode(['-quiet','-project','ios/InkTrace.xcodeproj','-scheme','InkTrace',
      '-configuration','Release','-destination','generic/platform=iOS',
      '-archivePath',config.archive,'CODE_SIGNING_ALLOWED=NO','CODE_SIGN_STYLE=Automatic',
      'PRODUCT_BUNDLE_IDENTIFIER='+config.bundle,'CURRENT_PROJECT_VERSION='+config.build,'archive'])
  }
  const label = verify(config)
  if (action === 'upload') upload(config,process.env,xcode)
  const result = label+(action === 'archive' ? ' — device archive verified (unsigned)' :
    ' — uploaded to App Store Connect. Check processing in TestFlight.')
  console.log(result)
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,result+'\n\n')
}
module.exports = {settings,upload}
