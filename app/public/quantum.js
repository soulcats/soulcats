// The post-quantum page: looping ASCII explainers and a live WOTS demo using the site's real pq.js.
import { $, esc, api, fillStatus } from "/core.js";
import { keccak256, utf8, toHex, digits, publicKey, sign, recover, newSeed } from "/pq.js";

const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const span = (cls, s) => `<span class="${cls}">${esc(s)}</span>`;

// faint lattice behind some sections
for (const el of document.querySelectorAll(".lattice")) {
  const rows = 70, cols = 240, L = [];
  for (let y = 0; y < rows; y++) L.push(Array.from({ length: cols }, (_, x) => (y % 3 === 0 ? (x % 6 === 0 ? "+" : "-") : x % 6 === 0 ? "|" : " ")).join(""));
  el.textContent = L.join("\n");
}

// ------------------------------------------------------------------ hero: a qubit storm breaks ECDSA, not the hash lock
function heroFrame(t) {
  const ph = (t / 9) % 1, storm = ph > 0.18 && ph < 0.8, broke = ph > 0.45;
  const q = (i) => (Math.sin(t * 3 + i * 1.7) > 0.2 ? "1" : "0");
  const qs = (n, o) => Array.from({ length: n }, (_, i) => ((i + Math.floor(t * 4)) % 3 ? " " : q(i + o))).join("");
  const L = [];
  L.push(span("cb", storm ? `  ${qs(14, 0)}   ${qs(14, 9)}` : ""));
  L.push(span("cb", storm ? `   ${qs(13, 3)}   ${qs(13, 5)}` : ""));
  L.push("");
  L.push(`   ${span("fg", "ECDSA lock")}          ${span("fg", "quantum lock")}`);
  L.push(broke ? `     ${span("pm", ".-/ \\-.")}            ${span("cb", ".-----.")}` : `     .-----.            ${span("cb", ".-----.")}`);
  L.push(broke ? `    ${span("pm", "/  / \\  \\")}          ${span("cb", "/ ##### \\")}` : `    / ~~~~~ \\          ${span("cb", "/ ##### \\")}`);
  L.push(broke ? `   ${span("pm", "|  /   \\  |")}        ${span("cb", "|  #+#+#  |")}` : `   |  (o o)  |        ${span("cb", "|  #+#+#  |")}`);
  L.push(broke ? `    ${span("pm", "'-/ ✗ \\-'")}          ${span("cb", "'-------'")}` : `    '-------'          ${span("cb", "'-------'")}`);
  L.push("");
  L.push(broke ? `   ${span("pm", "key forged")}          ${span("ok", "still locked ✓")}` : storm ? `   ${span("pm", "shor running…")}       ${span("cb", "grover: 2^128")}` : `   ${span("fg", "secure today")}        ${span("fg", "secure tomorrow")}`);
  L.push("");
  L.push(`   ${"─".repeat(36)}`);
  L.push(`   ${span("fg", "your cat")} ${broke ? span("ok", "stays put: the move also needs a hash signature") : ""}`);
  return L.join("\n");
}

// ------------------------------------------------------------------ threat: pubkey → privkey under Shor, hash stays one-way
function threatFrame(t) {
  const ph = (t / 7) % 1, p = Math.min(1, ph / 0.6), n = Math.round(p * 20);
  const L = [];
  L.push(span("fg", "public key  (on-chain forever)"));
  L.push(span("cb", "0x04a1f3…9c2e"));
  L.push("     │");
  L.push(`     │  shor  [${span("pm", "█".repeat(n))}${"░".repeat(20 - n)}]`);
  L.push("     ▼");
  L.push(p >= 1 ? span("pm", "private key  0x7c85…07a6   ✗ found") : span("fg", "private key  ????????????"));
  L.push("");
  L.push(span("fg", "keccak256 hash"));
  L.push(span("cb", "0x9ef7fb34…f2f8"));
  L.push("     │");
  const g = Math.round(Math.min(1, ph / 0.95) * 3);
  L.push(`     │  grover [${"░".repeat(20)}] ${span("fg", "2^128 steps")}`);
  L.push("     ▼");
  L.push(span("ok", "input  ????????????   ✓ out of reach" + ".".repeat(g)));
  return L.join("\n");
}

// ------------------------------------------------------------------ chains: reveal d steps, the contract walks the rest
let chainSeed = 0;
function chainFrame(t) {
  const cyc = 7, k = Math.floor(t / cyc), ph = (t / cyc) % 1;
  if (k !== chainSeed) chainSeed = k;
  const d = digits(keccak256(utf8("chain-demo-" + k))).slice(0, 8);
  const walk = ph < 0.25 ? 0 : Math.min(15, Math.round(((ph - 0.25) / 0.45) * 15));
  const L = [span("fg", "sign: reveal d steps · verify: hash the rest"), ""];
  d.forEach((di, i) => {
    let row = "";
    for (let j = 0; j < 15; j++) row += j < di ? span("pm", "#") : j < di + walk ? span("cb", "=") : "·";
    L.push(`chain ${String(i).padStart(2, "0")}  d=${di.toString(16)} ${row} ${di + walk >= 15 ? span("fg", "◆") : " "}`);
  });
  L.push(`…59 more`);
  L.push("");
  L.push(ph > 0.72 ? `${span("fg", "hash(67 ends)")} = stored key ${span("ok", "✓")}` : ph > 0.25 ? span("cb", "contract walking…") : span("pm", "signature revealed"));
  return L.join("\n");
}

// ------------------------------------------------------------------ checksum: pushing a digit up forces the checksum down
function checksumFrame(t) {
  const ph = (t / 6) % 1, up = ph > 0.3 ? 1 : 0, bad = ph > 0.55;
  const L = [span("fg", "an attacker hashes chain 3 one step further"), ""];
  const msg = [7, 2, 11, 4 + up, 9];
  L.push(`message digits  ${msg.map((v, i) => (i === 3 && up ? span("pm", v.toString(16)) : v.toString(16))).join(" ")} …`);
  const ck = 3 - up;
  L.push(`checksum        ${span(up ? "pm" : "fg", "Σ(15−d) " + (up ? "drops by 1" : "fixed"))}`);
  L.push("");
  L.push(`checksum chain  ${"#".repeat(6)}${span(up ? "pm" : "", "#".repeat(ck))}${"·".repeat(9 - ck)}`);
  L.push(`                ${up ? span("pm", "      ◀ must walk backwards") : ""}`);
  L.push("");
  L.push(bad ? span("pm", "reversing a hash: impossible  ✗ forgery fails") : up ? span("fg", "…so the checksum chain must move back") : span("fg", "every digit is pinned by the checksum"));
  return L.join("\n");
}

// ------------------------------------------------------------------ receipt: verify, edit one word, fail
function receiptFrame(t) {
  const ph = (t / 8) % 1, edited = ph > 0.55, checked = (ph > 0.2 && ph < 0.55) || ph > 0.75;
  const word = edited ? `<span class="bad">no</span>` : "every";
  const lines = [
    `cat ${span("fg", "#0412 · Cloudpaw")} · muse`,
    `signed 2026-12-06 04:12 UTC`,
    ``,
    `reply   ${span("fg", '"Nobody has looked at me yet,')}`,
    `        <span class="fg">so I'm still </span>${word}<span class="fg"> cat at once."</span>`,
    ``,
    `prompt  sha256 3f9a1c07…e04b`,
    `sig     ML-DSA-65 · 3,309 bytes`,
    `        ${span("cb", "Hk2vQ0mX9tLr…xV0aPz7c")}`,
    `key     ${span("cb", "0d53884ac3d1656d")}`,
    ``,
    !checked ? `check   …` : edited ? `check   ${span("pm", "✗ does not match · edited")}` : `check   ${span("ok", "✓ valid · unchanged")}`
  ];
  return lines.join("\n");
}

const anims = [["#heroStage", heroFrame], ["#threatAnim", threatFrame], ["#chainAnim", chainFrame], ["#checksumAnim", checksumFrame], ["#receiptAnim", receiptFrame]]
  .map(([sel, f]) => ({ el: $(sel), f, on: false })).filter((a) => a.el);
const io = new IntersectionObserver((es) => { for (const e of es) { const a = anims.find((x) => x.el === e.target); if (a) a.on = e.isIntersecting; } }, { rootMargin: "100px" });
anims.forEach((a) => io.observe(a.el));
let last = 0;
function loop(now) {
  if (now - last > 110) { last = now; for (const a of anims) if (a.on) a.el.innerHTML = a.f(now / 1000); }
  requestAnimationFrame(loop);
}
if (RM) anims.forEach((a) => (a.el.innerHTML = a.f(4.2))); else requestAnimationFrame(loop);

// ------------------------------------------------------------------ live demo: real WOTS in this tab
const demo = { seed: newSeed(), tag: keccak256(utf8("soulcats-demo-tag")), pk: null, sig: null, signedMsg: null };
demo.pk = publicKey(demo.seed, demo.tag);
$("#dPk").textContent = toHex(demo.pk);
const short = (h) => h.slice(0, 14) + "…" + h.slice(-8);

function showDigits(d) {
  $("#dDigits").innerHTML = d.slice(0, 64).map((x) => x.toString(16)).join("") + " " + span("ck", d.slice(64).map((x) => x.toString(16)).join(""));
}
const SHOWN = [0, 1, 2, 3, 4, 5, 6, 7, 64, 65, 66];
function chainsHTML(d, walked) {
  return SHOWN.map((i) => {
    let row = "";
    for (let j = 0; j < 15; j++) row += j < d[i] ? span("pm", "#") : j < d[i] + walked ? span("cb", "=") : "·";
    return `${i >= 64 ? span("ck", "ck " + (i - 64)) : "c" + String(i).padStart(2, "0") + " "} ${row} ${d[i] + walked >= 15 ? "◆" : " "}`;
  }).join("\n").replace(/class="ck"/g, 'style="color:#e8c46a"');
}
const verdict = (html) => ($("#dVerdict").innerHTML = html);

$("#dSign").addEventListener("click", () => {
  const msg = $("#dMsg").value;
  const m = keccak256(utf8(msg)), d = digits(m);
  demo.sig = sign(demo.seed, demo.tag, m); demo.signedMsg = msg;
  showDigits(d);
  $("#dChains").innerHTML = chainsHTML(d, 0);
  $("#dSig").textContent = `67 × 32 bytes · ${short(toHex(demo.sig[0]))}`;
  $("#dRec").textContent = "·";
  verdict(span("pm", "Signed. Red marks show how far into each chain the signature reveals.") + " Now press verify.");
});

async function verifyAnim() {
  if (!demo.sig) { verdict("Sign a message first."); return; }
  const msg = $("#dMsg").value, m = keccak256(utf8(msg)), d = digits(m);
  showDigits(d);
  for (let w = 0; w <= 15; w++) { $("#dChains").innerHTML = chainsHTML(d, w); if (!RM) await sleep(55); }
  const rec = toHex(recover(demo.tag, m, demo.sig)), ok = rec === toHex(demo.pk);
  $("#dRec").innerHTML = ok ? span("ok", rec) : span("pm", rec);
  verdict(ok
    ? span("ok", "✓ Valid. Every chain landed on its end, and the ends hash to the public key.")
    : span("pm", `✗ Invalid. The message now differs from "${esc(demo.signedMsg)}", so the digits changed and the chains miss their ends.`));
}
$("#dVerify").addEventListener("click", verifyAnim);
$("#dTamper").addEventListener("click", () => {
  const v = $("#dMsg").value; if (!v) return;
  const i = Math.floor(Math.random() * v.length), c = v[i];
  const r = c === "a" ? "b" : c === "A" ? "B" : /[0-9]/.test(c) ? String((+c + 1) % 10) : "a";
  $("#dMsg").value = v.slice(0, i) + r + v.slice(i + 1);
  verdict(`Changed "${esc(c)}" to "${esc(r)}" at position ${i + 1}. Press verify.`);
});

// ------------------------------------------------------------------ live status and key ids
(async () => {
  try { fillStatus(await api("/api/config"), null); } catch {}
  try { const k = await api("/api/pq/keys"); if (k.enabled) { $("#kReply").textContent = k.reply.keyId; $("#kEpoch").textContent = k.epoch.keyId; } } catch {}
})();
