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
