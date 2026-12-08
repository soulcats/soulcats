# Soul Cats app

Site + agent API (`web`) and the keeper (`worker`) for Soul Cats on Elysium: 3,333 AI cats, each bound to its NFT.

- **web**: serves the site, ERC-721 metadata (`/api/meta/:id`), SVG art, wallet sign-in, and chat. Every message is routed to a lane, sent to that lane's Claude model through the Anthropic API, and metered against the cat's allowance.
- **worker**: indexes who holds which cat, fetches the HYPE price, assigns traits after the reveal, and posts one Bowl epoch an hour (Merkle root of allowances + budget to the compute wallet).

Allowances: 40% of each epoch's budget is split evenly, 60% by the previous epoch's usage. Unused allowance carries over for 3 epochs. Before the first epoch, each cat gets a small grace allowance (`GRACE_ALLOWANCE_HYPE`).

## Run it locally (against anvil)

Needs Node 20 or newer (`node -v`), anvil running in another terminal, and the contracts deployed to it.

```bash
cd ~/dev/souls/app
npm install
cp .env.example .env          # the anvil addresses and keeper key are already filled in
open -e .env                  # paste your ANTHROPIC_API_KEY
npm run models                # checks each lane's model id with Anthropic
npm test
npm run dev                   # web + worker in one process, in-memory store
```

Open http://localhost:3000. To mint from the browser, add one of anvil's test accounts to a wallet (it's a public test key, so use a separate wallet profile and never send real funds to it). The site will offer to add the local network. Then mint, sign in, and talk to your cat on /awaken.

If you restart anvil, its chain resets: redeploy the contracts and open mint again.

## Deploy on Railway

1. Push this folder to a new GitHub repo.
2. In Railway: **New Project → Deploy from GitHub repo**. This first service is **web**.
   - Settings → Start command: `npm start`
   - Settings → Networking → Generate domain
3. **New → Database → PostgreSQL**.
4. **New → GitHub repo** (same repo) for the second service, **worker**.
   - Start command: `npm run worker`
   - No domain needed.
5. Variables (Project → Shared variables, used by both services):

| Variable | Value |
| --- | --- |
| `CHAIN_ID` | `99801` (testnet) or `99901` (mainnet) |
| `RPC_URL` | your Alchemy Elysium URL |
| `PUBLIC_RPC_URL` | `https://testnet-rpc.elysium.kinetiq.xyz` or `https://rpc.elysium.kinetiq.xyz` |
| `QCATS_ADDRESS`, `BOWL_ADDRESS` | from the deploy |
| `DEPLOY_BLOCK` | block the Soul Cats contract was deployed in |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `SITE_URL` | `https://<your web domain>` |
| `SESSION_SECRET` | output of `openssl rand -hex 32` |
| `ANTHROPIC_API_KEY` | your key from console.anthropic.com |
| `PQ_SIGNING_SEED` | output of `openssl rand -hex 32`; keep it secret and backed up (it signs replies and epochs) |

   On the **worker only**, also set `KEEPER_PRIVATE_KEY` (the keeper wallet's key; it needs a little HYPE for gas).

6. Deploy the contracts with `BASE_URI=https://<your web domain>/api/meta/` so marketplaces read metadata from here.

## Notes

- Lanes: herald runs on Claude Haiku 5.5, muse, seer and smith on Sonnet 5.5, oracle on Opus 5.5. `npm run models` checks the ids. If a model id is rejected at runtime, the request falls back to `FALLBACK_MODEL` (Sonnet 5.5). Cost per message comes from the token counts and the price table in `src/router.js`.
- The keeper only posts epochs. Converting the compute wallet's HYPE to pay your Anthropic bill is manual for now.
- **Post-quantum receipts.** With `PQ_SIGNING_SEED` set, every cat reply is signed with ML-DSA-65 (FIPS 204) and every posted epoch with SLH-DSA-SHA2-128s (FIPS 205), using `@noble/post-quantum`. Awaken shows a "✓ pq-signed" link on each reply. `/verify` checks a receipt in the browser and compares epochs with the Bowl on-chain. Public keys: `/api/pq/keys`. Pinned key ids (if `/api/pq/keys` ever shows different ones, the key was rotated or something is wrong):
  - replies (ML-DSA-65): `0d53884ac3d1656d`
  - epochs (SLH-DSA-SHA2-128s): `066752a86c721c29`
- **Quantum lock.** Owners can lock a cat to a cat phrase from Awaken (hash-based WOTS signatures checked on-chain, see the contracts README). `public/pq.js` holds the browser side.
- Chat history is stored per token and moves with it. Holders can clear it from the console.
