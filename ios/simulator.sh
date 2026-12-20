#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app=Derived/Build/Products/Debug-iphonesimulator/InkTrace.app
if [[ "${1:-all}" != "test" ]]; then
  xcodebuild -version
  xcodebuild -project InkTrace.xcodeproj -scheme InkTrace -configuration Debug \
    -destination "generic/platform=iOS Simulator" -derivedDataPath Derived \
    ONLY_ACTIVE_ARCH=YES ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO build
  codesign --force --sign - "$app"
  test -f "$app/Web/vendor/offline.js"
  test -s "$app/Assets.car"
  /usr/libexec/PlistBuddy -c 'Print :CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconName' "$app/Info.plist" | grep -qx AppIcon
  ditto -c -k --keepParent "$app" InkTrace-simulator.zip
  if [[ "${1:-all}" == "build" ]]; then exit 0; fi
fi
device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
devices=json.load(sys.stdin)["devices"]
print(next(d["udid"] for runtime in sorted(devices,reverse=True) if "iOS" in runtime for d in devices[runtime] if d["name"] in ("iPhone 16 Pro Max","iPhone 17 Pro Max")))')

xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
id=com.furkanpatr.inktrace
container=$(xcrun simctl get_app_container "$device" "$id" data)
mkdir -p "$container/Documents"
sips -s format heic ../chelsea.png --out "$container/Documents/sample.heic"
marker="smoke-$$.txt"
xcrun simctl launch --terminate-running-process "$device" "$id" --smoke "$marker"
for n in {1..55}; do
  if grep -qs '^PASS' "$container/Documents/$marker"; then
    cat "$container/Documents/$marker"
    echo " — HEIC import, offline editor, Realism, PNG, SVG and two-page A4 PDF passed"
    if [[ "${STORE_SHOTS:-}" == "1" ]]; then
      bash store.sh "$device" "$container" "$id"
    fi
    exit 0
  fi
  if grep -qs '^Fallback' "$container/Documents/$marker"; then break; fi
  sleep 2
done
cat "$container/Documents/$marker" || true
exit 1
