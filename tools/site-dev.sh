#!/usr/bin/env bash
# Local preview: builds the site offline into out/site/desk-pet and serves it as on Pages.
set -euo pipefail
cd "$(dirname "$0")/.."
node tools/site-build.mjs out/site/desk-pet --offline
echo "http://localhost:8765/desk-pet/"
exec python3 -m http.server 8765 -d out/site
