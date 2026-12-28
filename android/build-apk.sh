#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="${ROOT_DIR}/android"
BUILD_DIR="${ANDROID_DIR}/build"
ASSETS_WWW="${BUILD_DIR}/assets/www"
SDK_DIR="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${SDK_DIR}/build-tools/35.0.0"
PLATFORM_JAR="${SDK_DIR}/platforms/android-35/android.jar"
KEYSTORE="${ANDROID_DIR}/debug.keystore"
OUT_APK="${ROOT_DIR}/dungeon-bonk.apk"

echo "==> Cleaning build directory..."
rm -rf "${BUILD_DIR}"
mkdir -p "${ASSETS_WWW}/assets" "${BUILD_DIR}/compiled_res" "${BUILD_DIR}/gen" "${BUILD_DIR}/classes" "${BUILD_DIR}/dex"

echo "==> Generating pixel-art launcher icons..."
python3 "${ANDROID_DIR}/generate_icons.py"

echo "==> Bundling Dungeon Bonk web app (classic IIFE for WebView file:// compatibility)..."
"${ROOT_DIR}/node_modules/.bin/esbuild" "${ROOT_DIR}/src/main.js" \
  --bundle \
  --format=iife \
  --target=es2020 \
  --minify \
  --outfile="${ASSETS_WWW}/assets/app.js"

cp "${ROOT_DIR}/src/styles.css" "${ASSETS_WWW}/assets/styles.css"

python3 - "${ROOT_DIR}/index.html" "${ASSETS_WWW}/index.html" <<'PY'
import sys, pathlib
src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
html = src.read_text(encoding="utf-8")
html = html.replace('./src/styles.css', './assets/styles.css')
html = html.replace('<script type="module" src="./src/main.js"></script>', '<script defer src="./assets/app.js"></script>')
dst.write_text(html, encoding="utf-8")
PY

echo "==> Compiling Android resources with aapt2..."
"${BUILD_TOOLS}/aapt2" compile --dir "${ANDROID_DIR}/res" -o "${BUILD_DIR}/compiled_res/res.zip"

echo "==> Linking APK resources and generating R.java..."
"${BUILD_TOOLS}/aapt2" link \
  -o "${BUILD_DIR}/base.apk" \
  -I "${PLATFORM_JAR}" \
  --manifest "${ANDROID_DIR}/AndroidManifest.xml" \
  --java "${BUILD_DIR}/gen" \
  -A "${BUILD_DIR}/assets" \
  "${BUILD_DIR}/compiled_res/res.zip"

echo "==> Compiling Java sources..."
javac \
  -source 11 -target 11 \
  -cp "${PLATFORM_JAR}" \
  -d "${BUILD_DIR}/classes" \
  "${BUILD_DIR}/gen/com/dungeonbonk/game/R.java" \
  "${ANDROID_DIR}/src/com/dungeonbonk/game/MainActivity.java"

echo "==> Converting bytecode to DEX with d8..."
mapfile -t CLASS_FILES < <(find "${BUILD_DIR}/classes" -name '*.class' | sort)
"${BUILD_TOOLS}/d8" \
  --min-api 24 \
  --lib "${PLATFORM_JAR}" \
  --output "${BUILD_DIR}/dex" \
  "${CLASS_FILES[@]}"

echo "==> Packaging classes.dex into APK..."
cp "${BUILD_DIR}/base.apk" "${BUILD_DIR}/unaligned.apk"
(cd "${BUILD_DIR}/dex" && zip -q -u "${BUILD_DIR}/unaligned.apk" classes.dex)

echo "==> Aligning APK with zipalign..."
"${BUILD_TOOLS}/zipalign" -f -p 4 "${BUILD_DIR}/unaligned.apk" "${BUILD_DIR}/aligned.apk"

if [ ! -f "${KEYSTORE}" ]; then
  echo "==> Generating debug signing keystore..."
  keytool -genkeypair -v \
    -keystore "${KEYSTORE}" \
    -storepass android \
    -alias androiddebugkey \
    -keypass android \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Dungeon Bonk,O=DungeonBonk,C=IN" >/dev/null 2>&1
fi

echo "==> Signing APK with apksigner..."
"${BUILD_TOOLS}/apksigner" sign \
  --ks "${KEYSTORE}" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --ks-key-alias androiddebugkey \
  --out "${OUT_APK}" \
  "${BUILD_DIR}/aligned.apk"

echo "==> Built signed APK: ${OUT_APK}"
ls -lh "${OUT_APK}"
