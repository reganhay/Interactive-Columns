// Run with: node --test 'tests/*.test.js'
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./load");

const { DATA, Rules, Code, Sheet } = load();
const A = Code.ALPHABET;

/** What the Choices tab does, step by step, using only the Lookup rows (not Code.decode). */
function simulateSheet(responses, lookupRows) {
  // A2: newest first, then keep the first row per email.
  const sorted = [...responses].sort((a, b) => b.time - a.time);
  const seen = new Set(), latest = [];
  for (const r of sorted) if (!seen.has(r.email)) { seen.add(r.email); latest.push(r); }
  const lookup = new Map(lookupRows.map(r => [r[0], r[4]]));
  const versions = new Set(lookupRows.map(r => r[1]));
  return latest.map(r => {
    const code = String(r.code).replace(/[\s-]/g, "").toUpperCase();                       // E2
    let check;                                                                           // F2
    if (!/^[0-9A-Z]{15}$/.test(code)) check = "Not a valid code";
    else {
      let sum = 0;
      for (let s = 1; s <= 14; s++) { const p = (2 - (s % 2)) * A.indexOf(code[s - 1]); sum += Math.floor(p / 36) + (p % 36); }
      const expected = A[((36 - (sum % 36)) % 36)];
      check = expected !== code[14] ? "Typing mistake" : !versions.has(code[0]) ? "Unknown version" : "OK";
    }
    const year = check === "OK" ? "S" + code[1] : "";                                    // G2
    const courses = Object.fromEntries(Sheet.CHOICES_HEADERS.slice(7, 19).map((col, i) =>  // H2
      [col, check === "OK" ? (lookup.get(code[0] + col + code[2 + i]) || "") : ""]));
    return { email: r.email, code, check, year, courses };
  });
}

test("lookup: one row per course, unique keys, keys follow version+column+code", () => {
  const rows = Sheet.lookupRows();
  assert.equal(rows.length, DATA.columns.reduce((n, c) => n + c.courses.length, 0));
  assert.equal(new Set(rows.map(r => r[0])).size, rows.length);
  rows.forEach(([key, v, col, ch, name]) => assert.equal(key, v + col + ch));
  assert.deepEqual(Sheet.LOOKUP_HEADER, ["Key", "Version", "Column", "Code", "Course", "Level"]);
});

test("lookup TSV pastes as 6 columns with no stray tabs or line breaks", () => {
  const lines = Sheet.lookupTSV().split("\n");
  assert.equal(lines.length, Sheet.lookupRows().length + 1);
  lines.forEach(l => assert.equal(l.split("\t").length, 6, l));
  assert.equal(Sheet.lookupTSV(false).split("\n").length, Sheet.lookupRows().length);
});

test("Choices headers: course columns H..S are in code order", () => {
  assert.equal(Sheet.CHOICES_HEADERS.length, 20);   // A..T
  assert.deepEqual(Sheet.CHOICES_HEADERS.slice(7, 19), DATA.columns.map(c => c.id));
  assert.equal(Sheet.CHOICES_HEADERS[19], "Times submitted");
});

test("simulated Sheet decodes random codes exactly like the page", () => {
  let seed = 7; const rand = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const responses = [];
  for (let i = 0; i < 500; i++) {
    const year = ["S4", "S5", "S6"][rand(3)], sel = {};
    Rules.columnsFor(year).forEach(c => { if (rand(2)) sel[c.id] = Rules.coursesFor(year, c.id)[rand(Rules.coursesFor(year, c.id).length)].index; });
    responses.push({ time: i, email: `pupil${i}@example.org`, code: Code.encode(year, sel), sel, year });
  }
  const out = simulateSheet(responses, Sheet.lookupRows());
  const byEmail = Object.fromEntries(out.map(o => [o.email, o]));
  for (const r of responses) {
    const o = byEmail[r.email];
    assert.equal(o.check, "OK");
    assert.equal(o.year, r.year);
    DATA.columns.forEach(c => assert.equal(o.courses[c.id], r.sel[c.id] ? c.courses[r.sel[c.id] - 1].name : "", `${r.code} ${c.id}`));
  }
});

test("simulated Sheet keeps only each pupil's latest code and flags bad ones", () => {
  const good = Code.encode("S5", { H: 1 }), newer = Code.encode("S5", { H: 2 });
  const out = simulateSheet([
    { time: 1, email: "a@x", code: good },
    { time: 3, email: "a@x", code: newer.toLowerCase().replace(/(.{5})/g, "$1 ") },
    { time: 2, email: "b@x", code: good.slice(0, 14) + (good[14] === "0" ? "1" : "0") },
    { time: 4, email: "c@x", code: "hello" },
    { time: 5, email: "d@x", code: (() => { const p = "Z" + good.slice(1, 14); return p + Code.checkChar(p); })() },
  ], Sheet.lookupRows());
  const by = Object.fromEntries(out.map(o => [o.email, o]));
  assert.equal(out.length, 4);
  assert.equal(by["a@x"].code, newer);
  assert.equal(by["a@x"].courses.H, DATA.columns[0].courses[1].name);
  assert.equal(by["b@x"].check, "Typing mistake");
  assert.equal(by["c@x"].check, "Not a valid code");
  assert.equal(by["d@x"].check, "Unknown version");
});

test("old codes still decode after a version bump if old Lookup rows are kept", () => {
  const oldCode = Code.encode("S5", { H: 3 });
  const { Sheet: S2 } = load({ version: "B" });
  const both = [...Sheet.lookupRows(), ...S2.lookupRows()];
  const [o] = simulateSheet([{ time: 1, email: "a@x", code: oldCode }], both);
  assert.equal(o.check, "OK");
  assert.equal(o.courses.H, DATA.columns[0].courses[2].name);
});

test("formulas: balanced brackets and quotes, and they reference the right places", () => {
  const all = [...Sheet.FORMULAS.Choices, ...Sheet.FORMULAS.Numbers];
  for (const [cell, , f] of all) {
    assert.ok(f.startsWith("="), cell);
    const noStrings = f.replace(/"[^"]*"/g, '""');
    assert.equal((f.match(/"/g) || []).length % 2, 0, `${cell} quotes`);
    let depth = 0;
    for (const ch of noStrings) { depth += ch === "(" ? 1 : ch === ")" ? -1 : 0; assert.ok(depth >= 0, `${cell} brackets`); }
    assert.equal(depth, 0, `${cell} brackets`);
  }
  const f = Object.fromEntries(Sheet.FORMULAS.Choices.map(([c, , x]) => [c, x]));
  assert.match(f.A2, /'Form responses 1'!A2:D/);
  assert.match(f.F2, new RegExp(A));                               // same alphabet as the code
  assert.match(f.H2, new RegExp(`SEQUENCE\\(1, ${DATA.columns.length}, 3\\)`));
  assert.match(f.H2, /Lookup!A:E, 5, FALSE/);
});

test("test codes are valid timetables and decode to the listed courses", () => {
  const tests = Sheet.testCodes();
  assert.deepEqual(tests.map(t => t.year), ["S5", "S4", "S6"]);
  for (const t of tests) {
    const r = Code.decode(t.code);
    assert.equal(r.ok, true);
    assert.equal(Rules.evaluate(t.year, r.selection).valid, true, `${t.year} sample is not a valid timetable`);
    for (const [col, name] of Object.entries(t.names)) assert.equal(DATA.columns.find(c => c.id === col).courses[r.selection[col] - 1].name, name);
  }
});

test("docs/sheet-setup.md has the same headers and formulas as the page", () => {
  const doc = fs.readFileSync(path.join(__dirname, "..", "docs", "sheet-setup.md"), "utf8");
  for (const [cell, , f] of [...Sheet.FORMULAS.Choices, ...Sheet.FORMULAS.Numbers]) assert.ok(doc.includes(f), `doc is missing formula ${cell}`);
  assert.ok(doc.includes(Sheet.CHOICES_HEADERS.join("\t")), "doc is missing Choices headers");
  assert.ok(doc.includes(Sheet.NUMBERS_HEADERS.join("\t")), "doc is missing Numbers headers");
});
