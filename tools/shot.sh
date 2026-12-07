#!/bin/bash
# Screenshot the game in headless Chrome. Usage: bash tools/shot.sh <name> <tab> "<js after start>" [ms]
# Writes tools/out/<name>.png and prints uncaught script errors and console.error output. Run from the repo root.
name="$1"; tab="${2:-map}"; extra="$3"; wait="${4:-4000}"
R="$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))"
mkdir -p "$R/tools/out"
node "$R/tools/shot-page.js" "$R" "$tab" "$extra" "$R/tools/out/$name.html" || exit 1
CH="/c/Program Files/Google/Chrome/Application/chrome.exe"
"$CH" --headless=new --disable-gpu --allow-file-access-from-files --hide-scrollbars --window-size=500,900 --virtual-time-budget=$wait --screenshot="$R/tools/out/$name.png" "file:///$R/tools/out/$name.html" >/dev/null 2>&1
"$CH" --headless=new --disable-gpu --allow-file-access-from-files --window-size=500,900 --virtual-time-budget=$wait --dump-dom "file:///$R/tools/out/$name.html" 2>/dev/null | grep -o 'data-err="[^"]*"' | head -3
echo "wrote tools/out/$name.png"
