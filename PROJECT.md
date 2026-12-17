# Interactive Columns — Project Plan

An interactive subject-choice builder for Senior Phase pupils. Pupils build a
valid timetable from the school's option columns. The builder produces a short
**choice code**, and a button opens the Google Form with that code already
filled in. A Google Sheet then turns each code back into subject names using
formulas only (no Apps Script).

- **Deliverable:** one self-contained HTML file (`public/index.html`), with no
  external dependencies, to embed in the school Google Site.
- **Source data:** the "Senior Columns" sheet of `PLHS_Draft_Columns_for_PTs.xlsx`.
- **Hosting:** this repo. `public/` auto-deploys to `timetable.reganhay.com`
  (see README). The school network blocks that domain, so pupils use a
  compact copy, `embed/embed.html`, pasted into Google Sites → Insert → Embed
  → *Embed code*.

---

## 1. Who uses it

Pupils use it in the year **before** the year they are choosing for:

| Pupil now in | Choosing for | Courses available |
|---|---|---|
| S3 | S4 | N5 columns A–G, row 5 only |
| S4 | S5 | Higher columns H–L, N5 columns A–G, and the S5/6-only courses (row 6) |
| S5 | S6 | Same as S5 |

The pupil picks their **current** year group first, and that controls what the
builder offers.

---

## 2. Timetable structure (32 periods per week)

| Periods | 1–4 | 5–6 | 7–8 | 9–12 | 13–16 | 17–18 | 19–20 | 21–24 | 25–28 | 29–30 | 31 | 32 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Higher (6 ppw)** | H | H | I | I | J | J | K | K | L | L | Core: SE | Core: S5/6 meet |
| **N5 (4 ppw)** | A | B | B | C | D | E | E | F | G | Core: PE | Core: SE | Core: RMPS |

Each column covers these periods:

| Column | Periods |
|---|---|
| H | 1–6 |
| I | 7–12 |
| J | 13–18 |
| K | 19–24 |
| L | 25–30 |
| A | 1–4 |
| B | 5–8 |
| C | 9–12 |
| D | 13–16 |
| E | 17–20 |
| F | 21–24 |
| G | 25–28 |

The resulting clashes are:

| Higher column | Clashes with |
|---|---|
| H | A, B |
| I | B, C |
| J | D, E |
| K | E, F |
| L | G |

- **Core for S5/S6:** periods 31 (SE) and 32 (S5/6 meet) only. Seniors do
  **not** have the N5-row PE core, so periods 29–30 are free if no Higher is
  taken in L.
- **Core for S4:** periods 29–30 (PE), 31 (SE) and 32 (RMPS).
- The D/S markers in sheet row 7 are ignored.

---

## 3. Rules (S5 / S6)

1. **Coverage:** each pupil chooses Highers and/or N5-structure courses so that
   periods 1–30 are covered, apart from the gaps allowed in rule 2. Periods
   31–32 are core and always covered.
2. **Gaps (study periods):** no more than **4 uncovered periods** in total,
   and **only gaps that no course can fill**. Every empty column that doesn't
   clash with a chosen column must be filled. In practice, study periods only
   appear where a Higher and an N5 column part-overlap.
   - Example: H (1–6) + C (9–12) leaves periods 7–8 empty, a 2-period gap.
     That's allowed because B and I both clash with something chosen.
   - Example: G (25–28) without L leaves periods 29–30 empty, a 2-period gap.
   - **Not allowed:** H + I + D + E + L with F empty. F is still free, so it
     must be filled rather than taken as 4 study periods.
   - Result: S5/S6 have 28 valid column patterns. 4 have no study periods,
     12 have 2, and 12 have 4 (always two separate 2-period gaps).
3. **No clashes:** columns whose periods overlap can't both be chosen. The UI
   greys them out rather than showing an error.
4. **One course per column.**
5. **No duplicate subjects:** the same subject can't be taken twice at any
   level. For example, H English (column H) and N5 English (column F) are not
   allowed together.
   - Subject identity is the course name with its level prefix removed, so
     `H English`, `L6 English`, `N5 English` and `AH English` all count as
     "English".
   - A per-course `subject` field in the data can override this where names
     differ (see §5).
   - **For now**, related but differently named courses count as different
     subjects, so a pupil may take both of each pair:
     - Maths / Apps Maths
     - Biology / Human Biology
     - Business / Business w. IT / FA Business

     Extra duplicate rules will be added via `subjectOverrides` once the
     school confirms them.
6. **Non-subjects are selectable** and work like any other course. These
   include COLLEGE, School of Rugby and Sports Coaching.
7. **Row-6 courses** (N5 Metalwork, AH Chemistry, etc.) fit into the N5 column
   above them, and only S5/S6 pupils see them.

The builder shows live status: periods covered, gap count, and whether the
timetable is valid. It enables the **Get my code** and **Submit** buttons only
once the timetable is valid.

### S4 rules (pupils currently in S3)

Pupils must choose **one course in every column A–G**, which covers periods
1–28 with no gaps. Core takes periods 29–32. They can't take Highers or row-6
(S5/6-only) courses.

---

## 4. The choice code

The code only has to be decoded reliably; it doesn't need to be readable.

```
 V  Y  H I J K L A B C D E F G  X
 │  │  └──────── 12 slots ─────┘ └ check character
 │  └ year being chosen for: 4, 5 or 6
 └ data version (A, B, C …)
```

- **Length:** 15 characters, e.g. `A5300A20000004K`. Each character comes from
  `0-9A-Z`.
- **Slots:** each slot holds the 1-based index of the chosen course within that
  column's list. `0` means no course in that column, and indexes run 1–9, then
  A–Z. That allows up to 35 courses per column.
- **Fixed positions:** each column always sits at the same character position,
  so the Sheet decodes it with `MID()` and a lookup. No splitting or parsing is
  needed.
- **Check character:** Luhn mod 36 over the first 14 characters.
  - Take each character's value (`0`–`9` = 0–9, `A`–`Z` = 10–35).
  - Multiply positions 2, 4, 6 … 14 by 2 and positions 1, 3, 5 … 13 by 1.
  - Add up `INT(p/36) + MOD(p,36)` for each product `p`.
  - The check value is `MOD(36 - MOD(sum,36), 36)`.

  This caught every single mistyped character and every swap of neighbouring
  characters in testing. The Sheet flags codes that fail the check.
- **Example:** `A5402560080000E` is version A, choosing for S5. The slots read
  H=4 (H English), J=2 (H Art), K=5 (H History), L=6 (H Maths) and C=8
  (N5 Physics); the other columns are 0. `E` is the check character.
- **On the page:** the code appears automatically in the status panel once the
  timetable is valid, with Copy and Submit buttons. Copy falls back to
  selecting the text if an embed blocks the clipboard. The code updates live
  if choices change.
  - On wide screens the panel sits on the right and stays in view while
    scrolling.
  - On phones it is stuck to the bottom of the screen.
- **Data version:** if the column lists are edited after codes have been
  issued, the version letter changes. The Sheet keeps one lookup table per
  version, so older codes still decode correctly.
  - **Rule for editors:** adding courses to the **end** of a column's list is
    safe. Re-ordering or removing courses requires bumping the version.

---

## 5. Editable data

All course data lives in one clearly marked block at the top of
`public/index.html`:

```js
const DATA = {
  version: "A",
  columns: {
    H: { level: "Higher", periods: [1,6],  courses: ["L6 Sports Coaching", "H HFT (Bi-level?)", ...] },
    A: { level: "N5",     periods: [1,4],  courses: [...], seniorOnly: ["N5 Metalwork", "AH Chemistry"] },
    ...
  },
  // optional overrides: course name → subject identity for the duplicate rule
  subjectOverrides: { "FA Business": "Business" },
  form: { url: "", codeEntryId: "" }
};
```

- Course names are copied **exactly** from the spreadsheet for now. The school
  will correct names later.
- The `(x2)` note on N5 Biology in column E only means there will be two
  classes, so the builder strips it from the displayed name.
- `node tools/make_sheet.js` regenerates the spreadsheet file
  (`sheet/Choices.csv`) from this data, so the Sheet stays in step with the
  page.

---

## 6. Google Form and Sheet

**Form**
- Requires sign-in, with email collection turned on so each response carries
  the pupil's Edubuzz email.
- One short-answer question, **Choice code**, validated by a regex for 15
  characters of `[0-9A-Z]`.
- The builder's **Submit my choices** button opens the form's *pre-filled
  link* with the code already in place (`…/viewform?usp=pp_url&entry.NNN=CODE`)
  in a new tab.

**Configured (step 5):** `DATA.form.url` is the form's `…/viewform`
address and `DATA.form.codeEntryId` is `entry.2111634487`. The converter
script keeps these when it regenerates the data. To switch to a different
form, get its pre-filled link (⋮ → Get pre-filled link) and update both
values.

**Sheet (step 6):** `sheet/Choices.csv` is imported once into the response
spreadsheet (File → Import → Insert new sheet(s), with "Convert text to
numbers, dates, and formulas" ticked). It adds a **Choices** tab. Full steps
are in `docs/sheet-setup.md`. The form's columns are A Timestamp, B Email
address, C Submit your code here, and D Other information (Optional).

**Choices tab** (formulas only, no Apps Script)
- One row per pupil, keeping only their newest submission.
- Uses only standard functions (INDEX, MATCH, VLOOKUP, COUNTIF, SUMPRODUCT),
  one formula per row with fixed ranges. Google-only features such as
  `ARRAYFORMULA`, `MAP` and open ranges show `#NAME?` after a CSV import.
- `tests/eval_sheet.py` recalculates the file in LibreOffice against real form
  responses as part of the test suite.
- Columns: Email, Year, then the course in each column H I J K L A B C D E F G.
  After those come Check (validates the check character), Submitted, Times
  submitted, Other information and Code.
- The course list it decodes with sits in hidden helper columns of the same
  tab. When the course list changes version, new rows are added below the old
  ones, so older codes still decode.

---

## 7. Build steps

We'll build one step at a time, and you review after each step.

| # | Step | Output |
|---|---|---|
| 1 | **Data:** transcribe "Senior Columns" into the `DATA` block, and add a small Python script that regenerates it from the xlsx. | `DATA` block, `tools/xlsx_to_data.py` |
| 2 | **Rules engine:** the period map and functions for clashes, gaps, duplicates and validity, as plain JS with Node tests. | rules plus `tests/` |
| 3 | **Builder UI:** year picker, 32-period timetable grid, column cards with course pickers, live status bar, greyed-out clashes. Works on phones and Chromebooks. | working page |
| 4 | **Code:** encode and decode, check character, copy button, and round-trip tests. | code panel |
| 5 | **Form link:** you create the form and share its pre-filled link; I wire up the Submit button. | live submit |
| 6 | **Sheet:** a ready-made **Choices** tab (`sheet/Choices.csv`) with all the formulas and the course list. It's imported once into the response spreadsheet. | `sheet/Choices.csv`, `docs/sheet-setup.md` |
| 7 | **Embed:** the school network blocks reganhay.com, so `embed/embed.html` is pasted into Google Sites as embed code. It's a minified copy of the page, about 30 KB, built by `tools/build_embed.js`. The page switches to a compact look inside the Site. It has been tested in sandboxed frames; the final check is a real pupil on a school Chromebook. | `embed/embed.html`, `docs/google-sites.md` |

### V2: Pick subjects

| # | Step | Output |
|---|---|---|
| 8 | **Finder logic:** a `FINDER` block fits a ranked list of exact courses (up to 7) plus up to 3 reserves into the best timetable. Strict priority (a course is only dropped if it can't fit with those above it), then most reserves, fewest study periods, most Highers. Explains dropped courses (same subject, clash, no room) and offers one swap per dropped course. Tested against `Rules.evaluate` and an independent brute force. | `FINDER` block, `tests/finder.test.js` |
| 9 | **Pick subjects view:** a *Pick subjects / Pick columns* switch (subjects first). The list is applied to the timetable live; free columns can still be tapped. Add-a-course dialog with search and "won't fit" hints. | `public/index.html` |
| 10 | **Rearrange tip:** when the same courses fit other columns with fewer study periods, the status panel offers to move them (columns only, never levels), with Undo. | `public/index.html` |
| 11 | **Embed:** the build stores courses as plain strings and minifies harder; the size cap is now 50 KB (Google publishes no limit). | `tools/build_embed.js`, `tests/embed.test.js` |

The choice code, form link and Choices sheet are unchanged, so V1 codes still
decode.

---

### Running the tests

```
node --test 'tests/*.test.js'
```

The tests load the `DATA`, `RULES`, `CODE` and `FINDER` blocks straight from
`public/index.html`, so they check the exact code that ships. Run them after
editing the course data or the rules.

## 8. Open questions

- **Q1:** Which differently named courses count as the same subject (see §3,
  rule 5)? Currently all are allowed together. This is waiting on school
  confirmation.
