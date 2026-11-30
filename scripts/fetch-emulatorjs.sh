#!/bin/sh
# Download a pinned EmulatorJS release (+ the cores Qikade maps) from the npm registry,
# verify every tarball against its pinned sha512 integrity, and lay it out under
# frontend/vendor/emulatorjs/data/ the way EmulatorJS expects to be self-hosted.
#
# Idempotent: does nothing when the pinned version is already in place.
# Usage: sh scripts/fetch-emulatorjs.sh [dest-dir]
set -eu

EJS_VERSION="${EJS_VERSION:-4.2.3}"
# Bump when the layout produced below changes, so existing installs are rebuilt.
LAYOUT_REV=2
REGISTRY="https://registry.npmjs.org"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${1:-$ROOT/frontend/vendor/emulatorjs}"

# package-name  sha512-integrity (from `npm view @emulatorjs/<pkg>@4.2.3 dist.integrity`)
# Changing EJS_VERSION requires updating these hashes.
PACKAGES="
emulatorjs sha512-7z3qaA4LwyurhuGvdMUDF9xJpEbxC3SNy9+E9tSaOsRo8FCS2QXam/0k/lc9kqHWRFIlLKWahNjPAStyL0rFnw==
core-mgba sha512-daiHzZQKEr+P9fra7j5YoEAXiyYUEtBhFQ8EAV/SeCtrkvqtayU7GQ9LYgoSgzkKSwsbNSskApqGuA9EGARYPA==
core-gambatte sha512-Oq3AJL9SKnMsNAmtAP2eN934TQts3NHeaAe0z1BO9Lx/L3xDZKLpxL+XwgcSXIrl4Sx1oXxYEUwD7JjPEQ0DGg==
core-fceumm sha512-XX9Vv2N/hzp0TstNMCTSppEs+sg+1lpJpPdSDuRqIO/cwdt7dUcF+WjNX1yQJLRbP5+XwcNHZ6K4BKy8CJpndQ==
core-snes9x sha512-JTe9Rv9eOuCkgkG4ILwuCZUqNcVI3m9ju1NHTTjridUlFgJSqL4DUqF/vLKN9olCpsqlJFfcCayAOoikJxefwA==
core-genesis_plus_gx sha512-D1e2XA2CPRAjfr0JurpXJgR9dePxl/xHtaE8v1T9BqD9A3DLfobIFWsWU9jCFS4NfUxCvcLdTYdY/We3QzvcTw==
core-melonds sha512-IjsEBNLPPbqU2GSeWEoEkOgAonK3JEyzvoYR3ucgOXu6InzDNdfuA5kP/mMh3d6DwCUbOwfnqGZuZXMTyNE2wA==
core-mupen64plus_next sha512-HnnEXbOEpYxD7f2wUJQLxWUpEB0bT2kC56u5s7PLyj/xNI5ckQKka5+ay1QhU2fOv2BuPRwjjhlzmVJmk5e3hw==
core-pcsx_rearmed sha512-mMbl/NszCryFI15X5QniOqLNL7YGZ6tLP24gr5y1q2ekFOIbtc39BcVTMDEwRndNGovh2nPoCcMjB+W3fgQCog==
"

if [ -f "$DEST/.version" ] && [ "$(cat "$DEST/.version")" = "$EJS_VERSION-r$LAYOUT_REV" ] && [ -f "$DEST/data/emulator.min.js" ]; then
  echo "EmulatorJS $EJS_VERSION already present in $DEST"
  exit 0
fi

for tool in curl tar openssl; do
  command -v "$tool" >/dev/null 2>&1 || { echo "missing required tool: $tool" >&2; exit 1; }
done

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT INT TERM
mkdir -p "$WORK/out/data/cores/reports"

echo "$PACKAGES" | while read -r pkg integrity; do
  [ -n "$pkg" ] || continue
  name="${pkg#core-}"
  [ "$pkg" = "emulatorjs" ] && name="emulatorjs"
  tgz="$WORK/$pkg.tgz"
  url="$REGISTRY/@emulatorjs/$pkg/-/$pkg-$EJS_VERSION.tgz"
  echo "fetching $url"
  curl -fsSL --retry 3 -o "$tgz" "$url"
  actual="sha512-$(openssl dgst -sha512 -binary "$tgz" | openssl base64 -A)"
  if [ "$actual" != "$integrity" ]; then
    echo "integrity mismatch for $pkg: expected $integrity got $actual" >&2
    exit 1
  fi
  mkdir -p "$WORK/$pkg"
  tar -xzf "$tgz" -C "$WORK/$pkg"
  if [ "$pkg" = "emulatorjs" ]; then
    cp -R "$WORK/$pkg/package/data/." "$WORK/out/data/"
    cp "$WORK/$pkg/package/LICENSE" "$WORK/out/LICENSE"
  else
    cp "$WORK/$pkg/package/"*.data "$WORK/out/data/cores/"
    cp "$WORK/$pkg/package/reports/"*.json "$WORK/out/data/cores/reports/" 2>/dev/null || true
  fi
done

# The npm package ships unminified sources only. loader.js first tries data/emulator.min.js and
# emulator.min.css; build them by concatenating the sources in the exact order loader.js would
# load them one by one (classic scripts share one global scope, so this is equivalent).
D="$WORK/out/data"
: > "$D/emulator.min.js"
for f in emulator.js nipplejs.js shaders.js storage.js gamepad.js GameManager.js socket.io.min.js compression.js; do
  [ -f "$D/src/$f" ] || { echo "missing $D/src/$f" >&2; exit 1; }
  # drop sourceMappingURL comments: the referenced .map files are not shipped (browsers would 404)
  grep -v '^//# sourceMappingURL=' "$D/src/$f" >> "$D/emulator.min.js" || true
  printf '\n;\n' >> "$D/emulator.min.js"
done
cp "$D/emulator.css" "$D/emulator.min.css"

grep -q "\"version\": \"$EJS_VERSION\"" "$D/version.json" || { echo "unexpected version.json" >&2; exit 1; }
for core in mgba gambatte fceumm snes9x genesis_plus_gx; do
  [ -f "$D/cores/$core-wasm.data" ] || { echo "missing core $core" >&2; exit 1; }
done

echo "$EJS_VERSION-r$LAYOUT_REV" > "$WORK/out/.version"
rm -rf "$DEST"
mkdir -p "$(dirname "$DEST")"
mv "$WORK/out" "$DEST"
echo "EmulatorJS $EJS_VERSION installed in $DEST ($(du -sh "$DEST" | cut -f1))"
