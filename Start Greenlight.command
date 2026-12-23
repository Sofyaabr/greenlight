#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then echo "Greenlight needs Node.js to run on this Mac. Get it from https://nodejs.org, then open this again."; read -r -p "Press Return to close."; exit 1; fi
node start.mjs
