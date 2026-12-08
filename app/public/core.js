// Shared by the main page and /awaken: API calls, wallet connection and sign-in.

export const $ = (s) => document.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = (n) => Number(n).toLocaleString("en-US");
export const short = (a) => a.slice(0, 6) + "…" + a.slice(-4);
export const pad4 = (id) => String(id).padStart(4, "0");
const toHex = (s) => "0x" + [...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, "0")).join("");

// session: remembered for this browser tab
export const session = {
  token: null, addr: null,
  load() { try { this.token = sessionStorage.getItem("souls_token"); this.addr = sessionStorage.getItem("souls_addr"); } catch {} return this; },
  save(token, addr) { this.token = token; this.addr = addr; try { sessionStorage.setItem("souls_token", token); sessionStorage.setItem("souls_addr", addr); } catch {} },
  clear() { this.token = null; try { sessionStorage.removeItem("souls_token"); sessionStorage.removeItem("souls_addr"); } catch {} }
}.load();

export async function api(path, opts = {}) {
  if (window.SOULCATS_DEMO_API) return window.SOULCATS_DEMO_API(path, opts); // preview mode: sample data, no server
  const headers = { "Content-Type": "application/json", ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}) };
  const res = await fetch(path, { ...opts, headers: { ...headers, ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || `Request failed (${res.status})`), { status: res.status });
  return body;
}

export const eth = () => window.ethereum;

export async function ensureChain(cfg) {
  try { await eth().request({ method: "wallet_switchEthereumChain", params: [{ chainId: cfg.chainIdHex }] }); }
  catch (e) {
    if (e?.code === 4902 || e?.data?.originalError?.code === 4902 || /unrecognized|not added|unknown chain/i.test(e?.message || "")) {
      await eth().request({ method: "wallet_addEthereumChain", params: [{ chainId: cfg.chainIdHex, chainName: cfg.chainName, nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: [cfg.rpcUrl], ...(cfg.explorer ? { blockExplorerUrls: [cfg.explorer] } : {}) }] });
    } else throw e;
  }
}

/** Connect the injected wallet and switch it to the app's chain. Returns the lowercase address. */
export async function connect(cfg) {
  if (!eth()) throw Object.assign(new Error("No wallet found. Install Rabby or MetaMask, then reload."), { code: "NO_WALLET" });
  const [a] = await eth().request({ method: "eth_requestAccounts" });
  const addr = a.toLowerCase();
  if (session.addr && session.addr !== addr) session.clear();
  session.addr = addr;
  await ensureChain(cfg);
  return addr;
}

/** Sign a plain-text message with the connected wallet (personal_sign). */
export async function signText(text) {
  if (window.SOULCATS_DEMO_SIGN) return window.SOULCATS_DEMO_SIGN(text);
  return eth().request({ method: "personal_sign", params: [toHex(text), session.addr] });
}

/** Sign EIP-712 typed data with the connected wallet. */
export async function signTyped(typed) {
  if (window.SOULCATS_DEMO_SIGN) return window.SOULCATS_DEMO_SIGN(JSON.stringify(typed));
  return eth().request({ method: "eth_signTypedData_v4", params: [session.addr, JSON.stringify(typed)] });
}

/** Free signature that proves the wallet holds its souls. */
export async function signIn(cfg) {
  const addr = await connect(cfg);
  const { message } = await api("/api/auth/nonce", { method: "POST", body: JSON.stringify({ address: addr }) });
  const signature = await eth().request({ method: "personal_sign", params: [toHex(message), addr] });
  const r = await api("/api/auth/verify", { method: "POST", body: JSON.stringify({ address: addr, signature }) });
  session.save(r.token, addr);
  return addr;
}

export function onAccountChange(fn) {
  if (eth()?.on) eth().on("accountsChanged", (accs) => { const a = (accs[0] || "").toLowerCase(); if (a !== session.addr) { session.clear(); session.addr = a || null; fn(session.addr); } });
}

/** Every place the $SOUL contract address shows: tap to copy the full address. */
function wireCa(ca) {
  const els = [document.getElementById("tokenCa"), ...document.querySelectorAll(".ca-chip")].filter(Boolean);
  for (const el of els) {
    if (el.dataset.wired) continue; el.dataset.wired = "1";
    el.title = ca + " (tap to copy)"; el.style.cursor = "pointer"; el.setAttribute("role", "button"); el.tabIndex = 0;
    const full = el.querySelector(".ca-addr"); if (full) full.textContent = ca;
    el.hidden = false;
    const copy = async () => {
      try { await navigator.clipboard.writeText(ca); } catch { const t = document.createElement("textarea"); t.value = ca; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); }
      el.classList.add("copied"); const tag = el.querySelector(".ca-tag"); const was = tag?.textContent;
      if (tag) tag.textContent = "copied"; setTimeout(() => { el.classList.remove("copied"); if (tag) tag.textContent = was; }, 1400);
    };
    el.addEventListener("click", copy); el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); copy(); } });
  }
}

/** Fill the shared status bar (chain name, id, block). */
export function fillStatus(cfg, stats) {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  if (cfg) {
    set("netname", cfg.chainName); set("chainId", cfg.chainId);
    set("netStamp", cfg.chainId === 99901 ? "MAINNET" : cfg.chainId === 99801 ? "TESTNET" : "LOCAL");
    if (cfg.tokenAddress) { set("tokenCa", short(cfg.tokenAddress)); wireCa(cfg.tokenAddress); }
  }
  if (stats) set("blk", fmt(stats.block));
}
