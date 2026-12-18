// Builds the "Pupil Choices" tab: every pupil on the "Pull Through Info" tab
// in S3, S4 or S5 (the year groups making choices) joined to their row on the "Choices" tab by email.
// Used by tools/make_sheet.js (writes "sheet/Pupil Choices.csv") and the tests.
//
// Same rules as tools/sheet.js: standard functions only, one formula per row,
// fixed ranges, so it imports from CSV without #NAME? and also works in Excel.
//
// Rows are grouped: pupils who have submitted, then pupils who haven't (each in
// Pull Through Info order), then submissions whose email matches no pupil.
//
// Layout (row 1 = headers; rows 2…ROWS+1 = formulas):
//   A–G      Pull Through Info: Candidate Number … SIMD Band, then Email address
//   H        Status: Submitted / Not submitted / No match
//   I        Flag: anything that needs a look (bad code, year mismatch, no match…)
//   J        Choosing for (S4/S5/S6), from Choices
//   K–V      the course in each column, H I J K L A B C D E F G
//   W–AA     Check, Submitted, Times submitted, Other information, Code
//   AC–AD    Summary counts
//   AF–AO    helpers (see below)

const { buildSheet, ROWS: CHOICE_ROWS, letter } = require("./sheet");

const PTI = "'Pull Through Info'";
const CHOICES = "Choices";
const ROWS = 2000;   // Pull Through Info rows read (2–2001), and rows shown here
const SKIP_STAGES = [1, 2, 6];   // year groups not making choices, left out

// Pull Through Info columns, as they are in that tab.
const PTI_COLS = { "Candidate Number": "A", "Known As": "B", "Surname": "C", "Year/Stage": "D", "Reg. Class": "E", "Pupil's email address": "F", "SIMD Band": "G" };

function buildPupilSheet(ctx) {
  const choices = buildSheet(ctx);
  const cv = choices.visible;
  const cCol = name => letter(cv.indexOf(name));        // a column on the Choices tab
  const colIds = cv.slice(2, 14);
  const LAST = ROWS + 1, CLAST = CHOICE_ROWS + 1;

  const visible = ["Candidate Number", "Known As", "Surname", "Year/Stage", "Reg. Class", "SIMD Band", "Email address",
    "Status", "Flag", "Choosing for", ...colIds, "Check", "Submitted", "Times submitted", "Other information", "Code"];
  const col = name => letter(visible.indexOf(name));

  const S0 = visible.length + 1;                                       // AB blank, summary AC:AD
  const [sLabel, sVal] = [letter(S0), letter(S0 + 1)];
  const summary = ["Summary", "Pupils (S3–S5)", "Submitted", "Not submitted", "No match", "Flagged", "Rows left"];
  const sum = label => `$${sVal}$${summary.indexOf(label) + 1}`;

  const helper = ["Pull Through email", "Pull Through stage no.", "Making choices?", "Choices row", "Order",   // one per Pull Through Info row
    "Choices email", "No match?", "No-match no.",                                   // one per Choices row
    "Shows Pull Through row", "Shows Choices row"];                                      // one per row of this tab
  const H0 = S0 + 3;                                                   // AE blank
  const h = Object.fromEntries(helper.map((n, i) => [n, letter(H0 + i)]));
  const [pEmail, pStage, pIn, pCh, pPos, cEmail, cUn, cPos, oPti, oCh] = helper.map(n => h[n]);
  const range = (c, last = LAST) => `$${c}$2:$${c}$${last}`;
  const pti = name => `${PTI}!$${PTI_COLS[name]}$1:$${PTI_COLS[name]}$${LAST}`;
  const ch = name => `${CHOICES}!$${cCol(name)}$1:$${cCol(name)}$${CLAST}`;

  function rowFormulas(r) {
    const f = {};
    const P = `$${oPti}${r}`, C = `$${oCh}${r}`;

    // Helpers for Pull Through Info row r.
    f[pEmail] = `=TRIM(INDEX(${pti("Pupil's email address")}, ROW()) & "")`;
    f[pStage] = `=IFERROR(VALUE(SUBSTITUTE(UPPER(TRIM(INDEX(${pti("Year/Stage")}, ROW()) & "")), "S", "")), "")`;
    f[pIn] = `=IF(LEN(INDEX(${pti("Candidate Number")}, ROW()) & INDEX(${pti("Known As")}, ROW()) & INDEX(${pti("Surname")}, ROW()) & ${pEmail}${r}) = 0, "", IF(OR(${SKIP_STAGES.map(n => `${pStage}${r} = ${n}`).join(", ")}), "", 1))`;
    f[pCh] = `=IF(OR(${pIn}${r} <> 1, ${pEmail}${r} = ""), "", IFERROR(MATCH(${pEmail}${r}, ${ch("Email address")}, 0), ""))`;
    f[pPos] = `=IF(${pIn}${r} <> 1, "", IF(${pCh}${r} <> "", COUNT($${pCh}$2:${pCh}${r}), ${sum("Submitted")} + COUNT($${pIn}$2:${pIn}${r}) - COUNT($${pCh}$2:${pCh}${r})))`;

    // Helpers for Choices row r: a submission no pupil here matched.
    if (r <= CLAST) {
      f[cEmail] = `=INDEX(${ch("Email address")}, ROW()) & ""`;
      f[cUn] = `=IF(${cEmail}${r} = "", "", IF(COUNTIF(${range(pCh)}, ROW()) = 0, 1, ""))`;
      f[cPos] = `=IF(${cUn}${r} = 1, COUNT($${cUn}$2:${cUn}${r}), "")`;
    }

    // Which pupil / submission this row shows.
    f[oPti] = `=IFERROR(MATCH(ROW() - 1, ${range(pPos)}, 0) + 1, "")`;
    f[oCh] = `=IF(${P} <> "", INDEX($${pCh}$1:$${pCh}$${LAST}, ${P}), IFERROR(MATCH(ROW() - 1 - ${sum("Pupils (S3–S5)")}, ${range(cPos, CLAST)}, 0) + 1, ""))`;

    // Visible columns.
    for (const name of ["Candidate Number", "Known As", "Surname", "Year/Stage", "Reg. Class", "SIMD Band"])
      f[col(name)] = `=IF(${P} = "", "", INDEX(${pti(name)}, ${P}) & "")`;
    const email = `$${col("Email address")}${r}`;
    f[col("Email address")] = `=IF(${P} <> "", INDEX($${pEmail}$1:$${pEmail}$${LAST}, ${P}), IF(${C} <> "", INDEX(${ch("Email address")}, ${C}) & "", ""))`;
    f[col("Status")] = `=IF(${P} <> "", IF(${C} <> "", "Submitted", "Not submitted"), IF(${C} <> "", "No match", ""))`;

    const check = `$${col("Check")}${r}`, year = `$${col("Choosing for")}${r}`, stage = `INDEX($${pStage}$1:$${pStage}$${LAST}, ${P})`;
    const inPti = `MATCH(${email}, ${pti("Pupil's email address")}, 0)`;
    f[col("Flag")] = `=IF(${P} <> "", ` +
        `IF(${C} = "", IF(${email} = "", "No email on Pull Through Info", ""), ` +
        `IF(${check} <> "OK", "Code: " & IF(${check} = "", "no code", ${check}), ` +
        `IF(${stage} = "", "", IF(OR(${year} = "", ${year} = "S" & (${stage} + 1)), "", ` +
        `"Year: " & $${col("Year/Stage")}${r} & " pupil chose " & ${year})))), ` +
      `IF(${C} = "", "", IFERROR("Email is on Pull Through Info as " & INDEX(${pti("Year/Stage")}, ${inPti}), "Email not on Pull Through Info")))`;

    f[col("Choosing for")] = `=IF(${C} = "", "", INDEX(${ch("Year")}, ${C}) & "")`;
    for (const name of [...colIds, "Check", "Other information", "Code"])
      f[col(name)] = `=IF(${C} = "", "", INDEX(${ch(name)}, ${C}) & "")`;
    for (const name of ["Submitted", "Times submitted"])
      f[col(name)] = `=IF(${C} = "", "", INDEX(${ch(name)}, ${C}))`;
    return f;
  }

  const width = H0 + helper.length;
  const grid = Array.from({ length: LAST }, () => Array(width).fill(""));
  const colIndex = l => { let c = 0; for (const x of l) c = c * 26 + x.charCodeAt(0) - 64; return c - 1; };
  visible.forEach((n, i) => { grid[0][i] = n; });
  helper.forEach((n, i) => { grid[0][H0 + i] = n; });
  for (let r = 2; r <= LAST; r++) for (const [c, f] of Object.entries(rowFormulas(r))) grid[r - 1][colIndex(c)] = f;

  const summaryFormulas = {
    "Pupils (S3–S5)": `=COUNT(${range(pIn)})`,
    "Submitted": `=COUNT(${range(pCh)})`,
    "Not submitted": `=${sum("Pupils (S3–S5)")} - ${sum("Submitted")}`,
    "No match": `=COUNT(${range(cUn, CLAST)})`,
    "Flagged": `=COUNTIF(${range(col("Flag"))}, "?*")`,
    "Rows left": `=${ROWS} - ${sum("Pupils (S3–S5)")} - ${sum("No match")}`,
  };
  summary.forEach((label, i) => { grid[i][S0] = label; if (summaryFormulas[label]) grid[i][S0 + 1] = summaryFormulas[label]; });

  return {
    visible, helper, summary, grid, rowFormulas, formulas: rowFormulas(2), summaryFormulas,
    layout: { courses: [col(colIds[0]), col(colIds[colIds.length - 1])], status: col("Status"), flag: col("Flag"), submitted: col("Submitted"),
      summary: [sLabel, sVal], helpers: [h[helper[0]], h[helper[helper.length - 1]]] },
  };
}

module.exports = { buildPupilSheet, ROWS, PTI, PTI_COLS, SKIP_STAGES };
