#!/usr/bin/env bash
# 에뮬레이터 자동 시험: 설치 → 처음 화면 → 새 게임 → 1턴 진행, 단계마다 화면 저장
OUT=ci/out
mkdir -p "$OUT"
set -x
APP=com.knucdragon.neungseon

adb wait-for-device
adb shell 'while [ "$(getprop sys.boot_completed)" != "1" ]; do sleep 1; done'
adb shell settings put global package_verifier_enable 0 || true
adb install -r out/neungseon-okp.apk
adb shell getprop ro.build.version.release > "$OUT/android_version.txt"
adb shell dumpsys package com.google.android.webview | grep -m1 versionName > "$OUT/webview_version.txt" || true

shot() { adb shell screencap -p /sdcard/s.png; adb pull /sdcard/s.png "$OUT/$1.png"; }
waitfor() { for i in $(seq 1 ${2:-90}); do adb logcat -d -s Neungseon:I | grep -q "AT $1" && return 0; sleep 1; done; echo "timeout $1" >> "$OUT/timeouts.txt"; return 1; }

adb logcat -c
# 에뮬레이터가 막 켜졌을 때 실행이 씹히는 경우가 있어 확인 후 다시 띄움
sleep 8
for t in 1 2 3; do
  adb shell am start -W -n $APP/.MainActivity --ez autotest true >> "$OUT/am_start.txt" 2>&1
  sleep 10
  if adb shell pidof $APP > /dev/null 2>&1; then echo "started on try $t" >> "$OUT/am_start.txt"; break; fi
done
waitfor ready 150
sleep 4
shot 01_title
waitfor "game" 150
sleep 1
shot 02_game
waitfor selected 90
shot 03_selected
waitfor "turn" 240
sleep 3
shot 04_turn2
waitfor done 90

# 뒤로 가기 처리
adb shell input keyevent KEYCODE_BACK
sleep 2
shot 05_back_menu

adb logcat -d -s Neungseon:I > "$OUT/console.txt"
adb logcat -d -b crash > "$OUT/crash.txt" 2>&1 || true
adb shell pidof $APP > "$OUT/alive.txt" || echo "app not running" > "$OUT/alive.txt"
exit 0
