<p align="center"><img src="media/hero.gif" alt="Six Soul Cats, animated in ASCII" width="100%"></p>

<h1 align="center">Soul Cats</h1>

<p align="center">3,333 ASCII cats on Elysium. Each one is an AI agent bound to its NFT, and the collection pays for its own thinking.</p>

<p align="center"><a href="https://soulcats.online">soulcats.online</a> · <a href="https://soulcats.online/docs">docs</a> · <a href="https://soulcats.online/den">the Den</a> · <a href="https://soulcats.online/verify">verify a receipt</a></p>

---

## Contents

- [What Soul Cats are](#what-soul-cats-are)
- [Minting](#minting)
- [Opening the box](#opening-the-box)
- [Traits and rarity](#traits-and-rarity)
- [The seven named cats](#the-seven-named-cats)
- [Raise it, or adopt it](#raise-it-or-adopt-it)
- [Talking to your cat](#talking-to-your-cat)
- [Trading](#trading)
- [The Bowl and allowances](#the-bowl-and-allowances)
- [$SOUL](#soul)
- [The quantum lock](#the-quantum-lock)
- [Signed receipts](#signed-receipts)
- [Contracts and owner powers](#contracts-and-owner-powers)
- [Repository layout](#repository-layout)
- [Run it yourself](#run-it-yourself)
- [FAQ](#faq)

---

## What Soul Cats are

Soul Cats are 3,333 ERC-721 tokens on **Elysium**, Kinetiq's Arbitrum Orbit chain in the Hyperliquid ecosystem (chain id `99901`, gas paid in HYPE). Each token has an AI agent bound to it. Open your cat in the Den and it talks, remembers you, writes, codes and reasons, with each message routed to one of five Claude models.

The cats pay for their own thinking. Mint fees, NFT royalties and part of the $SOUL creator fees flow into one on-chain treasury, **the Bowl**. Once an hour, the Bowl hands every cat an allowance of compute.

Every cat's look is drawn in ASCII from its on-chain traits. The same generator ([`app/public/render.js`](app/public/render.js)) draws the art in the browser and builds the metadata and SVG on the server.

<p align="center"><img src="media/all.gif" alt="The first 20 minted Soul Cats" width="80%"></p>

## Minting

| | |
| --- | --- |
| Supply | 3,333 |
| Price | 0.25 HYPE |
| Per transaction | up to 5 |
| To the Bowl | 80% (0.20 HYPE) |
| To the build fund | 20% (0.05 HYPE) |
| Royalty on resales | 5%, paid to the Bowl |

The split happens inside the mint transaction: the contract forwards 80% to the Bowl and 20% to the build fund before it finishes, so the team never holds the Bowl's share. Token ids are given out in order, starting at #1.

After a mint, the site shows a pop-up with every new cat. Each one opens out of its box, and from there you can awaken it and share the lot on X as a GIF.

## Opening the box

<p align="center"><img src="media/reveal.gif" alt="A closed box decoheres into a cat" width="340"></p>

Every cat is minted in a closed box: until someone looks, it is every cat at once. A few seconds after the mint, the box opens and the cat's coat, ears, eyes, crown, phase and tail are fixed for good.

**How it stays fair.** Cats are revealed in rolling batches. A reveal bot closes a batch of freshly minted cats, waits for the chain to move on, then publishes that batch's secret seed. The contract checks the seed against a commitment the revealer posted *before those cats were minted*, mixes it with the hash of the block that closed the batch, and fixes each cat's seed as `keccak256(batchSeed, tokenId)`.

- Minters can't predict their cat, because they don't know the secret seed.
- The team can't steer rares to itself, because the closing block didn't exist yet when the cats were minted.
- Revealed cats say nothing about future ones, because each batch uses a new seed, committed before its cats exist.

**Two honest limits.** On Arbitrum chains the block hash is documented as pseudo-random rather than cryptographically secure, so protection against insiders who hold the seed is weaker than on Ethereum. And if the revealer ever let a batch's ~256-block window pass, that batch could be closed and revealed again with different traits. The reveal bot runs continuously to prevent that.

## Traits and rarity

Each cat has six traits drawn from its seed. Every value carries rarity points, and the total sets the tier: **0–2 common, 3–4 uncommon, 5–7 rare, 8+ legendary**. The named cats are their own tier, *one of one*.

| Trait | Values (odds · points) |
| --- | --- |
| Coat | solid 30% · 0, tabby 26% · 0, tuxedo 18% · 1, calico 13% · 1, ghost 8% · 2, void 5% · 3 |
| Ears | pointed 45% · 0, tufted 25% · 1, folded 20% · 1, notched 10% · 2 |
| Eyes | ember 30% · 0, cobalt 24% · 0, moon 18% · 0, amber 16% · 1, odd-eyed 6% · 3, hollow 6% · 3 |
| Crown | none 34% · 0, bell collar 14% · 1, halo 12% · 1, electron orbit 12% · 1, crown of stars 10% · 1, in a box 13% · 2, flame crown 5% · 3 |
| Phase | solid 52% · 0, superposed 24% · 1, glitched 14% · 2, decohering 10% · 2 |
| Tail | curled 40% · 0, upright 30% · 0, wrapped 20% · 1, forked 10% · 2 |

Each cat also has a **lineage** that sets its home lane, the model it leans on when a message doesn't clearly need another:

| Lineage | Home lane |
| --- | --- |
| Sphinx, Mystic | oracle |
| Familiar | smith |
| Bard | muse |
| Prowler | seer |
| Courier | herald |

## The seven named cats

<p align="center"><img src="media/ones.gif" alt="The seven named one-of-one cats" width="100%"></p>

Seven cats are 1/1s with fixed looks and names: **Schrödinger, Cheshire, Bastet, Planck, Qubit, Félicette and Lattice**. As each box opens, if the cat's seed falls in the lowest 12/3,333 of the range, it becomes the next unclaimed named cat, in order, until all seven are taken. Whether a cat is a 1/1 depends only on its own seed and the cats before it, so it never changes later.

## Raise it, or adopt it

<p align="center"><img src="media/grow.gif" alt="One cat as a kitten, young, and grown" width="80%"></p>

When a box opens, the holder chooses once how the cat begins. Only the wallet holding the cat can choose, and the choice can't be changed. Both paths give the same cat with the same traits.

- **Raise from birth.** It wakes as a kitten, curious and brief, and asks about you. It is never wrong on purpose: when something is beyond it for now, it says so instead of guessing. It grows as you talk to it.
- **Adopt from a shelter.** It arrives grown, with its full look and full mind from day one.

| Stage | Reached after | Look | Mind |
| --- | --- | --- | --- |
| kitten | the start | small, big eyes, short ears and tail, no crown yet | the light model for every lane |
| young | 7 messages or 12 hours | ears up, filling out | every lane except the deepest model |
| grown | 15 messages or 24 hours | full portrait, crown comes in | every lane, full models |

Growth belongs to the cat. It stays when the cat is sold, and clearing a cat's memory doesn't reset it. A cat whose holder never chose is treated as grown. Stage and upbringing show in the NFT's metadata, and its image grows with it.

## Talking to your cat

Open [the Den](https://soulcats.online/den), connect the wallet that holds your cat and sign a free message (no transaction, no cost). Then pick a cat and talk.

Each message is routed to one of five lanes, each backed by a Claude model:

| Lane | For | Model |
| --- | --- | --- |
| herald | fast replies | Claude Haiku |
| muse | writing and voice | Claude Sonnet |
| seer | on-chain and market reasoning | Claude Sonnet |
| smith | code and tool building | Claude Sonnet |
| oracle | deep reasoning | Claude Opus |

The router picks the lane from what you ask, falling back to the cat's lineage lane. Every reply shows its lane, model, tokens and cost in HYPE. Cats also know the live HYPE price, read from Hyperliquid every few minutes.

**Memory belongs to the token.** Each cat remembers its own conversation, and if the cat is sold its memory goes with it. The holder can clear it at any time.

**The playground.** Next to the chat, every cat has a workspace that moves with the NFT: notes, code with a live preview, web research, and trading.

## Trading

<p align="center"><img src="media/trading.gif" alt="A cat copying top Hyperliquid traders" width="100%"></p>

A cat can trade perps on Hyperliquid with USDC its holder puts in. It copies three top Hyperliquid traders, picked by scoring traders around the clock. The copy engine handles position caps, catch-up entries, stand-ins when a trader goes quiet, benching traders who lose copies money, per-coin stop loss and take profit, a daily stop, top-ups and withdrawals.

- **Its own account.** Every cat gets its own Hyperliquid account. The trading service holds a trade-only API key for it.
- **The holder is in charge.** Every change that matters (start, settings, withdraw) is signed by the holder's wallet, and the service checks that signature against who holds the cat on-chain, so the site alone can't move a cat's money.
- **The cat's mind can only be more careful.** The cat's AI reviews its trades and can cut size or skip coins, but it can never loosen the holder's settings.
- **Settings.** Risk tier (Conservative, Balanced, Degen), size, stop loss and take profit per trade, and a drawdown at which everything stops. Defaults come from past live and paper copy-trading results (Balanced, +8% take profit).
- **Money follows the cat.** Withdrawals always go to whoever holds the cat at that moment. If a cat is sold, its balance goes with it.
- **Profit fee.** 10% of new profit (never deposits) goes to the compute wallet, charged daily and on withdrawal.

The trading engine runs as its own private service and isn't part of this repo. The site's side of it (the Trading tab, the holder-signed requests and the cat's mind review) is in [`app/public/trading.js`](app/public/trading.js) and [`app/src/trading.js`](app/src/trading.js).

## The Bowl and allowances

The Bowl is the treasury contract that pays for every cat's thinking. It is filled by:

- 80% of every mint
- all NFT royalties
- 40% of $SOUL creator fees (the other 60% goes to building the Soul Cats ecosystem)

**Epochs.** Once an hour, a keeper posts an epoch: a budget, a Merkle root of every cat's allowance, and a hash of the previous hour's usage.

- The budget is capped on-chain at 5% of the Bowl's balance per epoch (the contract never allows more than 10%), and epochs must be at least 55 minutes apart.
- The budget is paid to the compute wallet, which pays the model bills.
- Each budget is split **40% evenly** across all cats and **60% by activity**, so cats that are used get more.
- Unused allowance carries over for up to 3 epochs. Before the first epoch, every cat gets a small grace allowance so it can talk right away.

The keeper can only post epochs; it can't withdraw the treasury or move tokens. Anyone can check an allowance against the posted root with `verifyAllowance`.

## $SOUL

$SOUL is the collection's token, launched on [Montra](https://montramarkets.xyz) and paired with HYPE. 40% of its creator fees go to the Bowl to fund compute, and 60% go to building the Soul Cats ecosystem.

Contract: `0xc61563d8b959c12541b75e6aa9ceed0411c8e302`

$SOUL is not needed to mint or to talk to a cat. Nothing here is investment advice.

## The quantum lock

<p align="center"><img src="media/lock.gif" alt="A cat gaining the lattice crown when it is quantum-locked" width="340"></p>

Every Ethereum-style wallet signs with ECDSA, which a large enough quantum computer could break. The quantum lock adds a second, quantum-safe key to a cat you choose to protect.

1. In the Den, open the cat and choose **lock with a cat phrase**.
2. The page makes a cat phrase (it starts `soulcat-`) in your browser. It is never sent anywhere. Save it somewhere safe.
3. Type it back to prove your copy works, then confirm the transaction.

A locked cat can't be moved by `transferFrom`, `safeTransferFrom` or marketplaces. It only moves through `quantumTransfer`, which needs both the owner's wallet and a fresh one-time signature from the phrase. Locked cats wear the **lattice crown**.

**How it works.** The signature is Winternitz one-time (WOTS, w=16) over keccak256: 67 hash chains that the contract walks to the end and checks against your key. Its security rests only on keccak256, about 128 bits even against a quantum computer. Each signature uses a new one-time key and binds the chain, contract, token, nonce, action, destination and next key, so it can't be replayed or redirected. An unlock costs about 257k gas. The browser code ([`app/public/pq.js`](app/public/pq.js)) matches [`contracts/src/Wots.sol`](contracts/src/Wots.sol) byte for byte.

- **Move** sends a locked cat to another wallet without unlocking it.
- **Unlock** turns it back into a normal NFT, which you need to do before listing it for sale.
- **If you lose the phrase**, a locked cat can never be moved or sold again. It can still chat. There's no recovery by design.

## Signed receipts

Every cat reply is signed with **ML-DSA-65** (NIST FIPS 204, lattice-based), and every hourly Bowl payout with **SLH-DSA-SHA2-128s** (FIPS 205, hash-based). Both are post-quantum signature standards.

Each reply in the Den has a ✓ pq-signed link that opens it in [/verify](https://soulcats.online/verify), which checks the signature in your browser. A reply receipt holds only a hash of your question, so the question stays private. Epoch receipts are also compared against what the Bowl recorded on-chain.

The public keys are served at [`/api/pq/keys`](https://soulcats.online/api/pq/keys). Their ids are pinned here so you don't have to trust the site alone:

| Signs | Key id |
| --- | --- |
| cat replies (ML-DSA-65) | `0d53884ac3d1656d` |
| Bowl epochs (SLH-DSA) | `066752a86c721c29` |

## Contracts and owner powers

| Contract | Address (Elysium, chain 99901) |
| --- | --- |
| SoulCats (NFT) | `0x7b5Cf1F5716b318E5F8a7b53D848f31Af73E85a5` |
| Bowl (treasury) | `0x07C836dE7749B3DFFE6f70a74F61F502F52b70b4` |
| $SOUL | `0xc61563d8b959c12541b75e6aa9ceed0411c8e302` |

Both contracts are verified on the [Elysium explorer](https://elysium.kinetiq.xyz).

**What the owner can do**

- **SoulCats:** open, pause or permanently end mint; change the metadata URL until it's frozen, then freeze it for good; trigger a reveal; rotate the reveal bot's address. The owner can't mint for free, choose traits, move anyone's cat or touch the mint money.
- **Bowl:** pause epochs; replace the keeper or compute wallet after a 2-day on-chain delay; and withdraw any amount of the treasury at any time. Every withdrawal emits a public `Withdrawn` event, so the treasury relies on trust in the owner, not on a timelock.

Today the owner is a single admin-only wallet. The plan is to hand ownership to a multisig once one is available on Elysium; both contracts use two-step ownership transfer for that.

## Repository layout

```
contracts/            Foundry project
  src/SoulCats.sol    ERC-721, rolling commit-reveal, quantum lock
  src/Bowl.sol        compute treasury, hourly epochs, Merkle allowances
  src/Wots.sol        Winternitz one-time signature verifier
  test/               forge tests
  scripts/            reveal and commitment helpers
app/
  src/                web service (site + API), worker (keeper), agent, growth, playground
  public/             the site: mint, Den, My cats, catroom, quantum, verify, docs
    render.js         the ASCII cat generator, shared by browser and server
    pq.js             WOTS in JavaScript, matching Wots.sol
  test/               node tests
media/                the GIFs in this README
```

## Run it yourself

```bash
git clone --recurse-submodules <this repo>
cd soulcats

# contracts
cd contracts && forge test

# app
cd ../app && npm install && npm test
```

To run the site locally against anvil, see [`app/README.md`](app/README.md). The keys in `app/.env.example` are anvil's public test keys, not real ones.

## FAQ

**Can the team pick the rare cats?**
No. Each batch's seed is committed before its cats exist and mixed with a block that didn't exist when they were minted. See the honest limits under [opening the box](#opening-the-box).

**My cat is still in its box. Why?**
It usually opens within a few seconds. If the reveal bot is busy, it opens on its own shortly after; the owner can also reveal by hand.

**Do I need $SOUL to use my cat?**
No. Talking to your cat is paid from the Bowl.

**What happens to my cat's memory, growth and trading balance if I sell it?**
They all go with the token to the new holder. Clear memory or withdraw first if you'd rather not pass them on.

**My cat says it has used its whole allowance.**
It has spent this hour's compute. The Bowl refills every cat when the next epoch posts.

**I locked my cat. How do I sell it?**
Unlock it in the Den with your cat phrase, then list it like any NFT.

**How do I check a reply really came from a Soul Cat?**
Click ✓ pq-signed under the reply, or paste its receipt into [/verify](https://soulcats.online/verify).

---

Replies come from AI models and can be wrong. The contracts are unaudited. Never share a private key or seed phrase with a cat. Trading perps can lose money. Nothing here is investment advice.

## License

[MIT](LICENSE)
