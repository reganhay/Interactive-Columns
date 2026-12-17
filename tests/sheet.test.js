// Run with: node --test 'tests/*.test.js'
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./load");
const { spawnSync } = require("child_process");
const os = require("os");
const { buildSheet, toCSV, testCodes, ROWS } = require("../tools/sheet");

const ctx = load();
const { DATA, Rules, Code } = ctx;
const sheet = buildSheet(ctx);
const A = Code.ALPHABET;
const root = path.join(__dirname, "..");

/** Minimal RFC 4180 CSV parser, to read the file back the way an importer would. */
function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\r") { /* skip */ }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  return rows;
}

/** What the Choices tab computes, using only the lookup rows in the sheet (not Code.decode). */
function simulate(responses, lookupRows) {
  const sorted = [...responses].sort((a, b) => b.time - a.time);           // U2: newest first…
  const seen = new Set(), latest = [];
  for (const r of sorted) if (!seen.has(r.email)) { seen.add(r.email); latest.push(r); }  // …one per email
  const lookup = new Map(lookupRows.map(([k, n]) => [k.toUpperCase(), n]));
  const ids = sheet.visible.slice(2, 14);
  return latest.map(r => {
    const code = String(r.code).replace(/[\s-]/g, "").toUpperCase();     // S2
    let check;                                                             // O2
    if (!/^[0-9A-Z]{15}$/.test(code)) check = "Not a valid code";
    else {
      let sum = 0;
      for (let pos = 1; pos <= 14; pos++) { const prod = (2 - (pos % 2)) * A.indexOf(code[pos - 1]); sum += Math.floor(prod / 36) + (prod % 36); }
      check = A[(36 - (sum % 36)) % 36] !== code[14] ? "Typing mistake"
        : !lookupRows.some(([k]) => k[0] === code[0]) ? "Unknown version" : "OK";
    }
    return {
      email: r.email, code, check,
      year: check === "OK" ? "S" + code[1] : "",                            // B2
      courses: Object.fromEntries(ids.map((id, i) => [id, check === "OK" ? (lookup.get(code[0] + id + code[2 + i]) || "") : ""])),  // C2
      times: responses.filter(x => x.email === r.email).length,           // Q2
    };
  });
}

test("layout: A Email, B Year, C–N columns, O Check … S Code, helpers U–X, lookup Z–AA", () => {
  assert.deepEqual(sheet.visible, ["Email address", "Year", "H", "I", "J", "K", "L", "A", "B", "C", "D", "E", "F", "G",
    "Check", "Submitted", "Times submitted", "Other information", "Code"]);
  assert.deepEqual(sheet.layout, { first: "C", last: "N", code: "S", check: "O", helper: ["U", "V", "W", "X"], lookup: ["Z", "AA"] });
  assert.deepEqual(Object.keys(sheet.formulas).sort(), "ABCDEFGHIJKLMNOPQRSUVWX".split(""));
});

test("course columns C–N are in the same order as the code", () => {
  assert.deepEqual(sheet.visible.slice(2, 14), DATA.columns.map(c => c.id));
});

test("lookup: one row per course with unique keys", () => {
  assert.equal(sheet.lookup.length, DATA.columns.reduce((n, c) => n + c.courses.length, 0));
  assert.equal(new Set(sheet.lookup.map(r => r[0])).size, sheet.lookup.length);
  sheet.lookup.forEach(([k]) => assert.match(k, new RegExp(`^${DATA.version}[A-L][0-9A-Z]$`)));
});

test("CSV: reads back cell-for-cell, with every formula intact", () => {
  const rows = parseCSV(toCSV(sheet.grid));
  assert.equal(rows.length, ROWS + 1);
  rows.forEach((r, i) => assert.deepEqual(r, sheet.grid[i], `row ${i + 1}`));
  const cell = ref => { const m = ref.match(/^([A-Z]+)(\d+)$/); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return rows[m[2] - 1][c - 1]; };
  for (const [c, f] of Object.entries(sheet.formulas)) assert.equal(cell(c + "2"), f, c);
  for (const [c, f] of Object.entries(sheet.rowFormulas(ROWS + 1))) assert.equal(cell(c + (ROWS + 1)), f, c);
  assert.equal(cell("Z2"), `${DATA.version}H1`);
});

test("committed sheet/Choices.csv is up to date (run: node tools/make_sheet.js)", () => {
  assert.equal(fs.readFileSync(path.join(root, "sheet", "Choices.csv"), "utf8"), toCSV(sheet.grid));
});

test("formulas: standard functions only (no ARRAYFORMULA/MAP/open ranges, which show #NAME? on CSV import)", () => {
  for (const [c, f] of Object.entries(sheet.formulas)) {
    assert.doesNotMatch(f, /ARRAYFORMULA|\bMAP\(|LAMBDA|\bLET\(|SORTN|REGEX|CHOOSECOLS|SEQUENCE|FILTER\(/, c);
    assert.doesNotMatch(f, /[A-Z$]\d+:\$?[A-Z]+(?![A-Z\d$])/, `${c} has an open-ended range`);
  }
});

test("formulas: balanced brackets and quotes, same alphabet as the code", () => {
  for (const [ref, f] of Object.entries(sheet.formulas)) {
    assert.ok(f.startsWith("="), ref);
    assert.equal((f.match(/"/g) || []).length % 2, 0, `${ref} quotes`);
    let depth = 0;
    for (const ch of f.replace(/"[^"]*"/g, '""')) { depth += ch === "(" ? 1 : ch === ")" ? -1 : 0; assert.ok(depth >= 0, ref); }
    assert.equal(depth, 0, `${ref} brackets`);
  }
  assert.ok(sheet.formulas.O.includes(`"${A}"`));
  DATA.columns.forEach((c, i) => assert.match(sheet.formulas[String.fromCharCode(67 + i)], new RegExp(`MID\\(\\$S2, ${3 + i}, 1\\)`)));
});

test("simulated tab decodes 500 random pupils exactly like the page", () => {
  let seed = 7; const rand = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const responses = [];
  for (let i = 0; i < 500; i++) {
    const year = ["S4", "S5", "S6"][rand(3)], sel = {};
    Rules.columnsFor(year).forEach(c => { if (rand(2)) sel[c.id] = Rules.coursesFor(year, c.id)[rand(Rules.coursesFor(year, c.id).length)].index; });
    responses.push({ time: i, email: `p${i}@x`, code: Code.encode(year, sel), sel, year });
  }
  const out = Object.fromEntries(simulate(responses, sheet.lookup).map(o => [o.email, o]));
  for (const r of responses) {
    assert.equal(out[r.email].check, "OK");
    assert.equal(out[r.email].year, r.year);
    DATA.columns.forEach(c => assert.equal(out[r.email].courses[c.id], r.sel[c.id] ? c.courses[r.sel[c.id] - 1].name : ""));
  }
});

test("simulated tab keeps only the newest code per pupil and flags bad codes", () => {
  const good = Code.encode("S5", { H: 1 }), newer = Code.encode("S5", { H: 2 });
  const out = Object.fromEntries(simulate([
    { time: 1, email: "a@x", code: good },
    { time: 3, email: "a@x", code: newer.toLowerCase().replace(/(.{5})/g, "$1 ") },
    { time: 2, email: "b@x", code: good.slice(0, 14) + (good[14] === "0" ? "1" : "0") },
    { time: 4, email: "c@x", code: "hello" },
    { time: 5, email: "d@x", code: (() => { const p = "Z" + good.slice(1, 14); return p + Code.checkChar(p); })() },
  ], sheet.lookup).map(o => [o.email, o]));
  assert.equal(Object.keys(out).length, 4);
  assert.equal(out["a@x"].code, newer);
  assert.equal(out["a@x"].times, 2);
  assert.equal(out["a@x"].courses.H, DATA.columns[0].courses[1].name);
  assert.equal(out["b@x"].check, "Typing mistake");
  assert.equal(out["c@x"].check, "Not a valid code");
  assert.equal(out["d@x"].check, "Unknown version");
});

test("old codes still decode when a new version's lookup rows are added below", () => {
  const oldCode = Code.encode("S5", { H: 3 });
  const newer = buildSheet(load({ version: "B" }));
  const [o] = simulate([{ time: 1, email: "a@x", code: oldCode }], [...sheet.lookup, ...newer.lookup]);
  assert.equal(o.check, "OK");
  assert.equal(o.courses.H, DATA.columns[0].courses[2].name);
});

test("test codes are valid timetables, and the doc lists them", () => {
  const doc = fs.readFileSync(path.join(root, "docs", "sheet-setup.md"), "utf8");
  for (const t of testCodes(ctx)) {
    assert.equal(Rules.evaluate(t.year, Code.decode(t.code).selection).valid, true, t.year);
    Object.entries(t.names).forEach(([c, n]) => assert.equal(DATA.columns.find(x => x.id === c).courses[t.selection[c] - 1].name, n));
    assert.ok(doc.includes(t.code), `doc missing ${t.code}`);
  }
});

// Recalculates the real CSV in LibreOffice (a genuine spreadsheet engine), with the
// response that failed in Google Sheets plus awkward cases. Skipped if LibreOffice isn't installed.
const hasSoffice = spawnSync("soffice", ["--version"]).status === 0;
test("LibreOffice: the imported tab decodes real form responses", { skip: !hasSoffice && "LibreOffice not installed", timeout: 300000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "choices-"));
  const csvPath = path.join(dir, "Choices.csv");
  fs.writeFileSync(csvPath, toCSV(sheet.grid));
  const [t5, t4, t6] = testCodes(ctx).map(t => t.code);
  const typo = t5.slice(0, 14) + (t5[14] === "0" ? "1" : "0");
  const responses = [
    ["2026-12-17 13:24:50", "rhay1@edubuzz.org", "A5220010006620P", "Test"],   // the real test submission
    ["2026-12-17 13:30:00", "twice@x.org", t5, ""],
    ["2026-12-17 13:31:00", "s4@x.org", t4.toLowerCase().replace(/(.{5})/g, "$1 -"), "messy"],
    ["2026-12-17 13:32:00", "typo@x.org", typo, ""],
    ["2026-12-17 13:33:00", "twice@x.org", t6, "changed mind"],
    ["2026-12-17 13:34:00", "junk@x.org", "hello", ""],
  ];
  fs.writeFileSync(path.join(dir, "r.json"), JSON.stringify(responses));
  const run = spawnSync("python3", [path.join(__dirname, "eval_sheet.py"), csvPath, path.join(dir, "r.json"), dir], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const rows = JSON.parse(run.stdout);
  const H = rows[0];
  const at = (row, name) => row[H.indexOf(name)];
  const expectRow = (row, email, code, check, times, other) => {
    assert.equal(at(row, "Email address"), email);
    assert.equal(at(row, "Check"), check, email);
    assert.equal(String(at(row, "Times submitted")), String(times), email);
    assert.equal(at(row, "Other information"), other, email);
    if (check !== "OK") { DATA.columns.forEach(c => assert.equal(at(row, c.id), "", email)); return; }
    const d = Code.decode(code);
    assert.equal(at(row, "Year"), d.year, email);
    DATA.columns.forEach(c => assert.equal(at(row, c.id), d.selection[c.id] ? c.courses[d.selection[c.id] - 1].name : "", `${email} column ${c.id}`));
  };
  // One row per pupil, in order of their newest submission.
  expectRow(rows[1], "rhay1@edubuzz.org", "A5220010006620P", "OK", 1, "Test");
  expectRow(rows[2], "s4@x.org", t4, "OK", 1, "messy");
  expectRow(rows[3], "typo@x.org", typo, "Typing mistake", 1, "");
  expectRow(rows[4], "twice@x.org", t6, "OK", 2, "changed mind");
  expectRow(rows[5], "junk@x.org", "", "Not a valid code", 1, "");
  assert.equal(rows[6][0], "");
  assert.equal(at(rows[1], "H"), "H HFT (Bi-level?)");   // matches the builder screenshot
  assert.equal(at(rows[1], "F"), "Level 5 Personal Finance");
});
