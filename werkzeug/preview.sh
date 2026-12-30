#!/bin/sh
# Copies the finished files into the preview
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T="$P/../preview/rommee"
mkdir -p "$T"
for d in css src assets; do rm -rf "$T/$d"; cp -r "$P/$d" "$T/$d"; done
cp "$P/index.html" "$T/"
# Every file gets the time as its version, so that no browser mixes old and new parts
V=$(date +%s)
find "$T/src" -name '*.js' ! -path '*/vendor/*' -exec sed -i -E "s#(from \"|import\(\"|new URL\(\")(\.[^\"?]+\.(js|webp))\"#\1\2?v=$V\"#g" {} +
sed -i -E "s#\?v=[0-9]+#?v=$V#g" "$T/index.html"
