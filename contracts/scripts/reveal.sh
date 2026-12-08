#!/usr/bin/env bash
# Manual reveal: opens the box for every minted cat that isn't revealed yet. Safe to run any time.
# The worker does the same thing automatically a few seconds after each mint; use this if it's down.
#
#   set -a; source .env.mainnet; set +a
#   SOULCATS=0x... ./scripts/reveal.sh            (reads the master seed from seed-mainnet.txt)
#
# Batch n's seed is keccak256(abi.encode(master, n)); the contract holds the commitment to the next one.
set -euo pipefail
: "${SOULCATS:?set SOULCATS to the SoulCats address}"
RPC="${ELYSIUM_RPC_URL:?}"
MASTER="$(tr -d '[:space:]' < "${SEED_FILE:-seed-mainnet.txt}")"
seed_n() { cast keccak "$(cast abi-encode 'f(bytes32,uint256)' "$MASTER" "$1")"; }
commit_of() { cast keccak "$(cast abi-encode 'f(bytes32)' "$1")"; }

MINTED=$(cast call "$SOULCATS" "totalMinted()(uint256)" --rpc-url "$RPC")
UPTO=$(cast call "$SOULCATS" "revealedUpTo()(uint256)" --rpc-url "$RPC")
PB=$(cast call "$SOULCATS" "pendingBlock()(uint256)" --rpc-url "$RPC")
echo "minted $MINTED · revealed up to $UPTO · pending block $PB"

# On Elysium (Arbitrum Orbit) the contract's block.number is the parent chain's block number, so don't compare it
# with `cast block-number`. Close a batch if none is pending, then simulate reveal() until it stops saying "not ready".
REVEALER_ADDR=$(cast wallet address --private-key "$REVEALER_KEY")
if [ "$PB" = "0" ]; then
  [ "$MINTED" -le "$UPTO" ] && { echo "Nothing to reveal."; exit 0; }
  cast send "$SOULCATS" "scheduleReveal()" --private-key "$REVEALER_KEY" --rpc-url "$RPC" --gas-limit 150000 >/dev/null
  echo "batch closed"
fi

N=$(cast call "$SOULCATS" "batchCount()(uint256)" --rpc-url "$RPC")
SEED=$(seed_n "$N")
[ "$(commit_of "$SEED")" = "$(cast call "$SOULCATS" "seedCommit()(bytes32)" --rpc-url "$RPC")" ] || { echo "Seed file doesn't match the on-chain commitment. Stop."; exit 1; }
NEXT=$(commit_of "$(seed_n $((N + 1)))")
for i in $(seq 1 120); do
  OUT=$(cast call "$SOULCATS" "reveal(bytes32,bytes32)" "$SEED" "$NEXT" --from "$REVEALER_ADDR" --rpc-url "$RPC" 2>&1) && break
  case "$OUT" in
    *RevealNotReady*|*0x350e7b68*) sleep 1 ;;
    *RevealExpired*|*0x9a73e7fe*) echo "window passed; closing the batch again"; cast send "$SOULCATS" "scheduleReveal()" --private-key "$REVEALER_KEY" --rpc-url "$RPC" --gas-limit 150000 >/dev/null ;;
    *) echo "$OUT"; exit 1 ;;
  esac
done
cast send "$SOULCATS" "reveal(bytes32,bytes32)" "$SEED" "$NEXT" --private-key "$REVEALER_KEY" --rpc-url "$RPC" --gas-limit 300000 >/dev/null
echo "revealed batch $N · now up to $(cast call "$SOULCATS" "revealedUpTo()(uint256)" --rpc-url "$RPC")"
