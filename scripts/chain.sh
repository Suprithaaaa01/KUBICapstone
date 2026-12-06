#!/usr/bin/env bash
# Starts the practice chain if needed, deploys the demo loan, writes the address file the website reads.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$HOME/.foundry/bin:$PATH"
KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80

if ! curl -sf http://127.0.0.1:8545 -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' | grep -q '0x7a69'; then
  nohup anvil --host 127.0.0.1 --port 8545 >"$ROOT/.anvil.log" 2>&1 &
  disown || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if curl -sf http://127.0.0.1:8545 -H 'content-type: application/json' \
      -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' | grep -q '0x7a69'; then
      break
    fi
    sleep 0.3
  done
fi

mkdir -p "$ROOT/web/public"
cd "$ROOT/contracts"
forge script script/DeployDemo.s.sol --rpc-url http://127.0.0.1:8545 --private-key "$KEY" --broadcast >"$ROOT/.deploy.log"

python3 - "$ROOT/.deploy.log" "$ROOT/web/public/addresses.json" <<'PY'
import json, sys
text = open(sys.argv[1]).read().splitlines()
found = {}
for line in text:
    parts = line.strip().split()
    if len(parts) == 2 and parts[0] in {"USDC", "LOAN", "ID"}:
        found[parts[0]] = parts[1]
for label in ("USDC", "LOAN", "ID"):
    if label not in found:
        raise SystemExit(f"missing {label} in deploy log")
payload = {"usdc": found["USDC"], "loan": found["LOAN"], "id": int(found["ID"])}
open(sys.argv[2], "w").write(json.dumps(payload, indent=2) + "\n")
print(json.dumps(payload))
PY
