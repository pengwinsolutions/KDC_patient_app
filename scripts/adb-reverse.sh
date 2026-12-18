#!/bin/sh
# Lets Android devices reach the backend on this computer: on a phone, "localhost" is the phone
# itself, so forward the API (4000) and the LiveKit video ports (7880, 7881) to this machine.
# 8085 is this app's Metro (a wireless device needs it forwarded too).
# Runs for every connected device (USB and wireless). Safe to run any time; a no-op without adb.
command -v adb >/dev/null 2>&1 || { echo "adb not found: skipping port forwarding"; exit 0; }
devices=$(adb devices | awk 'NR>1 && $2=="device" {print $1}')
[ -z "$devices" ] && { echo "No Android device connected: skipping port forwarding"; exit 0; }
for d in $devices; do
  for p in 4000 7880 7881 8085; do adb -s "$d" reverse tcp:$p tcp:$p >/dev/null 2>&1 || echo "$d: could not forward port $p"; done
  echo "$d: localhost:4000 (API) and 7880/7881 (video) now reach this computer"
done
