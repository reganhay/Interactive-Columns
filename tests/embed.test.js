// Run with: node --test 'tests/*.test.js'
// Checks embed/embed.html (the file pasted into Google Sites) is current, compact,
// and works inside a sandboxed frame like the one Google Sites uses.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const EMBED = path.join(root, "embed", "embed.html");
let build = null;
try { ({ build } = require("../tools/build_embed")); } catch (e) { /* tools not installed: cd tools && npm install */ }
let playwright = null;
try { playwright = require("playwright"); } catch (e) { /* browser tests skipped */ }

const MAX_BYTES = 50 * 1024;   // Google publishes no limit; 50 KB agreed as our own cap

test("embed.html is up to date with public/index.html (run: node tools/build_embed.js)", { skip: !build && "run: cd tools && npm install" }, async () => {
  const expected = await build(fs.readFileSync(path.join(root, "public", "index.html"), "utf8"));
  assert.equal(fs.readFileSync(EMBED, "utf8"), expected);
});

test(`embed.html is compact (under ${MAX_BYTES / 1024} KB) and self-contained`, () => {
  const html = fs.readFileSync(EMBED, "utf8");
  assert.ok(Buffer.byteLength(html) < MAX_BYTES, `${Buffer.byteLength(html)} bytes`);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+stylesheet/i, "must not load external files");
  assert.doesNotMatch(html, /DATA:START|RULES:START/, "comments should be stripped");
  assert.match(html, /entry\.2111634487/, "form link must survive minifying");
});

test("embed.html works inside a Google Sites-style sandboxed frame", { skip: !playwright && "playwright not installed", timeout: 120000 }, async () => {
  const html = fs.readFileSync(EMBED, "utf8");
  const browser = await playwright.chromium.launch();
  try {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.route(/google\.com/, r => r.fulfill({ status: 200, body: "stub" }));   // never contact the real form
    const host = await ctx.newPage();
    host.on("pageerror", e => errors.push(e.message));
    const srcdoc = html.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    await host.setContent(`<iframe sandbox="allow-scripts allow-popups allow-forms" style="width:1100px;height:800px;border:0" srcdoc="${srcdoc}"></iframe>`);
    const f = host.frames()[1];
    await f.click('button[data-year="S5"]');
    await f.click('button[data-mode="columns"]');
    for (const [c, n] of [["H", "H HFT (Bi-level?)"], ["I", "H PE"], ["D", "N5 D&M"], ["E", "N5 History"], ["F", "Level 5 Personal Finance"], ["L", "H Music"]]) {
      await f.click(`button[data-col="${c}"]`);
      await f.click(`#pk-courses button:has-text("${n}")`);
    }
    assert.equal(await f.evaluate(() => document.documentElement.classList.contains("embedded")), true);
    assert.equal(await f.inputValue("#code-out"), "A5220010006620P");   // the real test submission
    const [popup] = await Promise.all([host.waitForEvent("popup"), f.click("#submit-form")]);
    assert.equal(new URL(popup.url()).searchParams.get("entry.2111634487"), "A5220010006620P");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("embed.html: Pick subjects works inside the sandboxed frame", { skip: !playwright && "playwright not installed", timeout: 120000 }, async () => {
  const html = fs.readFileSync(EMBED, "utf8");
  const browser = await playwright.chromium.launch();
  try {
    const errors = [];
    const host = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    host.on("pageerror", e => errors.push(e.message));
    const srcdoc = html.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    await host.setContent(`<iframe sandbox="allow-scripts allow-popups allow-forms" style="width:1100px;height:800px;border:0" srcdoc="${srcdoc}"></iframe>`);
    const f = host.frames()[1];
    await f.click('button[data-year="S5"]');
    assert.equal(await f.getAttribute('button[data-mode="subjects"]', "aria-pressed"), "true");
    for (const n of ["H Chemistry", "FA Business", "H Physics"]) {
      await f.click('[data-add="want"]');
      await f.fill("#ad-search", n);
      await f.click(`#ad-list button[data-name="${n}"]`);
    }
    // H Physics and FA Business are both only in column K.
    assert.match(await f.innerText("#want li:nth-child(3)"), /Only in column K, which FA Business needs/);
    await f.click('[data-alt="0"]');
    assert.match(await f.innerText("#want li:nth-child(2)"), /H Physics/);
    assert.match(await f.innerText("#want li:nth-child(2)"), /Column K/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("embed.html: Rearrange moves courses to free a column, and Undo puts them back", { skip: !playwright && "playwright not installed", timeout: 120000 }, async () => {
  const html = fs.readFileSync(EMBED, "utf8");
  const browser = await playwright.chromium.launch();
  try {
    const errors = [];
    const host = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    host.on("pageerror", e => errors.push(e.message));
    const srcdoc = html.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    await host.setContent(`<iframe sandbox="allow-scripts allow-popups allow-forms" style="width:1100px;height:800px;border:0" srcdoc="${srcdoc}"></iframe>`);
    const f = host.frames()[1];
    await f.click('button[data-year="S6"]');
    await f.click('button[data-mode="columns"]');
    for (const [c, n] of [["I", "H Drama"], ["K", "H Music"], ["L", "H Apps Maths"], ["A", "N5 Biology"], ["D", "N5 English"]]) {
      await f.click(`#grid button[data-col="${c}"]`);
      await f.click(`#pk-courses button:has-text("${n}")`);
    }
    const before = await f.inputValue("#code-out");
    assert.match(await f.innerText("#status"), /4 study periods[\s\S]*Room for another course/);
    await f.click("#rearrange");
    assert.match(await f.innerText("#status"), /Choose a course in column F/);
    assert.match(await f.innerText('#grid button[data-col="L"]'), /H Music/);
    await f.click("#undo");
    assert.equal(await f.inputValue("#code-out"), before);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
