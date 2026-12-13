#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
image='system-images;android-34;google_apis;x86_64'
sdkmanager --install emulator platform-tools "$image" > "$RUNNER_TEMP/sdk.log"
echo no | avdmanager create avd --force -n BubbleTest -k "$image" --device pixel_5
sudo chown "$USER" /dev/kvm
emulator -avd BubbleTest -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect -memory 2304 > "$RUNNER_TEMP/emulator.log" 2>&1 &
trap 'adb emu kill || true' EXIT
timeout 180 adb wait-for-device
for i in $(seq 1 90); do
  if [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; then break; fi
  sleep 2
done
adb shell input keyevent 82
if [ -f previous/BubbleTalk.apk ]; then
  echo "Installing previous fixed-signature build"
  adb install previous/BubbleTalk.apk
  adb shell dumpsys package cc.bubbletalk.app | grep 'versionCode='
fi
adb install -r BubbleTalk.apk
adb shell dumpsys package cc.bubbletalk.app | grep 'versionCode='
adb shell am start -W -n cc.bubbletalk.app/.MainActivity
sleep 5
adb shell pidof cc.bubbletalk.app
adb exec-out screencap -p > android.png
adb logcat -d -s AndroidRuntime:E chromium:E | tail -80
adb shell dumpsys activity activities | grep -i 'ResumedActivity.*cc.bubbletalk.app'
