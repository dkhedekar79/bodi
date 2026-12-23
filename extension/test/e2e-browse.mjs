// End-to-end check of Bodi's page tools (lib/browser-tools.js + content/browser.js + lib/cdp.js) in real Chromium.
// No backend or model: it calls the tools directly from an extension page against local fixture sites.
// Run: CHROME=/path/to/chrome node extension/test/e2e-browse.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4061, origin = `http://127.0.0.1:${PORT}`;

const video = (i) => `<div class="v"><a href="/watch?v=${i}"><img alt=""></a><a href="/watch?v=${i}" id="t${i}">${i === 35 ? "Osmosis explained: AQA GCSE Biology" : `Unrelated clip number ${i}`}</a></div>`;
const pages = {
  "/feed": `<title>Feed</title><style>.v{height:120px}</style><h1>Videos</h1><div id="list">${Array.from({ length: 20 }, (_, i) => video(i)).join("")}</div>
    <script>let n=20;const row=i=>"<div class='v'><a href='/watch?v="+i+"'><img alt=''></a><a href='/watch?v="+i+"'>"+(i===35?"Osmosis explained: AQA GCSE Biology":"Unrelated clip number "+i)+"</a></div>";
    addEventListener("scroll",()=>{if(innerHeight+scrollY>=document.body.scrollHeight-200&&n<60)setTimeout(()=>{for(let k=0;k<20&&n<60;k++)document.getElementById("list").insertAdjacentHTML("beforeend",row(n++))},300)});</script>`,
  "/search": `<title>Search</title><form action="/results"><input name="q" placeholder="Search videos" aria-label="Search"><button>Go</button></form>`,
  "/app": `<title>Notes app</title><style>html,body{margin:0;height:100%;overflow:hidden}#pane{height:100vh;overflow-y:auto}.row{height:80px;border-bottom:1px solid #ccc}</style>
    <div id="pane"><h2>My notes</h2>${Array.from({ length: 40 }, (_, i) => `<div class="row" role="row" tabindex="0" aria-label="${i === 33 ? "Chemistry revision notes" : `Note ${i}`}" data-i="${i}">${i === 33 ? "Chemistry revision notes" : `Note ${i}`}</div>`).join("")}</div>
    <script>document.addEventListener("dblclick",e=>{const r=e.target.closest(".row");if(r&&r.dataset.i==="33"){document.body.style.overflow="auto";document.body.innerHTML="<main><h1>Chemistry revision notes</h1><p>"+"Filler text about atoms. ".repeat(200)+"</p><p>Le Chatelier's principle says a system at equilibrium shifts to oppose a change.</p></main>";}});</script>`,
  "/editor": `<title>Editor</title><h1>Doc</h1><div contenteditable="true" aria-label="Document body" style="min-height:200px;border:1px solid"></div>
    <label>Size <select id="s"><option>Small</option><option>Medium</option><option>Large</option></select></label>
    <label>Topic <input id="plain" name="topic" style="width:520px"></label>
    <label>Password <input type="password" name="password"></label>
    <p id="k">not paused</p><script>addEventListener("keydown",e=>{if(e.key==="k"&&e.isTrusted)document.getElementById("k").textContent="paused by real key"});</script>`,
};
// A stand-in for Google Docs: a title box that only saves on Enter, a drawn page, and a hidden frame that takes the keys.
const googleDoc = `<title>Untitled document - Google Docs</title><input class="docs-title-input" aria-label="Rename" value="Untitled document" style="width:300px">
  <div class="kix-appview-editor" style="height:600px;width:800px;margin:20px auto;border:1px solid #ccc;overflow:auto"></div>
  <iframe class="docs-texteventtarget-iframe" style="position:absolute;top:-1000px;width:1px;height:1px"></iframe>
  <script>
    const title = document.querySelector(".docs-title-input"), page = document.querySelector(".kix-appview-editor"), frame = document.querySelector("iframe");
    frame.contentDocument.body.innerHTML = '<div contenteditable="true" role="textbox"></div>';
    const keys = frame.contentDocument.querySelector("div");
    window.saved = "Untitled document"; window.paras = [{ level: 0, text: "" }];
    const draw = () => page.replaceChildren(...paras.map((p) => Object.assign(document.createElement(p.level ? "h" + p.level : "p"), { textContent: p.text })));
    title.addEventListener("keydown", (e) => { if (e.key === "Enter") { saved = title.value; document.title = saved + " - Google Docs"; keys.focus(); e.preventDefault(); } });
    page.addEventListener("mousedown", (e) => { e.preventDefault(); keys.focus(); });
    keys.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { paras.push({ level: 0, text: "" }); e.preventDefault(); }
      else if ((e.ctrlKey || e.metaKey) && e.altKey && /^[0-6]$/.test(String.fromCharCode(e.keyCode))) { paras.at(-1).level = +String.fromCharCode(e.keyCode); e.preventDefault(); }
      draw();
    });
    keys.addEventListener("input", () => { paras.at(-1).text += keys.textContent.replace(/\\u00a0/g, " "); keys.textContent = ""; draw(); });
  </script>`;
const server = createServer((req, res) => {
  const u = new URL(req.url, origin);
  res.setHeader("content-type", "text/html");
  if (u.pathname === "/results") return res.end(`<title>Results for ${u.searchParams.get("q")}</title><h1>Results: ${u.searchParams.get("q")}</h1>`);
  if (u.pathname === "/watch") return res.end(`<title>Watching ${u.searchParams.get("v")}</title><h1>Video ${u.searchParams.get("v")}</h1>`);
  res.end(pages[u.pathname] ?? "<title>404</title>");
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const profile = mkdtempSync(join(tmpdir(), "bodi-browse-"));
const ctx = await chromium.launchPersistentContext(profile, {
  headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chromium" }), args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
});
let failures = 0;
try {
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker");
  const extId = new URL(sw.url()).host;
  const page = await ctx.newPage();
  await page.goto(`chrome-extension://${extId}/popup/popup.html`);
  await page.evaluate(async () => {
    const { makeTools } = await import("/lib/browser-tools.js");
    window.tools = makeTools({ confirm: async () => "yes", notify() {}, closeTabs: (tabs) => chrome.tabs.remove(tabs.map((t) => t.id)), focusStatus: async () => ({ session: null }) });
  });
  const call = (name, args) => page.evaluate(([n, a]) => window.tools[n](a), [name, args]);
  const step = async (label, fn) => {
    try { await fn(); console.log("ok  ", label); }
    catch (e) { failures++; console.log("FAIL", label, "\n     ", e.message.split("\n").slice(0, 6).join("\n      ")); }
  };

  await ctx.route(/^https:\/\/(docs\.new|docs\.google\.com)\//, (r) => /docs\.new/.test(r.request().url())
    ? r.fulfill({ status: 302, headers: { location: "https://docs.google.com/document/d/test/edit" } })
    : r.fulfill({ contentType: "text/html", body: googleDoc }));

  // 0. A new essay: a real document name, headings and paragraphs, never typed onto "Untitled document".
  const TITLE = "World War II: Causes, Major Events and Consequences";
  const docAt = () => ctx.pages().find((p) => p.url().startsWith("https://docs.google.com/document/"));
  let essay;
  await step("essay: names the Doc and writes it with headings", async () => {
    essay = await call("new_document", { kind: "doc", title: TITLE, content: "Introduction\nThe Second World War lasted from 1939 to 1945 and drew in most of the world's nations, on every continent.\n\n## Causes\nThe **Treaty of Versailles** left Germany resentful.\nExpansion went unchecked.\n- Poland, 1939\n- France, 1940" });
    assert.equal(essay.ok && essay.titled && essay.wrote, true, JSON.stringify(essay));
    const p = docAt();
    assert.equal(await p.evaluate("saved"), TITLE);
    assert.deepEqual(await p.evaluate("paras.map((x) => [x.level, x.text])"), [
      [1, TITLE], [2, "Introduction"], [0, "The Second World War lasted from 1939 to 1945 and drew in most of the world's nations, on every continent."],
      [2, "Causes"], [0, "The Treaty of Versailles left Germany resentful."], [0, ""], [0, "Expansion went unchecked."], [0, ""], [0, "• Poland, 1939"], [0, "• France, 1940"]]);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  });
  await step("essay: more text goes in the page even when the keyboard was left in the name box", async () => {
    const p = docAt();
    await p.evaluate(() => document.querySelector(".docs-title-input").focus());
    const r = await call("type_text", { tabId: essay.tabId, text: "## Conclusion\nIt reshaped the century." });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(await p.evaluate("document.querySelector('.docs-title-input').value"), TITLE);
    assert.deepEqual(await p.evaluate("paras.slice(-2).map((x) => [x.level, x.text])"), [[2, "Conclusion"], [0, "It reshaped the century."]]);
  });
  await step("essay: typing in the name box replaces the name and saves it", async () => {
    const box = (await call("inspect_page", { tabId: essay.tabId, query: "rename" })).controls[0];
    await call("type_text", { tabId: essay.tabId, ref: box.ref, text: "WW2 essay" });
    assert.equal(await docAt().evaluate("saved"), "WW2 essay");
  });
  await docAt()?.close();

  // 1. Infinite feed: the target is not on the first screen; scroll until it loads, then open it.
  const feed = await call("open_url", { url: `${origin}/feed`, background: true });
  await step("feed: target not in first load", async () => {
    const r = await call("inspect_page", { tabId: feed.tabId, query: "osmosis" });
    assert.equal(r.ok, true); assert.equal(r.controls.length, 0);
  });
  await step("feed: thumbnail + title links deduped", async () => {
    const r = await call("inspect_page", { tabId: feed.tabId, query: "clip number 3" });
    assert.equal(r.controls.filter((c) => c.href?.endsWith("v=3")).length, 1);
    assert.ok(r.controls[0].ref.match(/^e\d+$/));
  });
  let target;
  await step("feed: scroll to bottom loads more", async () => {
    for (let i = 0; i < 4 && !target; i++) {
      const s = await call("scroll_page", { tabId: feed.tabId, to: "bottom" });
      assert.equal(s.ok, true);
      const r = await call("inspect_page", { tabId: feed.tabId, query: "osmosis" });
      target = r.controls[0];
    }
    assert.ok(target, "osmosis video should appear after scrolling");
    assert.match(target.href, /watch\?v=35$/);
  });
  await step("feed: click opens the video", async () => {
    const c = await call("click_control", { tabId: feed.tabId, ref: target.ref });
    assert.equal(c.ok, true, JSON.stringify(c)); assert.equal(c.navigated, true); assert.match(c.tab.title, /Watching 35/);
  });
  await step("feed: back", async () => {
    const b = await call("navigate_tab", { tabId: feed.tabId, action: "back" });
    assert.equal(b.ok, true); assert.match(b.tab.title, /Feed/);
  });

  // 2. Search box: type and submit.
  const search = await call("open_url", { url: `${origin}/search`, background: true });
  await step("search: type + Enter submits", async () => {
    const r = await call("inspect_page", { tabId: search.tabId });
    const box = r.controls.find((c) => c.kind === "input");
    assert.ok(box, JSON.stringify(r.controls));
    const t = await call("type_text", { tabId: search.tabId, ref: box.ref, text: "photosynthesis", submit: true });
    assert.equal(t.ok, true, JSON.stringify(t)); assert.match(t.tab.title, /Results for photosynthesis/);
  });

  // 3. App with an inner scroll pane; notes open on double-click; read and find text.
  const app = await call("open_url", { url: `${origin}/app`, background: true });
  await step("app: scrolls the inner pane", async () => {
    const s = await call("scroll_page", { tabId: app.tabId, amount: 2 });
    assert.equal(s.ok, true); assert.equal(s.position.pane, true); assert.ok(s.moved > 0, JSON.stringify(s));
    assert.ok(s.visibleText.includes("Note"), s.visibleText);
  });
  await step("app: double-click opens a note; find text", async () => {
    const r = await call("inspect_page", { tabId: app.tabId, query: "chemistry" });
    assert.equal(r.controls.length, 1, JSON.stringify(r.controls));
    const c = await call("click_control", { tabId: app.tabId, ref: r.controls[0].ref, double: true });
    assert.equal(c.ok, true, JSON.stringify(c));
    const f = await call("get_page_text", { tabId: app.tabId, find: "Le Chatelier" });
    assert.equal(f.matches, 1, JSON.stringify(f)); assert.equal(f.scrolledToFirst, true);
    const t = await call("get_page_text", { tabId: app.tabId });
    assert.ok(t.length > 4000 && t.nextOffset, "long text pages through");
  });

  // 4. Editor, dropdown, password refusal, trusted keys.
  const ed = await call("open_url", { url: `${origin}/editor`, background: true });
  await step("editor: types into contenteditable", async () => {
    const r = await call("inspect_page", { tabId: ed.tabId });
    const body = r.controls.find((c) => c.kind === "editor");
    const t = await call("type_text", { tabId: ed.tabId, ref: body.ref, text: "Hello from Bodi\nSecond line" });
    assert.equal(t.ok, true, JSON.stringify(t));
    const text = await call("get_page_text", { tabId: ed.tabId });
    assert.match(text.text, /Hello from Bodi/); assert.match(text.text, /Second line/);
  });
  await step("editor: select option", async () => {
    const r = await call("inspect_page", { tabId: ed.tabId });
    const sel = r.controls.find((c) => c.kind === "select");
    assert.deepEqual(sel.options, ["Small", "Medium", "Large"]);
    const s = await call("select_option", { tabId: ed.tabId, ref: sel.ref, option: "large" });
    assert.equal(s.ok, true, JSON.stringify(s));
    const again = await call("inspect_page", { tabId: ed.tabId });
    assert.equal(again.controls.find((c) => c.kind === "select").value, "Large");
  });
  await step("editor: refuses password fields and hides their value", async () => {
    const r = await call("inspect_page", { tabId: ed.tabId });
    const pw = r.controls.find((c) => c.kind === "input:password");
    assert.equal(pw.sensitive, true); assert.equal(pw.value, undefined);
    const t = await call("type_text", { tabId: ed.tabId, ref: pw.ref, text: "hunter2" });
    assert.equal(t.ok, false);
  });
  await step("editor: real key press reaches isTrusted listeners", async () => {
    await call("focus_tab", { tabId: ed.tabId });
    const k = await call("press_key", { tabId: ed.tabId, key: "Escape" });
    assert.equal(k.ok, true);
    const p = await call("press_key", { tabId: ed.tabId, key: "k" });
    assert.equal(p.ok, true, JSON.stringify(p));
    const t = await call("get_page_text", { tabId: ed.tabId, find: "paused by real key" });
    assert.equal(t.matches, 1, "CDP key press should be trusted");
  });

  // 5. What the user watches: the cursor glides over, and words appear from left to right.
  const watched = ctx.pages().find((p) => p.url() === `${origin}/editor`);
  const words = "Photosynthesis turns light into sugar 🌱 one step at a time.";
  const watch = async (selector, prop, act) => {
    await watched.evaluate(([sel, key]) => {
      window.seen = [];
      const el = document.querySelector(sel);
      window.watcher = setInterval(() => { const v = el[key].trim(); if (v !== window.seen.at(-1)) window.seen.push(v); }, 15);
    }, [selector, prop]);
    const result = await act();
    const last = await watched.evaluate(([sel, key]) => { clearInterval(window.watcher); return document.querySelector(sel)[key].trim(); }, [selector, prop]);
    return { result, seen: [...await watched.evaluate(() => window.seen), last] };
  };
  const shot = async (name) => process.env.SHOTS && watched.screenshot({ path: join(process.env.SHOTS, name) });
  for (const [label, selector, prop, kind] of [["plain box", "#plain", "value", "input"], ["rich editor", "[contenteditable]", "innerText", "editor"]]) {
    await step(`typing appears left to right: ${label}`, async () => {
      await watched.bringToFront();
      const r = await call("inspect_page", { tabId: ed.tabId });
      const box = r.controls.find((c) => c.kind === kind);
      const { result, seen } = await watch(selector, prop, async () => {
        const going = call("type_text", { tabId: ed.tabId, ref: box.ref, text: words, clear: true });
        for (const [i, ms] of [350, 700, 700].entries()) { await new Promise((r) => setTimeout(r, ms)); await shot(`typing-${kind}-${i}.png`); }
        return going;
      });
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(seen.at(-1), words);
      const partial = seen.filter((v) => v && v !== words && words.startsWith(v));
      assert.ok(partial.length > 15, `only ${partial.length} in-between states: ${JSON.stringify(seen.slice(0, 5))}`);
      assert.equal(await watched.locator("bodi-agent-cursor").count(), 1);
    });
  }
  await step("typing stops when the user clicks elsewhere", async () => {
    const r = await call("inspect_page", { tabId: ed.tabId });
    for (const kind of ["input", "editor"]) {
      const going = call("type_text", { tabId: ed.tabId, ref: r.controls.find((c) => c.kind === kind).ref, text: words, clear: true });
      await new Promise((r) => setTimeout(r, 1500));
      await watched.mouse.click(600, 500);
      const t = await going;
      assert.equal(t.ok, false, kind); assert.match(t.error, /clicked/, kind);
    }
  });
  await step("long text still finishes well inside the deadline", async () => {
    const r = await call("inspect_page", { tabId: ed.tabId });
    const long = "The cell is the basic unit of life. ".repeat(90).trim();
    const began = Date.now();
    const t = await call("type_text", { tabId: ed.tabId, ref: r.controls.find((c) => c.kind === "editor").ref, text: long, clear: true });
    assert.equal(t.ok, true, JSON.stringify(t));
    assert.equal(await watched.locator("[contenteditable]").innerText(), long);
    assert.ok(Date.now() - began < 14000, `${Date.now() - began} ms`);
  });
  await step("stale ref is reported, not misclicked", async () => {
    const c = await call("click_control", { tabId: ed.tabId, ref: "e999999" });
    assert.equal(c.ok, false);
  });
} finally {
  await ctx.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} failed` : "\nall page tools passed");
process.exit(failures ? 1 : 0);
