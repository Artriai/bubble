#!/usr/bin/env bash
set -euo pipefail
adb shell input keyevent 82
if [ -f previous/BubbleTalk.apk ]; then
  echo "Installing previous fixed-signature build"
  adb install previous/BubbleTalk.apk
  adb shell dumpsys package cc.bubbletalk.app | grep 'versionCode='
fi
adb install -r BubbleTalk.apk
adb shell dumpsys package cc.bubbletalk.app | grep 'versionCode='
adb shell am start -W -n cc.bubbletalk.app/.MainActivity
sleep 7
adb shell pidof cc.bubbletalk.app
adb exec-out screencap -p > android.png
adb logcat -d -s AndroidRuntime:E chromium:E | tail -80
adb shell dumpsys activity activities | grep -i -E '(ResumedActivity|topResumedActivity|mCurrentFocus|mFocusedApp).*cc.bubbletalk.app'
width=$(adb shell wm size | tr -d '\r' | head -1 | cut -d' ' -f3 | cut -dx -f1)
adb shell input tap "$((width*83/100))" "$((width*16/100))"
for i in $(seq 1 45); do
  path=$(adb shell 'ls /sdcard/Movies/BubbleTalk/BubbleTalk-*.mp4 2>/dev/null || true' | tr -d '\r' | head -1)
  if [[ "$path" == /sdcard/Movies/BubbleTalk/BubbleTalk-*.mp4 ]]; then break; fi
  sleep 1
done
adb exec-out screencap -p > export.png
adb logcat -d -s BubbleMovie:E AndroidRuntime:E chromium:E MediaCodec:E | tail -60
[[ "$path" == /sdcard/Movies/BubbleTalk/BubbleTalk-*.mp4 ]]
adb pull "$path" demo.mp4
test -s demo.mp4
