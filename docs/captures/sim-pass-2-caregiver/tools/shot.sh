#!/bin/bash
# usage: shot.sh <pro|mini|android> <name>  -> docs/captures/sim-pass-2-caregiver/<name>-<device>.png (downscaled to 1000 px)
D="$(cd "$(dirname "$0")/.." && pwd)"
case "$1" in
  pro) xcrun simctl io 031B823A-EA30-4332-9B13-36512C5A222E screenshot "$D/$2-pro.png" >/dev/null 2>&1 ;;
  mini) xcrun simctl io "${MINI_UDID:-4CE85FFD-F046-4C2E-B434-4E14A94CBF5C}" screenshot "$D/$2-mini.png" >/dev/null 2>&1 ;;
  android) /opt/homebrew/bin/adb exec-out screencap -p > "$D/$2-android.png" ;;
esac
sips -Z 1000 "$D/$2-$1.png" >/dev/null 2>&1; echo "$2-$1.png"
