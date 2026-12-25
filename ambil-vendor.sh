#!/bin/bash
# Unduh pustaka dari npm ke vendor/. Cukup dijalankan sekali. Butuh npm dan tar.
set -euo pipefail; cd "$(dirname "$0")"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
ambil() { mkdir -p "$T/$2"; (cd "$T" && tar xzf "$(npm pack "$1" --silent)" -C "$2"); }
ambil @ffmpeg/core@0.12.6 core; ambil @ffmpeg/ffmpeg@0.12.10 ffmpeg; ambil @ffmpeg/util@0.12.1 util
ambil pdfjs-dist@2.16.105 pdf; ambil jspdf@2.5.1 jspdf; ambil browser-image-compression@2.0.2 gambar
mkdir -p vendor/core vendor/ffmpeg vendor/util vendor/pdf
cp "$T"/core/package/dist/umd/ffmpeg-core.{js,wasm} vendor/core/
cp "$T"/ffmpeg/package/dist/umd/{ffmpeg.js,814.ffmpeg.js} vendor/ffmpeg/
cp "$T"/util/package/dist/umd/index.js vendor/util/ffmpeg-util.js
cp "$T"/pdf/package/legacy/build/pdf{,.worker}.min.js vendor/pdf/
cp "$T"/jspdf/package/dist/jspdf.umd.min.js vendor/pdf/
cp "$T"/gambar/package/dist/browser-image-compression.js vendor/
echo "Selesai. Jalankan: python3 -m http.server 8935"
