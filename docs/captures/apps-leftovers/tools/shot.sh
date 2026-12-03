#!/bin/bash
# usage: shot.sh <mini|pro> <name> -> docs/captures/apps-leftovers/<name>-<mini|pro>.png (downscaled to 1000 px high edge)
# Devices are this pass's own simulators (created for it and deleted after).
case "$1" in pro) U=B0AF4E17-40BD-4A05-A9CA-2B8DA4DE7B31;; mini) U=0209B5E2-7E69-4B24-8611-A4C5B4143373;; esac
D="$(cd "$(dirname "$0")/.." && pwd)"
xcrun simctl io $U screenshot "$D/$2-$1.png" >/dev/null 2>&1 && sips -Z 1000 "$D/$2-$1.png" >/dev/null 2>&1; echo "$2-$1.png"
