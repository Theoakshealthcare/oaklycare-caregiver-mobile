#!/bin/bash
# shot.sh <udid> <name>: saves the evidence screenshot (a JPEG, longest side 1000 px) in docs/captures/apk-app-fixes/<name>.jpg.
# Placeholder data only on screen.
set -e
dir="$(cd "$(dirname "$0")/.." && pwd)"
tmp="${TMPDIR:-/tmp}/apkfix-shot.png"
xcrun simctl io "$1" screenshot --type=png "$tmp" >/dev/null 2>&1
sips -s format jpeg -s formatOptions 70 -Z 1000 "$tmp" --out "$dir/$2.jpg" >/dev/null
echo "$dir/$2.jpg"
