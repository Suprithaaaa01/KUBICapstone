#!/usr/bin/env bash
# One command for a local demo: practice chain, a fresh loan, then the website.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$HOME/.local/node/bin:$HOME/.foundry/bin:$PATH"
bash "$ROOT/scripts/chain.sh"
cd "$ROOT/web"
if curl -sf -o /dev/null http://127.0.0.1:3000; then
  echo "Website already running at http://localhost:3000"
  exit 0
fi
echo "Open http://localhost:3000"
exec npm run dev
