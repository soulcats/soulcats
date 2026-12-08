# Soul Cats contracts

Two contracts on Elysium (Hyperliquid L2, gas in HYPE):

- **`SoulCats`**: ERC-721 + ERC-2981. 3,333 supply, 0.25 HYPE, max 5 per tx. 80% of each mint goes to the Bowl and 20% to the build fund. A 5% royalty is paid to the Bowl. Traits come from `traitSeed(id)`, which only exists after the reveal.
- **`Bowl`**: compute treasury. Takes HYPE from mints, royalties and the Safe, which forwards $SOULCATS fees claimed on Montra. Each epoch, at least 55 minutes apart, the keeper posts an allowance root and pays one capped budget (default max 5% of balance) to the compute wallet. Changing the keeper or compute wallet waits 2 days. Migration waits 7 days.

### Quantum lock

Any owner can lock a cat to a **cat phrase** from the Awaken page. While locked, `transferFrom`, `safeTransferFrom` and marketplaces can't move it. Only `quantumTransfer` can, and it needs **both** the owner's wallet and a fresh Winternitz one-time signature (WOTS, w=16, 67 chains over keccak256, `src/Wots.sol`) from the phrase. `quantumUnlock` turns it back into a normal NFT.

- Security of the signature rests only on keccak256 preimage resistance, so a quantum computer that forges ECDSA still can't move a locked cat.
- Each signature spends a one-time key: `pqNonce(id)` bumps after every use and is mixed into the key tag. The app derives every key from the phrase, so the owner only ever keeps the phrase.
- Messages bind chain id, contract, token, nonce, action, destination and the next key, so a signature can't be replayed or redirected.
- Lose the phrase and a locked cat can never move again (its agent still works). The app makes you type it back before locking.
- Gas: the check walks ~500 keccak steps and a signature is 2,144 bytes of calldata. `forge test --mt Gas -vv` prints the real cost.
- `app/public/pq.js` is the byte-for-byte JS twin; `test_MatchesJsVector` pins the two together.

Both contracts are owned by your Safe from deployment. The deployer wallet only pays gas.

> Not audited. Get an outside review before mainnet.

## 1. Install (on your Mac)

```bash
curl -L https://foundry.paradigm.xyz | bash && foundryup
cd ~/dev/soulcats/contracts            # wherever you unzipped this
git init
forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts
```

## 2. Test

```bash
forge build
forge test -vv
```

The sell-out tests mint all 3,333, so they take a few seconds.

## 3. Make the seed commit

```bash
cast keccak "$(openssl rand -hex 32)" > seed.txt      # the master seed; back it up offline
./scripts/commit.sh seed.txt                          # -> SEED_COMMIT (commitment to batch 0's seed)
```

Cats are revealed in rolling batches, seconds after they're minted. Batch n uses seed `keccak256(abi.encode(master, n))`; every reveal publishes that seed and commits to the next one. Each batch's seed is mixed with the hash of the block that closed the batch, a block that didn't exist yet when its cats were minted, so nobody (you included) can know a cat's traits before minting it, and revealed cats say nothing about later ids.

## 4. Deploy to Elysium testnet (chain 99801)

```bash
cp .env.example .env    # fill it in; ELYSIUM_RPC_URL can be https://testnet-rpc.elysium.kinetiq.xyz for testnet
source .env
forge script script/Deploy.s.sol --rpc-url "$ELYSIUM_RPC_URL" --private-key "$DEPLOYER_KEY" --broadcast
```

To verify, use the explorer's Verify contract page (https://elysium.kinetiq.xyz/testnet-explorer/verify-contract). Run `forge flatten src/SoulCats.sol` if it asks for a single file.

## 5. Run it (the Safe)

| Action | Call |
| --- | --- |
| Open mint | `SoulCats.setMintOpen(true)` |
| End mint early | `SoulCats.endMint()` |
| Reveal now (by hand) | `SoulCats.scheduleReveal()`, then the revealer runs `scripts/reveal.sh` |
| Rotate the reveal bot | `SoulCats.setRevealer(addr)` |
| Pause payouts | `Bowl.setPaused(true)` |
| Change keeper | `Bowl.proposeKeeper(addr)`, then `executeKeeper()` 2 days later |
| Freeze metadata | `SoulCats.freezeMetadata()` |

## 6. Reveal

The app's worker reveals automatically: a few seconds after any mint it calls `scheduleReveal()`, waits one block, then `reveal(seed_n, commit(seed_n+1))`. It needs `REVEALER_PRIVATE_KEY` and `REVEAL_MASTER` (the master seed).

To reveal by hand at any time (e.g. the worker is down):

```bash
set -a; source .env.mainnet; set +a
SOULCATS=0xYourSoulCatsAddress ./scripts/reveal.sh
```

A closed batch must be revealed within ~256 blocks (~25s on Elysium). If that's missed, the batch can be closed again and re-revealed; that's the one way a revealer could re-roll a batch, so run the bot and keep its key safe.

## Off-chain pieces (Phase 2)

- The site's generator must roll traits from `traitSeed(id)` instead of the id alone. Before the reveal, show an unrevealed cat.
- The keeper builds allowances with OpenZeppelin's StandardMerkleTree (`["uint256","uint256"]` = tokenId, amount). `Bowl.verifyAllowance` checks them.
