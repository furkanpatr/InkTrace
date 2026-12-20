#!/bin/bash
set -euo pipefail
device=$1
container=$2
id=$3
marker="smoke-store-$$.txt"
mkdir -p Store/tr-TR Store/en-US
xcrun simctl status_bar "$device" override --time 09:41 --batteryState charged --batteryLevel 100 --wifiBars 3
trap 'xcrun simctl status_bar "$device" clear' EXIT
xcrun simctl launch --terminate-running-process "$device" "$id" --store --smoke "$marker"
names=(01-compare 02-realism 03-stencil 04-pen 05-print)
for i in {1..10}; do
  lang=tr-TR
  if ((i > 5)); then lang=en-US; fi
  out="Store/$lang/${names[$(((i-1)%5))]}.jpg"
  for n in {1..480}; do
    if grep -qsx "SCREEN $i" "$container/Documents/$marker"; then break; fi
    sleep .5
  done
  grep -qx "SCREEN $i" "$container/Documents/$marker" || { cat "$container/Documents/$marker"; exit 1; }
  xcrun simctl io "$device" screenshot --type=jpeg "$out"
  grep -qx "SCREEN $i" "$container/Documents/$marker"
  if ((i<10)); then touch "$container/Documents/$marker.$i.done"; fi
  props=$(sips -g pixelWidth -g pixelHeight -g hasAlpha "$out")
  echo "$props"
  grep -q 'pixelWidth: 1320' <<<"$props"
  grep -q 'pixelHeight: 2868' <<<"$props"
  grep -q 'hasAlpha: no' <<<"$props"
done
