// Builds the "Choices" tab for the pupil response spreadsheet.
// Used by tools/make_sheet.js (writes sheet/Choices.csv) and the tests.
//
// Only standard spreadsheet functions are used (INDEX, MATCH, VLOOKUP, COUNTIF,
// SUMPRODUCT…), one formula per row with fixed ranges. Google-only features such
// as ARRAYFORMULA, MAP or open ranges like B2:B show #NAME? when a CSV is imported,
// so they are deliberately avoided.
//
// Layout (row 1 = headers; rows 2…ROWS+1 = formulas):
//   A        Email address
//   B        Year (S4/S5/S6)
//   C–N      the course in each column, in code order H I J K L A B C D E F G
//   O        Check (OK, or why the code can't be read)
//   P        Submitted (time of the newest submission)
//   Q        Times submitted
//   R        Other information
//   S        Code (tidied)
//   U–X      helpers, one per response row: email, newest?, pupil number, source row
//   Z–AA     lookup table (Key = version + column + code character, Course)

const RESPONSES = "'Form responses 1'";
const ROWS = 1500;            // pupils shown, and form responses read (rows 2–1501)
const LOOKUP_ROWS = 1000;     // room in Z:AA for course lists (several versions)

const letter = n => { let s = ""; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

function buildSheet({ DATA, Code }) {
  const colIds = DATA.columns.map(c => c.id);
  const ALPHA = Code.ALPHABET;
  const LAST = ROWS + 1;                       // last response row read
  const R = RESPONSES;

  const visible = ["Email address", "Year", ...colIds, "Check", "Submitted", "Times submitted", "Other information", "Code"];
  const col = name => letter(visible.indexOf(name));
  const helper = ["Response email", "Newest?", "Pupil no.", "Source row"];
  const H0 = visible.length + 1;                                  // T left blank
  const [hEmail, hNewest, hRank, hSrc] = helper.map((_, i) => letter(H0 + i));   // U V W X
  const L0 = H0 + helper.length + 1;                              // Y left blank
  const [lK, lN] = [letter(L0), letter(L0 + 1)];                  // Z AA
  const LOOK = `$${lK}$2:$${lN}$${LOOKUP_ROWS}`, KEYS = `$${lK}$2:$${lK}$${LOOKUP_ROWS}`;

  const lookup = [];
  DATA.columns.forEach(c => c.courses.forEach((course, i) => lookup.push([DATA.version + c.id + ALPHA[i + 1], course.name])));

  const S = col("Code"), O = col("Check"), E = col("Email address");

  /** Formulas for sheet row r (2…LAST). */
  function rowFormulas(r) {
    const code = `$${S}${r}`, src = `$${hSrc}${r}`;
    // Check character (Luhn mod 36), same as Code.checkChar in the page.
    const val = n => `(FIND(MID(${code}, ROW($1:$${n}), 1), "${ALPHA}") - 1)`;
    const prod = `(2 - MOD(ROW($1:$14), 2)) * ${val(14)}`;
    const check = `MID("${ALPHA}", MOD(36 - MOD(SUMPRODUCT(INT(${prod} / 36) + MOD(${prod}, 36)), 36), 36) + 1, 1)`;
    const f = {
      // helpers: look at form response row r
      [hEmail]: `=INDEX(${R}!$B$1:$B$${LAST}, ROW()) & ""`,
      [hNewest]: `=IF(${hEmail}${r} = "", "", IF(COUNTIF(${R}!$B${r + 1}:$B$${LAST + 1}, ${hEmail}${r}) = 0, 1, ""))`,
      [hRank]: `=IF(${hNewest}${r} = 1, COUNT($${hNewest}$2:${hNewest}${r}), "")`,
      [hSrc]: `=IFERROR(MATCH(ROW() - 1, $${hRank}$2:$${hRank}$${LAST}, 0) + 1, "")`,
      // visible: pupil number r-1
      [E]: `=IF(${src} = "", "", INDEX(${R}!$B$1:$B$${LAST}, ${src}))`,
      [S]: `=IF(${src} = "", "", UPPER(SUBSTITUTE(SUBSTITUTE(TRIM(INDEX(${R}!$C$1:$C$${LAST}, ${src}) & ""), " ", ""), "-", "")))`,
      [O]: `=IF(${code} = "", "", IF(LEN(${code}) <> 15, "Not a valid code", IF(SUMPRODUCT(--ISERROR(FIND(MID(${code}, ROW($1:$15), 1), "${ALPHA}"))) > 0, "Not a valid code", IF(${check} <> RIGHT(${code}, 1), "Typing mistake", IF(COUNTIF(${KEYS}, LEFT(${code}, 1) & "*") = 0, "Unknown version", "OK")))))`,
      [col("Year")]: `=IF($${O}${r} = "OK", "S" & MID(${code}, 2, 1), "")`,
      [col("Submitted")]: `=IF(${src} = "", "", INDEX(${R}!$A$1:$A$${LAST}, ${src}))`,
      [col("Times submitted")]: `=IF(${src} = "", "", COUNTIF(${R}!$B$2:$B$${LAST}, $${E}${r}))`,
      [col("Other information")]: `=IF(${src} = "", "", INDEX(${R}!$D$1:$D$${LAST}, ${src}) & "")`,
    };
    colIds.forEach((id, i) => {
      const c = letter(2 + i);
      f[c] = `=IF($${O}${r} <> "OK", "", IFERROR(VLOOKUP(LEFT(${code}, 1) & ${c}$1 & MID(${code}, ${3 + i}, 1), ${LOOK}, 2, FALSE), ""))`;
    });
    return f;
  }

  const width = L0 + 2;
  const grid = Array.from({ length: LAST }, () => Array(width).fill(""));
  const colIndex = l => { let c = 0; for (const ch of l) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  visible.forEach((h, i) => { grid[0][i] = h; });
  helper.forEach((h, i) => { grid[0][H0 + i] = h; });
  grid[0][L0] = "Key"; grid[0][L0 + 1] = "Course";
  for (let r = 2; r <= LAST; r++) for (const [c, f] of Object.entries(rowFormulas(r))) grid[r - 1][colIndex(c)] = f;
  lookup.forEach(([k, n], i) => { grid[i + 1][L0] = k; grid[i + 1][L0 + 1] = n; });

  return {
    visible, helper, lookup, grid, rowFormulas, formulas: rowFormulas(2),
    layout: { first: letter(2), last: letter(1 + colIds.length), code: S, check: O, helper: [hEmail, hNewest, hRank, hSrc], lookup: [lK, lN] },
  };
}

const csvCell = v => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const toCSV = grid => grid.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";

/** A few valid codes and what they should decode to, for testing the Sheet. */
function testCodes({ DATA, Code }) {
  const pick = (c, n) => DATA.columns.find(x => x.id === c).courses.findIndex(x => x.name === n) + 1;
  return [
    ["S5", { H: "H English", J: "H Art", K: "H History", L: "H Maths", C: "N5 Physics" }],
    ["S4", { A: "N5 History", B: "N5 French", C: "N5 Physics", D: "N5 Geography", E: "N5 Chemistry", F: "N5 Biology", G: "N5 English" }],
    ["S6", { I: "H Maths", A: "AH Chemistry", D: "AH Geography", E: "AH Modern Studies", F: "AH Music", G: "AH English" }],
  ].map(([year, names]) => {
    const selection = Object.fromEntries(Object.entries(names).map(([c, n]) => [c, pick(c, n)]));
    return { year, names, selection, code: Code.encode(year, selection) };
  });
}

module.exports = { buildSheet, toCSV, testCodes, ROWS, RESPONSES, letter };
