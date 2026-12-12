#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Building optimized Soroban WASM contracts..."
stellar contract build

echo "==> Running Node.js Testnet deployer..."
node "$ROOT_DIR/scripts/deploy-testnet.mjs"
