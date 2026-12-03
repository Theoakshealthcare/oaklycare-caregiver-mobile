#!/bin/bash
# usage: shot.sh <pro|mini|and> <name>  -> docs/captures/sim-pass-2-patient-admin/<name>-<dev>.png (downscaled to 1000 px long edge)
D=/Users/adebayovictor/Documents/dev/oakly/wt-sim2-patient-admin/docs/captures/sim-pass-2-patient-admin
source /private/tmp/claude-501/s/650768409998/scratchpad/sim2/devices.env
case "$1" in pro) U=$PRO;; mini) U=$MINI;; esac
if [ "$1" = "and" ]; then /opt/homebrew/bin/adb exec-out screencap -p > "$D/$2-and.png"; else xcrun simctl io $U screenshot "$D/$2-$1.png" >/dev/null 2>&1; fi
sips -Z 1000 "$D/$2-$1.png" >/dev/null 2>&1; echo "$D/$2-$1.png"
