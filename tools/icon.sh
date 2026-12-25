#!/bin/bash
# 重新生成 Resources/AppIcon.icns（需要 Google Chrome）；平时编译不用跑
set -e
cd "$(dirname "$0")/.."; T=$(mktemp -d); mkdir -p Resources "$T/AppIcon.iconset"; S="$T/AppIcon.iconset"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$T/chrome" --no-first-run --force-device-scale-factor=1 --window-size=1024,1024 --default-background-color=00000000 --screenshot="$T/a.png" "file://$PWD/tools/icon.html" >/dev/null 2>&1 & P=$!
trap 'kill $P 2>/dev/null || true; wait $P 2>/dev/null || true; rm -rf "$T" || true' EXIT
for i in $(seq 60); do [ -s "$T/a.png" ] && break; sleep .25; done; sleep .3
cp "$T/a.png" "$S/icon_512x512@2x.png"
for n in 512 256 128 64; do sips -z $n $n "$S/icon_512x512@2x.png" --out "$T/$n.png" >/dev/null; done
cp "$T/64.png" "$S/icon_32x32@2x.png"; cp "$T/128.png" "$S/icon_128x128.png"; cp "$T/256.png" "$S/icon_128x128@2x.png"; cp "$T/256.png" "$S/icon_256x256.png"; cp "$T/512.png" "$S/icon_256x256@2x.png"; cp "$T/512.png" "$S/icon_512x512.png"
iconutil -c icns "$S" -o Resources/AppIcon.icns; [ -z "$1" ] || cp -R "$S" "$1"; ls -l Resources/AppIcon.icns
