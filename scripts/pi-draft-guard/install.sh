#!/usr/bin/env bash
# Install the Pi-side stopgap that keeps Pane from sending a half-typed Pi draft.
# Copies pane-draft-guard.ts into Pi's extensions folder. New Pi tabs load it; open tabs need /reload.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dest="${PI_EXTENSIONS_DIR:-$HOME/.pi/agent/extensions}"
mkdir -p "$dest"
cp "$here/pane-draft-guard.ts" "$dest/pane-draft-guard.ts"
echo "Installed $dest/pane-draft-guard.ts. Run /reload in Pi tabs that are already open."
