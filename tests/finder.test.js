// Run with: node --test tests/
// The finder is checked against Rules.evaluate and an independent brute force, not against itself.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, idx } = require("./load");

const { DATA, Rules, Finder } = load();
const YEARS = ["S4", "S5", "S6"];

// Seeded random numbers so failures can be repeated.
let seed = 12345;
const rand = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >>> 16) % n; };
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rand(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const names = year => [...new Set(Rules.columnsFor(year).flatMap(c => Rules.coursesFor(year, c.id).map(k => k.name)))];
const nameAt = (year, col, index) => Rules.coursesFor(year, col).find(k => k.index === index).name;
const subjectsOf = (year, sel) => new Set(Object.entries(sel).map(([c, i]) => Rules.subjectOf(nameAt(year, c, i))));

/** Fill `cols` with distinct subjects not already in `sel` (random order); null if impossible. */
function fill(year, sel, cols, randomly = false) {
  const taken = subjectsOf(year, sel);
  const out = { ...sel };
  const go = k => {
    if (k === cols.length) return true;
    let list = Rules.coursesFor(year, cols[k]);
    if (randomly) list = shuffle(list);
    for (const c of list) if (!taken.has(c.subject)) {
      taken.add(c.subject); out[cols[k]] = c.index;
      if (go(k + 1)) return true;
      taken.delete(c.subject); delete out[cols[k]];
    }
    return false;
  };
  return go(0) ? out : null;
}

/** Independently: every column set that some valid timetable uses (all 2^n subsets, checked by Rules.evaluate). */
const validSets = {};
for (const year of YEARS) {
  const cols = Rules.columnsFor(year).map(c => c.id);
  validSets[year] = [];
  for (let m = 1; m < 1 << cols.length; m++) {
    const set = cols.filter((_, i) => m >> i & 1);
    const sel = fill(year, {}, set);
    if (sel && Rules.evaluate(year, sel).valid) validSets[year].push(set);
  }
}

/** Brute force: fewest study periods of any valid timetable holding all `want`, or null. */
function bruteBest(year, want) {
  let best = null;
  for (const set of validSets[year]) {
    const assign = (k, sel) => {
      if (k === want.length) {
        const full = fill(year, sel, set.filter(c => !sel[c]));
        if (full) {
          const r = Rules.evaluate(year, full);
          if (r.valid && (best === null || r.gaps.length < best)) best = r.gaps.length;
        }
        return;
      }
      for (const c of set) if (!sel[c]) {
        const k2 = Rules.coursesFor(year, c).find(x => x.name === want[k]);
        if (k2) assign(k + 1, { ...sel, [c]: k2.index });
      }
    };
    assign(0, {});
  }
  return best;
}

/** A fit is sound if it places exactly `want` and its free columns fill to a valid timetable. */
function assertSound(year, want, f) {
  const placed = Object.entries(f.selection).map(([c, i]) => nameAt(year, c, i));
  assert.deepEqual([...placed].sort(), [...want].sort());
  assert.deepEqual([...f.cols].sort(), [...Object.keys(f.selection), ...f.free].sort());
  const bad = Rules.evaluate(year, f.selection).problems.filter(p => !["gaps", "unfilled"].includes(p.type));
  assert.deepEqual(bad, [], JSON.stringify(want));
  const full = fill(year, f.selection, f.free);
  assert.ok(full, `free columns can't be filled for ${want}`);
  const r = Rules.evaluate(year, full);
  assert.ok(r.valid, `${want}: ${r.problems.map(p => p.message)}`);
  assert.deepEqual(r.gaps, f.gaps);
}

// ---------- layouts ----------

test("layouts: S4 has only A–G; S5 and S6 have 28", () => {
  assert.deepEqual(Finder.setup("S4").layouts.map(l => l.cols.join("")), ["ABCDEFG"]);
  assert.equal(Finder.setup("S5").layouts.length, 28);
  assert.equal(Finder.setup("S6").layouts.length, 28);
});

test("layouts: exactly the column sets that Rules.evaluate accepts (all 2^n subsets)", () => {
  for (const year of YEARS) {
    const mine = Finder.setup(year).layouts.map(l => [...l.cols].sort().join("")).sort();
    const truth = validSets[year].map(s => [...s].sort().join("")).sort();
    assert.deepEqual(mine, truth, year);
  }
});

test("layouts: best first (fewest study periods, then most Highers)", () => {
  const l = Finder.setup("S6").layouts;
  for (let i = 1; i < l.length; i++)
    assert.ok(l[i - 1].gaps.length < l[i].gaps.length ||
      (l[i - 1].gaps.length === l[i].gaps.length && l[i - 1].highers >= l[i].highers));
});

// ---------- fit ----------

test("fit: every single course fits on its own", () => {
  for (const year of YEARS) for (const n of names(year)) {
    const f = Finder.fit(year, [n]);
    assert.ok(f, `${year} ${n}`);
    assertSound(year, [n], f);
  }
});

test("fit: sound and complete on random want-lists, with the fewest study periods (brute force)", () => {
  for (const year of YEARS) {
    const pool = names(year);
    for (let t = 0; t < 150; t++) {
      const want = shuffle(pool).slice(0, 1 + rand(year === "S4" ? 7 : 6));
      const f = Finder.fit(year, want);
      const brute = bruteBest(year, want);
      assert.equal(f ? f.gaps.length : null, brute, `${year} ${want.join(", ")}`);
      if (f) assertSound(year, want, f);
    }
  }
});

test("fit: any part of a real valid timetable is found", () => {
  for (const year of YEARS) for (let t = 0; t < 300; t++) {
    const set = validSets[year][rand(validSets[year].length)];
    const full = fill(year, {}, set, true);
    if (!full || !Rules.evaluate(year, full).valid) continue;
    const all = Object.entries(full).map(([c, i]) => nameAt(year, c, i));
    const want = shuffle(all).slice(0, 1 + rand(all.length));
    const f = Finder.fit(year, want);
    assert.ok(f, `${year}: ${want.join(", ")} (from ${all.join(", ")})`);
    assertSound(year, want, f);
  }
});

test("fit: two courses of the same subject never fit together", () => {
  assert.equal(Finder.fit("S6", ["H English", "N5 English"]), null);
});

test("fit: S4 can't have Highers or S5/6-only courses", () => {
  assert.equal(Finder.fit("S4", ["H English"]), null);
  assert.equal(Finder.fit("S4", ["AH Chemistry"]), null);
  assert.ok(Finder.fit("S5", ["AH Chemistry"]));
});

test("fit: the screenshot timetable only fits one way", () => {
  const f = Finder.fit("S6", ["N5 HFT", "H Maths", "N5 D&M", "FA Business", "H Music"]);
  assert.deepEqual(f.cols, ["I", "K", "L", "A", "D"]);
  assert.equal(f.gaps.length, 4);
});

// ---------- find (priority order) ----------

test("find: strict priority — a course is only dropped if it can't fit with those above it", () => {
  for (const year of YEARS) {
    const pool = names(year);
    for (let t = 0; t < 120; t++) {
      const list = shuffle(pool);
      const ranked = list.slice(0, 1 + rand(7));
      const reserves = list.slice(7, 7 + rand(4));
      const { best, missing, alternatives } = Finder.find(year, ranked, reserves);
      const label = `${year} ${ranked.join(", ")} | ${reserves.join(", ")}`;
      assert.ok(best, label);
      assert.ok(best.names.includes(ranked[0]), label);
      assertSound(year, best.names, best);
      const kept = best.names;
      // Every ranked course that's missing can't join the kept ones ranked above it.
      ranked.forEach((n, i) => {
        if (kept.includes(n)) return;
        const above = kept.filter(k => ranked.indexOf(k) > -1 && ranked.indexOf(k) < i);
        assert.equal(Finder.fit(year, [...above, n]), null, `${label}: ${n} was dropped`);
      });
      // Every missing course can't join the result.
      missing.forEach(m => {
        assert.equal(Finder.fit(year, [...kept, m.name]), null, `${label}: ${m.name}`);
        assert.equal(Finder.fit(year, [...m.with, m.name]), null, `${label}: ${m.name} with ${m.with}`);
        if (m.why === "duplicate") assert.equal(Rules.subjectOf(m.with[0]), Rules.subjectOf(m.name));
        if (m.why === "clash") assert.ok(m.with.length >= 1 && m.with.length <= 2);
      });
      assert.deepEqual([...kept, ...missing.map(m => m.name)].sort(), [...new Set([...ranked, ...reserves])].sort());
      // Alternatives include a dropped ranked course and are real timetables.
      alternatives.forEach(a => {
        assertSound(year, a.names, a);
        assert.ok(a.gained.some(g => ranked.includes(g) && !kept.includes(g)), label);
      });
    }
  }
});

test("find: matches brute force over every subset for strict priority", () => {
  for (let t = 0; t < 40; t++) {
    const list = shuffle(names("S6"));
    const ranked = list.slice(0, 5 + rand(3)), reserves = list.slice(7, 7 + rand(4));
    const { best } = Finder.find("S6", ranked, reserves);
    const all = [...ranked, ...reserves];
    // Brute force: the best score over every subset — (ranked courses in order, reserves, -study periods).
    const keyOf = (want, g) => [...ranked.map(r => (want.includes(r) ? 1 : 0)), want.filter(w => reserves.includes(w)).length, -g];
    const better = (x, y) => { const i = x.findIndex((v, j) => v !== y[j]); return i >= 0 && x[i] > y[i]; };
    let top = null;
    for (let m = 1; m < 1 << all.length; m++) {
      const want = all.filter((_, i) => m >> i & 1);
      const g = bruteBest("S6", want);
      if (g !== null && (!top || better(keyOf(want, g), top))) top = keyOf(want, g);
    }
    assert.deepEqual(keyOf(best.names, best.gaps.length), top, ranked.join(", "));
  }
});

test("find: explains a clash and offers the swap", () => {
  // H Physics is only in K; FA Business is only in K too.
  const r = Finder.find("S6", ["FA Business", "H Physics"]);
  assert.deepEqual(r.best.names, ["FA Business"]);
  assert.deepEqual(r.missing, [{ name: "H Physics", reserve: false, why: "clash", with: ["FA Business"] }]);
  assert.equal(r.alternatives.length, 1);
  assert.deepEqual(r.alternatives[0].gained, ["H Physics"]);
  assert.deepEqual(r.alternatives[0].lost, ["FA Business"]);
});

test("find: same subject twice is a duplicate", () => {
  const r = Finder.find("S6", ["H English", "N5 English"]);
  assert.deepEqual(r.missing.map(m => [m.name, m.why, m.with]), [["N5 English", "duplicate", ["H English"]]]);
});

test("find: reserves fill spare columns but never push out a ranked course", () => {
  const r = Finder.find("S6", ["H Maths", "H English"], ["N5 Art", "N5 Music", "N5 French"]);
  assert.ok(r.best.names.includes("H Maths") && r.best.names.includes("H English"));
  assert.ok(r.best.names.length > 2);
});

// ---------- rearrange ----------

test("rearrange: nothing to do for the screenshot timetable", () => {
  const sel = { A: idx(DATA, "A", "N5 HFT"), I: idx(DATA, "I", "H Maths"), D: idx(DATA, "D", "N5 D&M"),
    K: idx(DATA, "K", "FA Business"), L: idx(DATA, "L", "H Music") };
  assert.equal(Finder.rearrange("S6", sel), null);
  assert.equal(Finder.rearrange("S6", {}), null);
});

test("rearrange: same courses, fewer study periods, never a level change", () => {
  let found = 0;
  for (const year of ["S5", "S6"]) for (let t = 0; t < 300; t++) {
    const set = validSets[year][rand(validSets[year].length)];
    const full = fill(year, {}, set, true);
    if (!full) continue;
    const before = Rules.evaluate(year, full);
    if (!before.valid) continue;
    const r = Finder.rearrange(year, full);
    if (!r) continue;
    found++;
    const want = Object.entries(full).map(([c, i]) => nameAt(year, c, i));
    assertSound(year, want, r);
    assert.ok(r.gaps.length < before.gaps.length);
  }
  assert.ok(found > 0, "expected some timetables that can be rearranged");
});
