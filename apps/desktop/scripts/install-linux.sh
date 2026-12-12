#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN_DIR="$HOME/.local/bin"
APP_DIR="$HOME/.local/share/applications"
ICON_ROOT="$HOME/.local/share/icons/hicolor"
# App-local runtime directory: the transcription libraries and the binary that
# loads them live here.
LIB_DIR="$HOME/.local/lib/Soundify"

cd "$ROOT"

echo "Building Soundify (embedded frontend)…"
# Use the Tauri CLI: a plain `cargo build --release` keeps the dev URL and
# leaves the webview pointing at localhost:1420.
npm run tauri -- build --no-bundle

# The CrispASR transcription runtime is linked into the binary, but its shared
# objects are built next to the sources and are not next to the executable.
# Ship them in an app-local directory and start the app through a wrapper that
# puts that directory on LD_LIBRARY_PATH.
CRISP_LIB="$(find src-tauri/target/release/build -path '*/out/crispasr-build/src/libcrispasr.so' -print -quit 2>/dev/null || true)"
if [ -z "$CRISP_LIB" ]; then
  echo "error: the CrispASR transcription runtime was not built." >&2
  echo "       Expected src-tauri/target/release/build/*/out/crispasr-build/src/libcrispasr.so" >&2
  echo "       Rebuild with: cd apps/desktop && npm run tauri -- build --no-bundle" >&2
  exit 1
fi
CRISP_BUILD_DIR="$(dirname "$(dirname "$CRISP_LIB")")"

shopt -s nullglob

CRISP_LIBS=("$CRISP_BUILD_DIR"/src/libcrispasr.so*)
GGML_LIBS=("$CRISP_BUILD_DIR"/ggml/src/libggml*.so*)
if [ "${#CRISP_LIBS[@]}" -eq 0 ] || [ "${#GGML_LIBS[@]}" -eq 0 ]; then
  echo "error: the CrispASR runtime libraries are incomplete in $CRISP_BUILD_DIR." >&2
  echo "       Expected libcrispasr.so* in src/ and libggml*.so* in ggml/src/." >&2
  echo "       Rebuild with: cd apps/desktop && npm run tauri -- build --no-bundle" >&2
  exit 1
fi

# cp -a keeps the symlink chain (libfoo.so -> libfoo.so.1 -> libfoo.so.1.0.0)
# intact, which the loader needs to resolve the SONAME.
mkdir -p "$LIB_DIR"
cp -a "${CRISP_LIBS[@]}" "$LIB_DIR/"
cp -a "${GGML_LIBS[@]}" "$LIB_DIR/"

# The binary itself lives in the runtime directory, so the wrapper finds the
# libraries next to it.
install -Dm755 src-tauri/target/release/soundify-desktop "$LIB_DIR/soundify-desktop.bin"

cat >"$BIN_DIR/soundify-desktop" <<'WRAPPER'
#!/usr/bin/env bash
# Soundify desktop launcher.
#
# The CrispASR transcription runtime lives in the directory below, so it is
# only found when that directory is on LD_LIBRARY_PATH.
set -euo pipefail
LIB_DIR="$HOME/.local/lib/Soundify"
export LD_LIBRARY_PATH="$LIB_DIR${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "$LIB_DIR/soundify-desktop.bin" "$@"
WRAPPER
chmod 755 "$BIN_DIR/soundify-desktop"

# Tauri's asset:// protocol uses a GStreamer plugin. A --no-bundle binary is
# not marked as packaged, so install the plugin where the app can find it.
GST_PLUGIN=$(find "$HOME/.cache/tauri/gstreamer-1.0" -name libgsttauriasset.so 2>/dev/null | head -n 1 || true)
if [ -n "$GST_PLUGIN" ]; then
  install -Dm755 "$GST_PLUGIN" "$LIB_DIR/gstreamer-1.0/libgsttauriasset.so"
fi
install -Dm644 src-tauri/icons/32x32.png "$ICON_ROOT/32x32/apps/com.soundify.desktop.png"
install -Dm644 src-tauri/icons/128x128.png "$ICON_ROOT/128x128/apps/com.soundify.desktop.png"
install -Dm644 src-tauri/icons/128x128@2x.png "$ICON_ROOT/256x256/apps/com.soundify.desktop.png"

sed "s|^Exec=.*|Exec=$BIN_DIR/soundify-desktop|" \
  packaging/com.soundify.desktop > "$APP_DIR/com.soundify.desktop"

update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
gtk-update-icon-cache -f -t "$ICON_ROOT" >/dev/null 2>&1 || true

echo "Installed the launcher to $BIN_DIR/soundify-desktop"
echo "Installed the app and its runtime libraries to $LIB_DIR"
echo "Soundify should now appear in the app launcher with its icon."
