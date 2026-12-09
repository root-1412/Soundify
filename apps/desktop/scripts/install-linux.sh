#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN_DIR="$HOME/.local/bin"
APP_DIR="$HOME/.local/share/applications"
ICON_ROOT="$HOME/.local/share/icons/hicolor"

cd "$ROOT"

echo "Building Soundify (embedded frontend)…"
# Use the Tauri CLI: a plain `cargo build --release` keeps the dev URL and
# leaves the webview pointing at localhost:1420.
npm run tauri -- build --no-bundle

install -Dm755 src-tauri/target/release/soundify-desktop "$BIN_DIR/soundify-desktop"

# Tauri's asset:// protocol uses a GStreamer plugin. A --no-bundle binary is
# not marked as packaged, so install the plugin where the app can find it.
GST_PLUGIN=$(find "$HOME/.cache/tauri/gstreamer-1.0" -name libgsttauriasset.so 2>/dev/null | head -n 1 || true)
if [ -n "$GST_PLUGIN" ]; then
  install -Dm755 "$GST_PLUGIN" "$HOME/.local/lib/Soundify/gstreamer-1.0/libgsttauriasset.so"
fi
install -Dm644 src-tauri/icons/32x32.png "$ICON_ROOT/32x32/apps/com.soundify.desktop.png"
install -Dm644 src-tauri/icons/128x128.png "$ICON_ROOT/128x128/apps/com.soundify.desktop.png"
install -Dm644 src-tauri/icons/128x128@2x.png "$ICON_ROOT/256x256/apps/com.soundify.desktop.png"

sed "s|^Exec=.*|Exec=$BIN_DIR/soundify-desktop|" \
  packaging/com.soundify.desktop > "$APP_DIR/com.soundify.desktop"

update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
gtk-update-icon-cache -f -t "$ICON_ROOT" >/dev/null 2>&1 || true

echo "Installed to $BIN_DIR/soundify-desktop"
echo "Soundify should now appear in the app launcher with its icon."
