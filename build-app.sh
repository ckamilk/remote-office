#!/bin/sh
# Builds "build/Remote Office.app". The app runs the copy of the server inside it: build again after changes.
set -eu
cd "$(dirname "$0")"
node=$(command -v node) || { echo "node bulunamadı"; exit 1; }
claude=$(command -v claude) || { echo "claude bulunamadı"; exit 1; }
app="build/Remote Office.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
swiftc -O app/main.swift -o "$app/Contents/MacOS/RemoteOffice"
cp -R server.js public vendor "$app/Contents/Resources/"
# The icon is the page's own, drawn large and with the margin macOS icons have around them.
sed 's/viewBox="0 0 64 64"/width="1024" height="1024" viewBox="-8 -8 80 80"/' public/icon.svg > build/icon.svg
mkdir -p build/icon.iconset
for size in 16 32 128 256 512; do
  sips -s format png -z $size $size build/icon.svg --out "build/icon.iconset/icon_${size}x${size}.png" >/dev/null
  sips -s format png -z $((size * 2)) $((size * 2)) build/icon.svg --out "build/icon.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns build/icon.iconset -o "$app/Contents/Resources/icon.icns"
rm -rf build/icon.iconset build/icon.svg
plist="$app/Contents/Info.plist"
# LSUIElement: it lives in the menu bar. Utilities that quit an app when its last window closes leave such apps alone.
cat > "$plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Remote Office</string>
  <key>CFBundleIdentifier</key><string>com.remote-office.app</string>
  <key>CFBundleExecutable</key><string>RemoteOffice</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSUIElement</key><true/>
  <key>NSLocalNetworkUsageDescription</key><string>So that your phone can connect to this Mac over the local network.</string>
</dict></plist>
EOF
plutil -insert RONode -string "$node" "$plist"
plutil -insert ROPath -string "$(dirname "$node"):$(dirname "$claude"):/usr/bin:/bin" "$plist"
codesign --force --sign - "$app"
echo "Hazır: $PWD/$app"
