// Run with: node --test 'tests/*.test.js'
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, idx } = require("./load");

const { DATA, Rules, Code } = load();
const A = Code.ALPHABET;

// Simple seeded random so failures are reproducible.
let seed = 12345;
const rand = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };

/** The check exactly as the Google Sheet will compute it (step 6):
    position i (1-based) of the first 14 chars has factor 2 if i is even, else 1;
    sum INT(p/36)+MOD(p,36); check = MOD(36 - MOD(sum,36), 36). */
function sheetCheck(code) {
  let sum = 0;
  for (let i = 1; i <= 14; i++) {
    const p = (i % 2 === 0 ? 2 : 1) * A.indexOf(code[i - 1]);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return A[(36 - (sum % 36)) % 36];
}

test("format: 15 chars = version, year, 12 slots in H I J K L A B C D E F G order, check", () => {
  const sel = { H: idx(DATA, "H", "H English"), C: idx(DATA, "C", "AH Maths"), G: idx(DATA, "G", "N5 Music") };
  const code = Code.encode("S5", sel);
  assert.equal(code.length, 15);
  assert.match(code, /^[0-9A-Z]{15}$/);
  assert.equal(code[0], DATA.version);
  assert.equal(code[1], "5");
  assert.equal(code.slice(2, 14), "4000000F000" + "4");   // H=4, C=15 (F), G=4
  assert.equal(code[14], sheetCheck(code));
});

test("round trip: random selections in every year decode back exactly", () => {
  for (let n = 0; n < 3000; n++) {
    const year = ["S4", "S5", "S6"][rand(3)];
    const sel = {};
    Rules.columnsFor(year).forEach(c => {
      if (rand(3)) sel[c.id] = Rules.coursesFor(year, c.id)[rand(Rules.coursesFor(year, c.id).length)].index;
    });
    const code = Code.encode(year, sel);
    const back = Code.decode(code);
    assert.equal(back.ok, true, back.error);
    assert.equal(back.year, year);
    assert.deepEqual(back.selection, sel);
    assert.equal(code[14], sheetCheck(code), "JS and Sheet check disagree");
  }
});

test("round trip: every valid column pattern with first-choice courses", () => {
  // Builds one valid timetable per pattern (choosing courses that avoid duplicate subjects).
  let count = 0;
  for (const year of ["S4", "S5"]) {
    const ids = Rules.columnsFor(year).map(c => c.id);
    for (let m = 1; m < 1 << ids.length; m++) {
      const sel = {}, used = new Set();
      ids.forEach((id, i) => {
        if (!(m >> i & 1)) return;
        const c = Rules.coursesFor(year, id).find(x => !used.has(x.subject));
        used.add(c.subject); sel[id] = c.index;
      });
      if (!Rules.evaluate(year, sel).valid) continue;
      count++;
      assert.deepEqual(Code.decode(Code.encode(year, sel)).selection, sel);
    }
  }
  assert.equal(count, 1 + 28);
});

test("decode accepts lowercase, spaces and dashes", () => {
  const code = Code.encode("S6", { A: 13, L: 7 });
  const messy = code.toLowerCase().replace(/(.{5})/g, "$1 - ");
  assert.deepEqual(Code.decode(messy).selection, { A: 13, L: 7 });
});

test("check character catches every single mistyped character", () => {
  for (let n = 0; n < 50; n++) {
    const sel = {}; DATA.columns.forEach(c => { if (rand(2)) sel[c.id] = 1 + rand(c.courses.length); });
    const code = Code.encode("S5", sel);
    for (let i = 0; i < 15; i++) for (const ch of A) {
      if (ch === code[i]) continue;
      const bad = code.slice(0, i) + ch + code.slice(i + 1);
      assert.equal(Code.decode(bad).ok, false, `${bad} slipped through`);
    }
  }
});

test("check character catches nearly all swapped neighbours", () => {
  let swaps = 0, caught = 0;
  for (let n = 0; n < 500; n++) {
    const sel = {}; DATA.columns.forEach(c => { if (rand(2)) sel[c.id] = 1 + rand(c.courses.length); });
    const code = Code.encode(["S4", "S5", "S6"][rand(3)], sel);
    for (let i = 0; i < 14; i++) {
      if (code[i] === code[i + 1]) continue;
      swaps++;
      const bad = code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2);
      if (!Code.decode(bad).ok) caught++;
    }
  }
  assert.ok(caught / swaps > 0.95, `only caught ${caught}/${swaps}`);
});

test("decode rejects bad codes with a helpful message", () => {
  const good = Code.encode("S5", { H: 1 });
  const fixCheck = s => s.slice(0, 14) + Code.checkChar(s.slice(0, 14));
  const cases = [
    [good.slice(0, 14), /15 characters/],
    [good.slice(0, 13) + "!" + good[14], /letters A–Z and digits/],
    [fixCheck("Z" + good.slice(1)), /version Z/],
    [fixCheck(good[0] + "7" + good.slice(2)), /year group/],
    [fixCheck(good.slice(0, 2) + "Z" + good.slice(3)), /Column H has no course number 35/],
  ];
  for (const [code, msg] of cases) {
    const r = Code.decode(code);
    assert.equal(r.ok, false, code);
    assert.match(r.error, msg, code);
  }
  const typo = good.slice(0, 5) + (good[5] === "1" ? "2" : "1") + good.slice(6);
  assert.match(Code.decode(typo).error, /typing mistake/);
});

test("encode refuses indexes that don't fit in one character", () => {
  assert.throws(() => Code.encode("S5", { H: 36 }));
});

test("formLink pre-fills the code into the Google Form", () => {
  const code = Code.encode("S5", { H: 4, C: 8, J: 2, K: 5, L: 6 });
  const url = new URL(Code.formLink(code));
  assert.equal(url.origin + url.pathname, DATA.form.url);
  assert.equal(url.searchParams.get("usp"), "pp_url");
  assert.equal(url.searchParams.get(DATA.form.codeEntryId), code);
});

test("formLink is empty when no form is set up", () => {
  const { Code: C } = load({ form: { url: "", codeEntryId: "" } });
  assert.equal(C.formLink("A5402560080000E"), "");
});
