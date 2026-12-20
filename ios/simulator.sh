#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
xcodebuild -version
device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
devices=json.load(sys.stdin)["devices"]
print(next(d["udid"] for runtime in sorted(devices,reverse=True) if "iOS" in runtime for d in devices[runtime] if d["name"].startswith("iPhone")))')

xcrun simctl bootstatus "$device" -b
xcodebuild -project InkTrace.xcodeproj -scheme InkTrace -configuration Debug \
  -destination "platform=iOS Simulator,id=$device" -derivedDataPath Derived \
  CODE_SIGNING_ALLOWED=NO build
app=Derived/Build/Products/Debug-iphonesimulator/InkTrace.app
codesign --force --sign - "$app"
test -f "$app/Web/vendor/offline.js"
xcrun simctl install "$device" "$app"
id=com.furkanpatr.inktrace
container=$(xcrun simctl get_app_container "$device" "$id" data)
xcrun simctl launch --terminate-running-process "$device" "$id" --smoke
for n in {1..55}; do
  if grep -qs '^PASS' "$container/Documents/smoke.txt"; then
    echo "InkTrace offline editor, Realism, PNG, SVG and two-page A4 PDF passed"
    ditto -c -k --keepParent "$app" InkTrace-simulator.zip
    exit 0
  fi
  sleep 2
done
xcrun simctl spawn "$device" log show --last 2m --predicate 'process == "InkTrace"' | tail -80
exit 1
