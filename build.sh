#!/bin/bash
# 编译并打包 Clawd Dock.app
set -e
cd "$(dirname "$0")"
APP="build/Clawd Dock.app"; rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
# 同时编译 Apple 芯片和 Intel 两份，合成一个通用应用
BIN="$APP/Contents/MacOS/ClawdDock"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
swiftc -O -swift-version 5 -target arm64-apple-macosx14.0 Sources/*.swift -o "$T/arm" & A=$!
swiftc -O -swift-version 5 -target x86_64-apple-macosx14.0 Sources/*.swift -o "$T/intel" & B=$!
wait $A; wait $B
lipo -create "$T/arm" "$T/intel" -output "$BIN"
cp web/canvas.js web/art.js web/engine.js "$APP/Contents/Resources/web/"
cp Resources/AppIcon.icns "$APP/Contents/Resources/"
cat > "$APP/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.clawd.dock</string>
<key>CFBundleName</key><string>Clawd Dock</string>
<key>CFBundleExecutable</key><string>ClawdDock</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0.2</string>
<key>CFBundleVersion</key><string>3</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSUIElement</key><true/>
<key>NSLocationUsageDescription</key><string>用来获取你所在地的天气，让 Clawd 换上合适的装扮。</string>
<key>NSLocationWhenInUseUsageDescription</key><string>用来获取你所在地的天气，让 Clawd 换上合适的装扮。</string>
</dict></plist>
P
codesign --force --sign - "$APP"
echo "完成: $PWD/$APP"
