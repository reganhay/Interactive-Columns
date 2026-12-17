// Builds the "Choices" tab for the pupil response spreadsheet.
// Used by tools/make_sheet.js (writes sheet/Choices.csv) and tests/sheet.test.js.
//
// Layout of the tab (row 1 headers, formulas in row 2 that fill their whole column):
//   A        Email address
//   B        Year (S4/S5/S6)
//   C–N      the course in each column, in code order H I J K L A B C D E F G
//   O        Check (OK, or why the code can't be read)
//   P        Submitted (time of the newest submission)
//   Q        Times submitted
//   R        Other information
//   S        Code (tidied)
//   U–X      helper: newest response per pupil (Timestamp, Email, Code, Other)
//   Z–AA     helper: lookup table (Key = version + column + code character, Course)

const RESPONSES = "'Form responses 1'";
const ROWS = 1500;   // rows in the tab, so results have room to fill in

const letter = n => { let s = ""; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

function buildSheet({ DATA, Code }) {
  const colIds = DATA.columns.map(c => c.id);
  const ALPHA = Code.ALPHABET;

  const visible = ["Email address", "Year", ...colIds, "Check", "Submitted", "Times submitted", "Other information", "Code"];
  const col = name => letter(visible.indexOf(name));            // e.g. col("Check") → "O"
  const first = letter(2), last = letter(2 + colIds.length - 1);  // C, N
  const helper = ["Latest: Timestamp", "Latest: Email", "Latest: Code", "Latest: Other information"];
  const H0 = visible.length + 1;                                  // leave one blank column (T)
  const [hT, hE, hC, hO] = helper.map((_, i) => letter(H0 + i));  // U V W X
  const L0 = H0 + helper.length + 1;                              // leave one blank column (Y)
  const [lK, lN] = [letter(L0), letter(L0 + 1)];                  // Z AA

  const lookup = [];
  DATA.columns.forEach(c => c.courses.forEach((course, i) => lookup.push([DATA.version + c.id + ALPHA[i + 1], course.name])));

  const CHECK = `ARRAYFORMULA(LET(chars, "${ALPHA}", pos, SEQUENCE(14), prod, (2 - MOD(pos, 2)) * (FIND(MID(code, pos, 1), chars) - 1), MID(chars, MOD(36 - MOD(SUM(INT(prod / 36) + MOD(prod, 36)), 36), 36) + 1, 1)))`;
  const C = col("Code"), K = col("Check");
  const formulas = {
    [`${hT}2`]: `=IFERROR(SORTN(SORT(FILTER(${RESPONSES}!A2:D, ${RESPONSES}!B2:B <> ""), 1, FALSE), 9^9, 2, 2, TRUE), "")`,
    [`${C}2`]: `=ARRAYFORMULA(IF(${hE}2:${hE} = "", "", UPPER(REGEXREPLACE(TO_TEXT(${hC}2:${hC}), "[\\s-]", ""))))`,
    [`${K}2`]: `=MAP(${C}2:${C}, LAMBDA(code, IF(code = "", "", IF(NOT(REGEXMATCH(code, "^[0-9A-Z]{15}$")), "Not a valid code", IF(${CHECK} <> RIGHT(code, 1), "Typing mistake", IF(COUNTIF(${lK}2:${lK}, LEFT(code, 1) & "*") = 0, "Unknown version", "OK"))))))`,
    [`${col("Email address")}2`]: `=ARRAYFORMULA(IF(${hE}2:${hE} = "", "", ${hE}2:${hE}))`,
    [`${col("Year")}2`]: `=ARRAYFORMULA(IF(${K}2:${K} = "OK", "S" & MID(${C}2:${C}, 2, 1), ""))`,
    [`${first}2`]: `=ARRAYFORMULA(IF(${K}2:${K} <> "OK", "", IFERROR(VLOOKUP(LEFT(${C}2:${C}, 1) & ${first}1:${last}1 & MID(${C}2:${C}, SEQUENCE(1, ${colIds.length}, 3), 1), ${lK}2:${lN}, 2, FALSE), "")))`,
    [`${col("Submitted")}2`]: `=ARRAYFORMULA(IF(${hE}2:${hE} = "", "", ${hT}2:${hT}))`,
    [`${col("Times submitted")}2`]: `=MAP(${hE}2:${hE}, LAMBDA(email, IF(email = "", "", COUNTIF(${RESPONSES}!B2:B, email))))`,
    [`${col("Other information")}2`]: `=ARRAYFORMULA(IF(${hE}2:${hE} = "", "", ${hO}2:${hO} & ""))`,
  };

  // Grid of cell values (strings); formulas start with "=".
  const width = L0 + 2;
  const grid = Array.from({ length: ROWS }, () => Array(width).fill(""));
  visible.forEach((h, i) => { grid[0][i] = h; });
  helper.forEach((h, i) => { grid[0][H0 + i] = h; });
  grid[0][L0] = "Key"; grid[0][L0 + 1] = "Course";
  lookup.forEach(([k, n], i) => { grid[i + 1][L0] = k; grid[i + 1][L0 + 1] = n; });
  const index = ref => { const m = ref.match(/^([A-Z]+)(\d+)$/); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return [Number(m[2]) - 1, c - 1]; };
  for (const [ref, f] of Object.entries(formulas)) { const [r, c] = index(ref); grid[r][c] = f; }

  return { visible, helper, lookup, formulas, grid, layout: { first, last, code: C, check: K, helper: [hT, hE, hC, hO], lookup: [lK, lN] } };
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

module.exports = { buildSheet, toCSV, testCodes, ROWS, RESPONSES };
