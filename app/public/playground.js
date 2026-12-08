// The playground: a workspace you share with your cat. Notes, code with live preview, web research, and trading.
// It belongs to the cat (it moves with the NFT). Tools are a registry: add an entry to TOOLS (and the
// matching kind in src/playground.js) to grow it. Everything goes through `api`, so it works anywhere.
import { $, esc, api } from "/core.js";
import { tradingView } from "/trading.js";

const fmtDate = (s) => { try { return new Date(s).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };
const preview = (s, n = 90) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const isHTML = (f) => f?.meta?.lang === "html";

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement("style");
  s.textContent = `
.pg{display:flex;flex-direction:column;min-height:0}
.pg .pghead{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 18px 0}
.pg .pghead h3{font-family:"Instrument Serif",serif;font-weight:400;font-size:30px;margin:2px 0 0;line-height:1}
.pg .pghead h3 i{color:var(--mute)}
.pg .tabs{display:flex;gap:0;flex-wrap:wrap;border-bottom:1px solid var(--line);margin:12px 0 0;padding:0 18px}
.pg .tabs button{min-height:40px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--mute);padding:0 14px;font-size:13px}
.pg .tabs button[aria-selected=true]{color:var(--ink);border-bottom-color:var(--pom)}
.pg .tabs button:hover{background:#ffffff08;color:var(--ink)}
.pg .tabs .soon{color:#8e8c9988;cursor:default}
.pg .tabs .count{color:var(--mute);font-size:11px;margin-left:6px}
.pg .body{display:grid;grid-template-columns:minmax(0,230px) minmax(0,1fr);min-height:420px}
.pg .list{border-right:1px solid var(--line);display:flex;flex-direction:column;max-height:620px;overflow:auto}
.pg .list button.it{display:block;text-align:left;border:0;border-bottom:1px solid var(--line);background:transparent;color:var(--ink);padding:10px 14px;min-height:0;width:100%;font-size:13px}
.pg .list button.it:hover{background:#ffffff08}
.pg .list button.it[aria-current=true]{background:#ffffff0d;box-shadow:inset 2px 0 0 var(--pom)}
.pg .list button.it small{display:block;color:var(--mute);font-size:11.5px;margin-top:3px;line-height:1.35}
.pg .list .new{margin:10px;min-height:36px;font-size:13px}
.pg .list .empty{color:var(--mute);font-size:12.5px;padding:12px 14px;line-height:1.5}
.pg .ed{display:flex;flex-direction:column;gap:10px;padding:14px 16px;min-width:0}
.pg .ed input.title{background:transparent;border:0;border-bottom:1px solid var(--line2);color:var(--ink);font-family:"Instrument Serif",serif;font-size:26px;padding:4px 0}
.pg .ed textarea{width:100%;box-sizing:border-box;min-height:300px;background:#0a0b11;border:1px solid var(--line);color:var(--ink);font:inherit;font-size:13.5px;line-height:1.55;padding:12px;resize:vertical;tab-size:2}
.pg .ed textarea.code{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12.5px;white-space:pre;overflow:auto}
.pg .ed .bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.pg .ed .bar button,.pg .ed .bar a.btn{min-height:34px;font-size:12.5px;padding:0 10px}
.pg .ed .bar .sp{flex:1}
.pg .ed .meta{color:var(--mute);font-size:11.5px}
.pg .ask{display:flex;gap:8px}.pg .ask input{flex:1;min-width:0;background:transparent;border:1px solid var(--line2);color:var(--ink);font:inherit;font-size:13.5px;padding:0 12px;min-height:40px}
.pg .ask button{min-height:40px;font-size:13px;white-space:nowrap}
.pg iframe.pv{width:100%;height:360px;border:1px solid var(--line2);background:#fff}
.pg .msg{font-size:12.5px;color:var(--mute);min-height:1.2em}.pg .msg.err{color:#ff7a7a}.pg .msg.ok{color:#8f97ff}
.pg .ans{white-space:pre-wrap;font-size:14px;line-height:1.6;border-left:2px solid var(--cobh,#7f8aff);padding:2px 0 2px 14px}
.pg .src{display:flex;flex-direction:column;gap:4px;font-size:12.5px}.pg .src a{color:#8f97ff;text-decoration:none;overflow-wrap:anywhere}.pg .src a:hover{text-decoration:underline}
.pg .soonbox{padding:28px 22px;color:var(--mute);font-size:14px;line-height:1.6;grid-column:1/-1}
.pg .soonbox b{color:var(--ink);font-weight:500}
.pg .busy::after{content:" ⋯";animation:pgdots 1s steps(3) infinite}
@keyframes pgdots{0%{opacity:.3}50%{opacity:1}}
.pg.embedded .pghead,.pg.embedded .tabs{display:none}
.pg.embedded .body{min-height:460px}
@media(max-width:900px){.pg .body{grid-template-columns:minmax(0,1fr)}.pg .list{border-right:0;border-bottom:1px solid var(--line);max-height:220px}}`;
  document.head.appendChild(s);
}

/** The tools. Each one renders into the editor area and works on items of its `kind`. */
export const TOOLS = [
  { id: "notes", label: "Notes", kind: "note", blurb: "Plans, ideas, things your cat should know. Your cat reads these when you talk.", view: notesView },
  { id: "code", label: "Code", kind: "file", blurb: "Ask your cat to build something, then edit, preview and download it.", view: codeView },
  { id: "research", label: "Research", kind: "research", blurb: "Your cat searches the web and answers with sources.", view: researchView },
  { id: "trading", label: "Trading", blurb: "Your cat copies top Hyperliquid traders with USDC you put in.", view: tradingView },
  { id: "tasks", label: "Tasks", soon: true, blurb: "Project boards you and your cat work through together." }
];

export function createPlayground(root, ctx) {
  style();
  const P = { root, ctx, id: null, items: [], tab: "notes", sel: {}, busy: false };
  root.classList.add("pg");
  if (ctx.embedded) root.classList.add("embedded"); // the Den's dock picks the tool instead of the tabs
  root.innerHTML = `<div class="pghead"><div><div class="lbl">playground</div><h3>Work with <i>your cat.</i></h3></div><span class="mute" style="font-size:12px" id="pgSaved"></span></div>
    <div class="tabs" role="tablist" aria-label="Playground tools"></div><div class="body" role="tabpanel"></div>`;
  const tabs = root.querySelector(".tabs"), body = root.querySelector(".body");
  P.call = (path, opts) => api(`/api/souls/${P.id}/playground${path}`, opts);
  P.of = (kind) => P.items.filter((x) => x.kind === kind);
  P.upsert = (item) => { const i = P.items.findIndex((x) => x.id === item.id); if (i >= 0) P.items[i] = item; else P.items.unshift(item); };
  P.flash = (t) => { ctx.onFlash?.(t); const el = root.querySelector("#pgSaved"); el.textContent = t; clearTimeout(P.ft); P.ft = setTimeout(() => (el.textContent = ""), 2200); };
  let lastTab = null;
  P.render = () => {
    // tell the host which tool is showing (when something switched it, like "save as note") and how many items each holds
    if (lastTab && lastTab !== P.tab) ctx.onTab?.(P.tab);
    lastTab = P.tab;
    ctx.onCounts?.(Object.fromEntries(TOOLS.filter((t) => t.kind).map((t) => [t.id, P.of(t.kind).length])));
    tabs.innerHTML = TOOLS.map((t) => `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === P.tab}" class="${t.soon ? "soon" : ""}" ${t.soon ? 'title="coming soon"' : ""}>${esc(t.label)}${t.kind ? `<span class="count">${P.of(t.kind).length || ""}</span>` : t.soon ? '<span class="count">soon</span>' : ""}</button>`).join("");
    const tool = TOOLS.find((t) => t.id === P.tab);
    if (tool.soon) { body.innerHTML = `<div class="soonbox"><b>${esc(tool.label)}</b> is coming to the playground. ${esc(tool.blurb)}</div>`; return; }
    tool.view(P, body, tool);
  };
  tabs.addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (!b) return; P.tab = b.dataset.tab; P.render(); });
  return {
    async load(id) {
      P.id = id; P.items = []; P.sel = {}; body.innerHTML = `<div class="soonbox">opening the playground…</div>`;
      try { P.items = (await P.call("")).items; } catch (e) { body.innerHTML = `<div class="soonbox">${esc(e.message)}</div>`; return; }
      P.render();
    },
    async saveNote(title, text) { const r = await P.call("", { method: "POST", body: JSON.stringify({ kind: "note", title, body: text }) }); P.upsert(r.item); P.tab = "notes"; P.sel.note = r.item.id; P.render(); P.flash("saved to notes ✓"); return r.item; },
    async saveFile(name, text) { const r = await P.call("", { method: "POST", body: JSON.stringify({ kind: "file", title: name, body: text }) }); P.upsert(r.item); P.tab = "code"; P.sel.file = r.item.id; P.render(); P.flash("saved to code ✓"); return r.item; },
    open(tab) { if (P.tab !== tab || !body.innerHTML) { P.tab = tab; P.render(); } },
    show(tab) { P.tab = tab; P.render(); root.scrollIntoView({ behavior: "smooth", block: "start" }); }
  };
}

// ---------------------------------------------------------------- shared list + editor shell
function shell(P, body, tool, { newLabel, itemLine, editor, emptyText }) {
  const items = P.of(tool.kind), cur = items.find((x) => x.id === P.sel[tool.kind]) || null;
  body.innerHTML = `<div class="list">${newLabel ? `<button type="button" class="new">${newLabel}</button>` : ""}${items.length ? items.map((x) => `<button type="button" class="it" data-id="${x.id}" aria-current="${x.id === cur?.id}">${esc(x.title)}<small>${itemLine(x)}</small></button>`).join("") : `<div class="empty">${emptyText}</div>`}</div><div class="ed"></div>`;
  body.querySelector(".list").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("new")) { P.sel[tool.kind] = "new"; } else P.sel[tool.kind] = Number(b.dataset.id);
    P.render();
  });
  editor(body.querySelector(".ed"), P.sel[tool.kind] === "new" ? null : cur);
}
const delBtn = (P, item, kind) => async () => {
  if (!item || !confirm(`Delete "${item.title}" from the playground? This can't be undone.`)) return;
  await P.call(`/${item.id}`, { method: "DELETE" });
  P.items = P.items.filter((x) => x.id !== item.id); P.sel[kind] = null; P.render(); P.flash("deleted");
};

// ---------------------------------------------------------------- notes
function notesView(P, body, tool) {
  shell(P, body, tool, {
    newLabel: "[ + new note ]",
    emptyText: "No notes yet. Write one, or tap “save as note” under any reply in the chat.",
    itemLine: (x) => esc(preview(x.body, 70)) || "empty",
    editor(ed, item) {
      if (!item && P.sel.note !== "new") { ed.innerHTML = `<p class="mute" style="font-size:14px;line-height:1.6">${esc(tool.blurb)}</p>`; return; }
      ed.innerHTML = `<input class="title" maxlength="120" placeholder="Title" value="${esc(item?.title || "")}" aria-label="Note title">
        <textarea maxlength="8000" placeholder="Write anything: a plan, a list, what your cat should remember…" aria-label="Note">${esc(item?.body || "")}</textarea>
        <div class="bar"><button type="button" class="pri" data-a="save">[ save ]</button>${item ? `<button type="button" data-a="ask">[ ask your cat about this ]</button><span class="sp"></span><button type="button" data-a="del">[ delete ]</button>` : ""}</div>
        <div class="meta">${item ? "updated " + fmtDate(item.updated_at) : ""}</div><div class="msg" role="status"></div>`;
      const msg = ed.querySelector(".msg");
      ed.querySelector("[data-a=save]").addEventListener("click", async () => {
        const title = ed.querySelector("input.title").value.trim() || preview(ed.querySelector("textarea").value, 40) || "Untitled";
        const text = ed.querySelector("textarea").value;
        try {
          const r = item ? await P.call(`/${item.id}`, { method: "PUT", body: JSON.stringify({ title, body: text }) })
                         : await P.call("", { method: "POST", body: JSON.stringify({ kind: "note", title, body: text }) });
          P.upsert(r.item); P.sel.note = r.item.id; P.render(); P.flash("saved ✓");
        } catch (e) { msg.textContent = e.message; msg.className = "msg err"; }
      });
      ed.querySelector("[data-a=ask]")?.addEventListener("click", () => P.ctx.chat(`About my note "${item.title}": ${preview(item.body, 600)}\n\nWhat do you think?`));
      ed.querySelector("[data-a=del]")?.addEventListener("click", delBtn(P, item, "note"));
    }
  });
}

// ---------------------------------------------------------------- code
function codeView(P, body, tool) {
  shell(P, body, tool, {
    newLabel: "[ + empty file ]",
    emptyText: "No files yet. Ask your cat to build something below, or save code from any reply in the chat.",
    itemLine: (x) => `${esc(x.meta?.lang || "text")} · ${(x.body.length / 1024).toFixed(1)} KB`,
    editor(ed, item) {
      const askBox = (ph, label) => `<form class="ask" data-f="build"><input maxlength="4000" placeholder="${ph}" aria-label="${label}"><button type="submit" class="pri">[ ${item ? "change it" : "build it"} ]</button></form>`;
      if (!item && P.sel.file !== "new") {
        ed.innerHTML = `<p class="mute" style="font-size:14px;line-height:1.6;margin:0">${esc(tool.blurb)} Web pages preview right here.</p>
          ${askBox("e.g. a page that charts HYPE's last week from pasted numbers", "What should your cat build?")}<div class="msg" role="status"></div>`;
      } else {
        ed.innerHTML = `<input class="title" maxlength="120" placeholder="filename.html" value="${esc(item?.title || "")}" aria-label="File name">
          <textarea class="code" spellcheck="false" placeholder="code goes here" aria-label="File contents">${esc(item?.body || "")}</textarea>
          <div class="bar"><button type="button" class="pri" data-a="save">[ save ]</button>${item ? `${isHTML(item) ? '<button type="button" data-a="pv">[ preview ]</button>' : ""}<button type="button" data-a="dl">[ download ]</button><span class="sp"></span><button type="button" data-a="del">[ delete ]</button>` : ""}</div>
          ${item ? askBox("ask your cat to change this file", "Change request") : ""}
          <div class="meta">${item ? "updated " + fmtDate(item.updated_at) : ""}</div><div class="msg" role="status"></div><div data-pv></div>`;
        const ta = ed.querySelector("textarea");
        ta.addEventListener("keydown", (e) => { if (e.key === "Tab") { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText("  ", s, ta.selectionEnd, "end"); } });
        ed.querySelector("[data-a=save]").addEventListener("click", async () => {
          const title = ed.querySelector("input.title").value.trim() || "untitled.txt", text = ta.value;
          try {
            const r = item ? await P.call(`/${item.id}`, { method: "PUT", body: JSON.stringify({ title, body: text }) })
                           : await P.call("", { method: "POST", body: JSON.stringify({ kind: "file", title, body: text }) });
            P.upsert(r.item); P.sel.file = r.item.id; P.render(); P.flash("saved ✓");
          } catch (e) { const m = ed.querySelector(".msg"); m.textContent = e.message; m.className = "msg err"; }
        });
        ed.querySelector("[data-a=pv]")?.addEventListener("click", () => {
          const box = ed.querySelector("[data-pv]");
          if (box.firstChild) { box.innerHTML = ""; return; }
          // sandboxed with no same-origin access: the page can run scripts but can't touch this site or your session
          const f = document.createElement("iframe"); f.className = "pv"; f.setAttribute("sandbox", "allow-scripts allow-modals allow-forms"); f.setAttribute("title", "Preview"); f.srcdoc = ta.value;
          box.appendChild(f);
        });
        ed.querySelector("[data-a=dl]")?.addEventListener("click", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ta.value], { type: "text/plain" })); a.download = item.title; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); });
        ed.querySelector("[data-a=del]")?.addEventListener("click", delBtn(P, item, "file"));
      }
      ed.querySelector("form[data-f=build]")?.addEventListener("submit", async (e) => {
        e.preventDefault(); if (P.busy) return;
        const input = e.target.querySelector("input"), request = input.value.trim(); if (!request) return;
        const msg = ed.querySelector(".msg"), btn = e.target.querySelector("button");
        P.busy = true; btn.disabled = true; msg.className = "msg busy"; msg.textContent = item ? "your cat is changing the file" : "your cat is building";
        try {
          const r = await P.call("/build", { method: "POST", body: JSON.stringify({ request, fileId: item?.id }) });
          P.upsert(r.item); P.sel.file = r.item.id; P.ctx.onAllowance?.(r.availableHype, r.grantedHype);
          P.render(); P.flash(`${item ? "updated" : "built"} ${r.item.title} · ${r.costHype} HYPE`);
          const m2 = P.root.querySelector(".ed .msg"); if (m2 && r.note) { m2.textContent = r.note; m2.className = "msg ok"; }
        } catch (err) { msg.textContent = err.message; msg.className = "msg err"; }
        finally { P.busy = false; btn.disabled = false; }
      });
    }
  });
}

// ---------------------------------------------------------------- research
function researchView(P, body, tool) {
  shell(P, body, tool, {
    newLabel: "[ + new question ]",
    emptyText: "Nothing researched yet. Ask a question and your cat will search the web.",
    itemLine: (x) => `${(x.meta?.sources || []).length} sources · ${fmtDate(x.created_at)}`,
    editor(ed, item) {
      const form = `<form class="ask" data-f="ask"><input maxlength="500" placeholder="ask anything, e.g. what changed in Hyperliquid this week?" aria-label="Research question"><button type="submit" class="pri">[ research ]</button></form><div class="msg" role="status"></div>`;
      if (!item) { ed.innerHTML = `<p class="mute" style="font-size:14px;line-height:1.6;margin:0">${esc(tool.blurb)} Each search is paid from your cat's allowance.</p>${form}`; }
      else {
        ed.innerHTML = `<div class="lbl" style="margin:0">question</div><div style="font-size:15px">${esc(item.meta?.question || item.title)}</div>
          <div class="ans"></div>
          ${(item.meta?.sources || []).length ? `<div class="lbl" style="margin:6px 0 0">sources</div><div class="src">${item.meta.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener nofollow">↗ ${esc(s.title || s.url)}</a>`).join("")}</div>` : ""}
          <div class="bar"><button type="button" data-a="note">[ save as note ]</button><button type="button" data-a="chat">[ follow up in chat ]</button><span class="sp"></span><button type="button" data-a="del">[ delete ]</button></div>
          <div class="meta">${esc(item.meta?.model || "")} · ${fmtDate(item.created_at)}</div>${form}`;
        ed.querySelector(".ans").textContent = item.body;
        ed.querySelector("[data-a=note]").addEventListener("click", async () => {
          const src = (item.meta?.sources || []).slice(0, 6).map((s) => `- ${s.title}: ${s.url}`).join("\n");
          const r = await P.call("", { method: "POST", body: JSON.stringify({ kind: "note", title: item.title.slice(0, 120), body: (item.body + (src ? "\n\nSources:\n" + src : "")).slice(0, 8000) }) });
          P.upsert(r.item); P.flash("saved to notes ✓"); P.render();
        });
        ed.querySelector("[data-a=chat]").addEventListener("click", () => P.ctx.chat(`Following up on your research "${item.title}": `, true));
        ed.querySelector("[data-a=del]").addEventListener("click", delBtn(P, item, "research"));
      }
      ed.querySelector("form[data-f=ask]").addEventListener("submit", async (e) => {
        e.preventDefault(); if (P.busy) return;
        const q = e.target.querySelector("input").value.trim(); if (!q) return;
        const msg = ed.querySelector(".msg"), btn = e.target.querySelector("button");
        P.busy = true; btn.disabled = true; msg.className = "msg busy"; msg.textContent = "your cat is searching the web";
        try {
          const r = await P.call("/research", { method: "POST", body: JSON.stringify({ question: q }) });
          P.upsert(r.item); P.sel.research = r.item.id; P.ctx.onAllowance?.(r.availableHype, r.grantedHype);
          P.render(); P.flash(`${r.searches} search${r.searches === 1 ? "" : "es"} · ${r.costHype} HYPE`);
        } catch (err) { msg.textContent = err.message; msg.className = "msg err"; }
        finally { P.busy = false; btn.disabled = false; }
      });
    }
  });
}
