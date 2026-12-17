// Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, idx } = require("./load");

const { DATA, Rules } = load();
const pick = picks => Object.fromEntries(Object.entries(picks).map(([col, name]) => [col, idx(DATA, col, name)]));
const types = result => result.problems.map(p => p.type).sort();

// ---------- data sanity ----------

test("data: 12 unique columns, every course fits in one code character", () => {
  const ids = DATA.columns.map(c => c.id);
  assert.equal(new Set(ids).size, 12);
  DATA.columns.forEach(c => assert.ok(c.courses.length <= 35, `column ${c.id} has too many courses`));
});

test("data: every course name gives a non-empty subject", () => {
  DATA.columns.forEach(c => c.courses.forEach(x => assert.ok(Rules.subjectOf(x.name), x.name)));
});

// ---------- subject identity ----------

test("subjectOf strips level prefixes and notes", () => {
  for (const n of ["H English", "N5 English", "L6 English", "AH English", "N4 English (w. L5 Lit)"])
    assert.equal(Rules.subjectOf(n), "english", n);
  assert.equal(Rules.subjectOf("AH Computing (Bi-level)"), "computing");
  assert.equal(Rules.subjectOf("H HFT (Bi-level?)"), "hft");
  assert.equal(Rules.subjectOf("Level 4/5 Photography"), "photography");
  assert.equal(Rules.subjectOf("N3/4 Apps"), "apps");
  assert.equal(Rules.subjectOf("COLLEGE"), "college");
  assert.equal(Rules.subjectOf("School of Rugby"), "school of rugby");
});

test("subjectOf: related courses stay different for now", () => {
  assert.notEqual(Rules.subjectOf("H Maths"), Rules.subjectOf("H Apps Maths"));
  assert.notEqual(Rules.subjectOf("H Biology"), Rules.subjectOf("H Human Biology"));
  assert.notEqual(Rules.subjectOf("N5 Business"), Rules.subjectOf("L5 Business w. IT"));
});

test("subjectOverrides merge differently named courses", () => {
  const { Rules: R } = load({ subjectOverrides: { "H Apps Maths": "Maths", "H Maths": "Maths" } });
  assert.equal(R.subjectOf("H Apps Maths"), R.subjectOf("H Maths"));
});

test("formatPeriods compresses ranges", () => {
  assert.equal(Rules.formatPeriods([30, 7, 8, 29]), "7–8, 29–30");
  assert.equal(Rules.formatPeriods([5]), "5");
});

// ---------- S5 / S6 ----------

test("S5: five Highers is valid with no gaps", () => {
  const r = Rules.evaluate("S5", pick({ H: "H English", I: "H Maths", J: "H Biology", K: "H Physics", L: "H History" }));
  assert.deepEqual(r.problems, []);
  assert.equal(r.valid, true);
  assert.deepEqual(r.gaps, []);
  assert.equal(r.slots[30].kind, "core");
});

test("S5: seven N5s is valid with periods 29–30 free", () => {
  const r = Rules.evaluate("S5", pick({
    A: "N5 History", B: "N5 French", C: "N5 Physics", D: "N5 Geography",
    E: "N5 Chemistry", F: "N5 Maths", G: "N5 English" }));
  assert.equal(r.valid, true, JSON.stringify(r.problems));
  assert.deepEqual(r.gaps, [29, 30]);
});

test("S5: Higher H + N5 C leaves a 2-period gap (allowed)", () => {
  const r = Rules.evaluate("S5", pick({ H: "H English", C: "N5 Physics", J: "H Art", K: "H History", L: "H Maths" }));
  assert.equal(r.valid, true, JSON.stringify(r.problems));
  assert.deepEqual(r.gaps, [7, 8]);
});

test("S5: exactly 4 free periods is allowed", () => {
  const r = Rules.evaluate("S5", pick({ H: "H English", C: "N5 Physics", J: "H Art", K: "H History", G: "N5 Music" }));
  assert.deepEqual(r.gaps, [7, 8, 29, 30]);
  assert.equal(r.valid, true, JSON.stringify(r.problems));
});

test("S5: more than 4 free periods is invalid", () => {
  const r = Rules.evaluate("S5", pick({ H: "H English", C: "N5 Physics", J: "H Art", F: "N5 Maths", G: "N5 Music" }));
  assert.deepEqual(r.gaps, [7, 8, 19, 20, 29, 30]);
  assert.deepEqual(types(r), ["gaps"]);
  assert.equal(r.valid, false);
  assert.match(r.problems[0].message, /6 free periods \(7–8, 19–20, 29–30\)/);
});

test("S5: a free column that could be filled is not allowed (screenshot case)", () => {
  // H + I + D + E + L leaves F (21–24) open: only 4 free periods, but F must be filled.
  const r = Rules.evaluate("S5", pick({ H: "H HFT (Bi-level?)", I: "H PE", D: "N5 D&M", E: "N5 History", L: "H Music" }));
  assert.deepEqual(r.gaps, [21, 22, 23, 24]);
  assert.deepEqual(types(r), ["unfilled"]);
  assert.deepEqual(r.problems[0].columns, ["F"]);
  assert.equal(r.valid, false);
  const fixed = Rules.evaluate("S5", pick({ H: "H HFT (Bi-level?)", I: "H PE", D: "N5 D&M", E: "N5 History", L: "H Music", F: "N5 Art" }));
  assert.equal(fixed.valid, true, JSON.stringify(fixed.problems));
});

test("S5: leaving a whole open column as study is not allowed", () => {
  const r = Rules.evaluate("S5", pick({ J: "H Art", K: "H History", L: "H Maths", A: "N5 Admin", B: "N5 French" }));
  assert.deepEqual(r.gaps, [9, 10, 11, 12]);
  assert.deepEqual(r.problems.map(p => [p.type, p.columns]), [["unfilled", ["C"]]]);
});

test("S4: an empty column is reported as unfilled", () => {
  const r = Rules.evaluate("S4", pick({ A: "N5 History", B: "N5 French", C: "N5 Physics" }));
  assert.deepEqual(r.problems.find(p => p.type === "unfilled").columns, ["D", "E", "F", "G"]);
});

test("S5: Higher H clashes with N5 A and B", () => {
  for (const [col, name] of [["A", "N5 History"], ["B", "N5 French"]]) {
    const r = Rules.evaluate("S5", pick({ H: "H English", [col]: name }));
    assert.ok(types(r).includes("clash"), col);
    assert.ok(r.slots.some(s => s.kind === "clash"));
  }
});

test("S5: each Higher clashes with exactly the expected N5 columns", () => {
  const expected = { H: ["A", "B"], I: ["B", "C"], J: ["D", "E"], K: ["E", "F"], L: ["G"] };
  for (const [h, ns] of Object.entries(expected)) {
    const sel = { [h]: 1 };
    const blocked = Rules.options("S5", sel).columns.filter(c => c.clashesWith.includes(h)).map(c => c.id);
    assert.deepEqual(blocked, ns, h);
  }
});

test("S5: same subject twice at different levels is invalid", () => {
  const r = Rules.evaluate("S5", pick({ H: "H English", F: "N5 English" }));
  assert.ok(types(r).includes("duplicate"));
  assert.match(r.problems.find(p => p.type === "duplicate").message, /English once/);
});

test("S5: same course in two columns is invalid", () => {
  const r = Rules.evaluate("S5", pick({ E: "Level 5 Personal Finance", F: "Level 5 Personal Finance" }));
  assert.ok(types(r).includes("duplicate"));
});

test("S5: Maths and Apps Maths together is allowed", () => {
  const r = Rules.evaluate("S5", pick({ H: "H Apps Maths", I: "H Maths", J: "H Art", K: "H History", L: "H Music" }));
  assert.equal(r.valid, true, JSON.stringify(r.problems));
});

test("S6: S5/6-only courses can be chosen", () => {
  const r = Rules.evaluate("S6", pick({ A: "AH Chemistry", B: "AH History", I: "H Maths" }));
  assert.ok(!types(r).includes("unavailable"));
});

test("empty selection is not valid", () => {
  assert.equal(Rules.evaluate("S5", {}).valid, false);
});

// ---------- S4 ----------

test("S4: only N5 columns are offered, without S5/6-only courses", () => {
  assert.deepEqual(Rules.columnsFor("S4").map(c => c.id), ["A", "B", "C", "D", "E", "F", "G"]);
  assert.ok(!Rules.coursesFor("S4", "A").some(c => c.name === "AH Chemistry"));
  assert.ok(Rules.coursesFor("S5", "A").some(c => c.name === "AH Chemistry"));
});

test("S4: all seven columns is valid, with S4 core", () => {
  const r = Rules.evaluate("S4", pick({
    A: "N5 History", B: "N5 French", C: "N5 Physics", D: "N5 Geography",
    E: "N5 Chemistry", F: "N5 Maths", G: "N5 English" }));
  assert.equal(r.valid, true, JSON.stringify(r.problems));
  assert.deepEqual(r.slots.slice(28).map(s => s.name), ["PE", "PE", "SE", "RMPS"]);
});

test("S4: six columns is invalid (must fill all seven)", () => {
  const r = Rules.evaluate("S4", pick({
    A: "N5 History", B: "N5 French", C: "N5 Physics", D: "N5 Geography", E: "N5 Chemistry", F: "N5 Maths" }));
  assert.deepEqual(types(r), ["gaps", "unfilled"]);
  assert.match(r.problems.find(p => p.type === "gaps").message, /every column/);
});

test("S4: Highers and S5/6-only courses are rejected", () => {
  assert.ok(types(Rules.evaluate("S4", pick({ H: "H English" }))).includes("unavailable"));
  assert.ok(types(Rules.evaluate("S4", pick({ A: "AH Chemistry" }))).includes("unavailable"));
});

// ---------- options (what the UI offers) ----------

test("options: a chosen subject is disabled in other columns", () => {
  const o = Rules.options("S5", pick({ H: "H English" }));
  const f = o.columns.find(c => c.id === "F").courses.find(c => c.name === "N5 English");
  assert.equal(f.disabled, true);
  assert.equal(f.reason, "Already chosen in column H");
  const h = o.columns.find(c => c.id === "H").courses.find(c => c.name === "H English");
  assert.equal(h.disabled, false, "the chosen course itself stays enabled");
});

test("options: course indexes stay the same when S4 hides S5/6-only courses", () => {
  const s4 = Rules.coursesFor("S4", "C").map(c => [c.name, c.index]);
  const s5 = Object.fromEntries(Rules.coursesFor("S5", "C").map(c => [c.name, c.index]));
  s4.forEach(([name, i]) => assert.equal(s5[name], i, name));
});

test("options: flags a dead end when gaps can no longer be filled", () => {
  // A + I strands 5–6, D + K strands 17–18, G strands 29–30 → 6 unavoidable gaps.
  const sel = pick({ A: "N5 History", I: "H Maths", D: "N5 Geography", K: "H Physics", G: "N5 English" });
  const o = Rules.options("S5", sel);
  assert.deepEqual(o.unavoidableGaps, [5, 6, 17, 18, 29, 30]);
  assert.equal(o.stuck, true);
  assert.equal(Rules.options("S5", pick({ A: "N5 History", I: "H Maths" })).stuck, false);
});
