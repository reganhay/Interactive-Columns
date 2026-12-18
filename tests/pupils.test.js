// Run with: node --test 'tests/*.test.js'
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { load } = require("./load");
const { buildSheet, toCSV, testCodes } = require("../tools/sheet");
const { buildPupilSheet, ROWS } = require("../tools/pupils");

const ctx = load();
const { DATA, Code } = ctx;
const sheet = buildPupilSheet(ctx);
const root = path.join(__dirname, "..");
const all = () => [...Object.entries(sheet.formulas), ...Object.entries(sheet.summaryFormulas)];

test("layout: pupil details, Status, Flag, Choosing for, courses K–V, Choices details, summary, helpers", () => {
  assert.deepEqual(sheet.visible, ["Candidate Number", "Known As", "Surname", "Year/Stage", "Reg. Class", "SIMD Band", "Email address",
    "Status", "Flag", "Choosing for", ...DATA.columns.map(c => c.id), "Check", "Submitted", "Times submitted", "Other information", "Code"]);
  assert.deepEqual(sheet.layout, { courses: ["K", "V"], status: "H", flag: "I", submitted: "X", summary: ["AC", "AD"], helpers: ["AF", "AO"] });
  assert.equal(sheet.grid.length, ROWS + 1);
});

test("committed sheet/Pupil Choices.csv is up to date (run: node tools/make_sheet.js)", () => {
  assert.equal(fs.readFileSync(path.join(root, "sheet", "Pupil Choices.csv"), "utf8"), toCSV(sheet.grid));
});

test("formulas: standard functions only, balanced, and refer to the right tabs", () => {
  for (const [c, f] of all()) {
    assert.ok(f.startsWith("="), c);
    assert.doesNotMatch(f, /ARRAYFORMULA|\bMAP\(|LAMBDA|\bLET\(|SORTN|REGEX|CHOOSECOLS|SEQUENCE|FILTER\(|XLOOKUP/, c);
    assert.doesNotMatch(f, /[A-Z$]\d+:\$?[A-Z]+(?![A-Z\d$])/, `${c} has an open-ended range`);
    assert.equal((f.match(/"/g) || []).length % 2, 0, `${c} quotes`);
    let depth = 0;
    for (const ch of f.replace(/"[^"]*"/g, '""')) { depth += ch === "(" ? 1 : ch === ")" ? -1 : 0; assert.ok(depth >= 0, c); }
    assert.equal(depth, 0, `${c} brackets`);
    for (const tab of f.match(/(?:'[^']+'|[A-Za-z]+)!/g) || []) assert.ok(["'Pull Through Info'!", "Choices!"].includes(tab), `${c}: ${tab}`);
  }
});

test("course columns read the same column of the Choices tab", () => {
  const choices = buildSheet(ctx).visible;
  DATA.columns.forEach((c, i) => {
    const from = String.fromCharCode(65 + choices.indexOf(c.id));
    assert.match(sheet.formulas[String.fromCharCode(75 + i)], new RegExp(`Choices!\\$${from}\\$1:\\$${from}\\$`), c.id);
  });
});

// Recalculates Form responses 1 → Choices → Pupil Choices in LibreOffice with a full-size
// Pull Through Info. Skipped if LibreOffice isn't installed.
const hasSoffice = spawnSync("soffice", ["--version"]).status === 0;
test("LibreOffice: joins 1081 pupils to their choices, grouped and flagged", { skip: !hasSoffice && "LibreOffice not installed", timeout: 600000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pupils-"));
  fs.writeFileSync(path.join(dir, "c.csv"), toCSV(buildSheet(ctx).grid));
  fs.writeFileSync(path.join(dir, "p.csv"), toCSV(sheet.grid));
  const [t5, t4, t6] = testCodes(ctx).map(t => t.code);
  const nextYear = { S3: t4, S4: t5, S5: t6 };

  // 1081 pupils, S1–S6 in turn. Every 3rd S3–S5 pupil submits for the right year.
  const stages = ["S1", "S2", "S3", "S4", "S5", "S6"];
  const pti = [["Candidate Number", "Known As", "Surname", "Year/Stage", "Reg. Class", "Pupil's email address", "SIMD Band"]];
  const responses = [["Timestamp", "Email address", "Submit your code here", "Other information (Optional)"]];
  let t = 0;
  const submit = (email, code, other = "") => responses.push([`2026-12-17 ${String(10 + Math.floor(t / 60)).padStart(2, "0")}:${String(t++ % 60).padStart(2, "0")}:00`, email, code, other]);
  for (let i = 0; i < 1081; i++) {
    const stage = stages[i % 6];
    pti.push([100000 + i, `Known${i}`, `Surname${i}`, stage, `${stage[1]}X${i % 4}`, `p${i}@edubuzz.org`, (i % 5) + 1]);
    if (nextYear[stage] && i % 3 === 0) submit(`p${i}@edubuzz.org`, nextYear[stage]);
  }
  // Awkward cases, added to known pupils by index: 2 = S3, 3 = S4, 4 = S5, 1 = S2, 5 = S6.
  pti[3][5] = "";                                 // pupil 2 (S3) has no email
  submit("P3@Edubuzz.org", t6, "wrong year");     // pupil 3 (S4) chooses S6, typed in capitals
  submit("p4@edubuzz.org", "HELLO");              // pupil 4 (S5): unreadable code
  submit("p1@edubuzz.org", t4);                   // S2 pupil submits
  submit("stranger@gmail.com", t5);               // not a pupil
  submit("p11@edubuzz.org", t6);                  // S6 pupil submits
  submit("p8@edubuzz.org", t5, "second go");      // pupil 8 (S3, didn't submit before) – wrong year too

  const pupils = pti.slice(1).filter(p => ["S3", "S4", "S5"].includes(p[3]));
  const spec = { tabs: [{ name: "Form responses 1", rows: responses }, { name: "Pull Through Info", rows: pti },
    { name: "Choices", csv: path.join(dir, "c.csv") }, { name: "Pupil Choices", csv: path.join(dir, "p.csv") }],
    read: { tab: "Pupil Choices", rows: pupils.length + 5, cols: 30 } };
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const run = spawnSync("python3", [path.join(__dirname, "eval_book.py"), path.join(dir, "spec.json"), dir], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const rows = JSON.parse(run.stdout);
  const H = rows[0], at = (row, name) => row[H.indexOf(name)];
  const body = rows.slice(1).filter(r => at(r, "Status") !== "");

  // Expected, worked out independently.
  const submitted = new Set(responses.slice(1).map(r => r[1].toLowerCase()));
  const has = p => p[5] !== "" && submitted.has(p[5]);
  const expected = [...pupils.filter(has), ...pupils.filter(p => !has(p))];
  assert.equal(body.length, expected.length + 3);
  expected.forEach((p, i) => {
    const row = body[i];
    assert.equal(at(row, "Candidate Number"), String(p[0]), `row ${i + 2}`);
    assert.equal(at(row, "Surname"), p[2]);
    assert.equal(at(row, "SIMD Band"), String(p[6]));
    assert.equal(at(row, "Status"), has(p) ? "Submitted" : "Not submitted", p[2]);
  });
  const byName = Object.fromEntries(body.map(r => [at(r, "Surname") || at(r, "Email address"), r]));
  const courses = (row, code) => { const d = Code.decode(code); DATA.columns.forEach(c => assert.equal(at(row, c.id), d.selection[c.id] ? c.courses[d.selection[c.id] - 1].name : "", c.id)); };

  const ok = byName.Surname9;                     // S4, submitted the S5 code
  assert.equal(at(ok, "Flag"), "");
  assert.equal(at(ok, "Choosing for"), "S5");
  assert.equal(at(ok, "Check"), "OK");
  assert.equal(at(ok, "Code"), t5);
  courses(ok, t5);
  assert.equal(at(byName.Surname2, "Flag"), "No email on Pull Through Info");
  assert.equal(at(byName.Surname3, "Flag"), "Year: S4 pupil chose S6");
  assert.equal(at(byName.Surname3, "Other information"), "wrong year");
  courses(byName.Surname3, t6);
  assert.equal(at(byName.Surname4, "Flag"), "Code: Not a valid code");
  assert.equal(at(byName.Surname8, "Flag"), "Year: S3 pupil chose S5");
  assert.equal(at(byName.Surname8, "Times submitted"), 1);
  assert.equal(at(byName.Surname10, "Status"), "Not submitted");   // S5, i % 3 = 1
  assert.equal(at(byName.Surname10, "Flag"), "");
  assert.equal(byName.Surname1, undefined);                         // S2 not listed
  assert.equal(byName.Surname5, undefined);                         // S6 not listed

  // Submissions with no pupil come last.
  const [s2, stranger, s6] = body.slice(-3);
  assert.deepEqual([at(s6, "Status"), at(s6, "Flag")], ["No match", "Email is on Pull Through Info as S6"]);
  assert.deepEqual([at(s2, "Status"), at(s2, "Email address"), at(s2, "Flag"), at(s2, "Choosing for")],
    ["No match", "p1@edubuzz.org", "Email is on Pull Through Info as S2", "S4"]);
  assert.deepEqual([at(stranger, "Status"), at(stranger, "Email address"), at(stranger, "Flag"), at(stranger, "Surname")],
    ["No match", "stranger@gmail.com", "Email not on Pull Through Info", ""]);
  courses(stranger, t5);

  // Summary.
  const summary = Object.fromEntries(rows.slice(0, 7).map((r, i) => [sheet.summary[i], r[29]]));   // AD1:AD7
  const nSub = pupils.filter(has).length;
  assert.equal(summary["Pupils (S3–S5)"], pupils.length);
  assert.equal(summary.Submitted, nSub);
  assert.equal(summary["Not submitted"], pupils.length - nSub);
  assert.equal(summary["No match"], 3);
  assert.equal(summary.Flagged, body.filter(r => at(r, "Flag") !== "").length);
  assert.equal(summary["Rows left"], ROWS - pupils.length - 3);
  rows.slice(0, 7).forEach((r, i) => assert.equal(r[28], sheet.summary[i]));                       // AC1:AC7
});
