#!/usr/bin/env bash
# Prints SEED_COMMIT for deploy: the commitment to batch 0's seed, derived from your master seed file.
set -euo pipefail
MASTER="$(tr -d '[:space:]' < "${1:-seed-mainnet.txt}")"
S0=$(cast keccak "$(cast abi-encode 'f(bytes32,uint256)' "$MASTER" 0)")
cast keccak "$(cast abi-encode 'f(bytes32)' "$S0")"
