#!/bin/bash
# Android helper (emulator, 1080x2400): taps are given in screenshot coordinates (450x1000 image), scaled x2.4 to device pixels.
# usage: a.sh tap X Y | a.sh swipe X1 Y1 X2 Y2 [ms] | a.sh text 'abc' | a.sh key BACK|ENTER|TAB | a.sh shot <name> | a.sh sh <adb shell args>
ADB=/opt/homebrew/bin/adb
sc() { python3 -c "print(int($1*2.4))"; }
case "$1" in
  tap) $ADB shell input tap $(sc $2) $(sc $3);;
  swipe) $ADB shell input swipe $(sc $2) $(sc $3) $(sc $4) $(sc $5) ${6:-300};;
  text) $ADB shell input text "$(printf '%s' "$2" | sed 's/ /%s/g')";;
  key) $ADB shell input keyevent KEYCODE_$2;;
  shot) /Users/adebayovictor/Documents/dev/oakly/wt-sim2-patient-admin/docs/captures/sim-pass-2-patient-admin/tools/shot.sh and "$2";;
  sh) shift; $ADB shell "$@";;
esac
