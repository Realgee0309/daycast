#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_HOME:-/opt/android-sdk}"
BT="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
OUT="$ROOT/android/build"
rm -rf "$OUT"
mkdir -p "$OUT/compiled" "$OUT/gen" "$OUT/classes" "$OUT/dex" "$OUT/assets/www"

node "$ROOT/mobile/build.mjs"
python3 "$ROOT/scripts/make-icon.py"
cp "$ROOT/mobile/dist/"* "$OUT/assets/www/"

"$BT/aapt2" compile --dir "$ROOT/android/res" -o "$OUT/compiled"
if [ -d "$ROOT/android/res" ] && [ "$(ls -A "$ROOT/android/res" 2>/dev/null || true)" ]; then
  "$BT/aapt2" link -I "$ANDROID_JAR" --manifest "$ROOT/android/AndroidManifest.xml" \
    --min-sdk-version 24 --target-sdk-version 35 \
    -A "$OUT/assets" -o "$OUT/app-unsigned.apk" "$OUT/compiled"/*.flat
else
  "$BT/aapt2" link -I "$ANDROID_JAR" --manifest "$ROOT/android/AndroidManifest.xml" \
    --min-sdk-version 24 --target-sdk-version 35 \
    -A "$OUT/assets" -o "$OUT/app-unsigned.apk"
fi

javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d "$OUT/classes" \
  "$ROOT/android/src/app/daycast/mobile/MainActivity.java"
"$BT/d8" --lib "$ANDROID_JAR" --min-api 24 --output "$OUT/dex" "$OUT/classes/app/daycast/mobile/MainActivity.class"
(
  cd "$OUT/dex"
  zip -q -u "$OUT/app-unsigned.apk" classes.dex
)
"$BT/zipalign" -p -f 4 "$OUT/app-unsigned.apk" "$OUT/app-aligned.apk"

KEYSTORE="${DAYCAST_KEYSTORE:-/tmp/daycast-release.keystore}"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -alias daycast -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "${DAYCAST_STOREPASS:-daycast-local-only}" -keypass "${DAYCAST_STOREPASS:-daycast-local-only}" \
    -dname "CN=Daycast Release,O=Daycast,C=KE" >/dev/null
fi
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-key-alias daycast \
  --ks-pass "pass:${DAYCAST_STOREPASS:-daycast-local-only}" \
  --key-pass "pass:${DAYCAST_STOREPASS:-daycast-local-only}" \
  --out "$OUT/daycast-release.apk" "$OUT/app-aligned.apk"
"$BT/apksigner" verify "$OUT/daycast-release.apk"
mkdir -p /opt/cursor/artifacts
cp "$OUT/daycast-release.apk" /opt/cursor/artifacts/daycast-release.apk
echo "APK /opt/cursor/artifacts/daycast-release.apk"
ls -lh /opt/cursor/artifacts/daycast-release.apk
