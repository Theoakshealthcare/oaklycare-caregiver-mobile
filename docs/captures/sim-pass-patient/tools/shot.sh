#!/bin/bash
# usage: shot.sh <pro|se> <name>  -> docs/captures/sim-pass-patient/<name>-<pro|se>.png (downscaled to 800 px high edge)
case "$1" in pro) U=031B823A-EA30-4332-9B13-36512C5A222E;; se) U=7F1F2E0A-D3BB-4876-B12F-400B5A6EDCCC;; esac
D=/Users/adebayovictor/Documents/dev/oakly/wt-simpass-patient/docs/captures/sim-pass-patient
xcrun simctl io $U screenshot "$D/$2-$1.png" >/dev/null 2>&1 && sips -Z 1000 "$D/$2-$1.png" >/dev/null 2>&1; echo "$D/$2-$1.png"
