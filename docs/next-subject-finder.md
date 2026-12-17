# Brief: "Where can I take…?" subject finder

This brief is for starting a **new chat**. It explains the project as it stands
at **V1** and describes the next feature to build. Read it fully before
changing anything.

---

## 1. The project in one paragraph

**Interactive Columns** is a subject-choice builder for a Scottish secondary
school. Pupils in S3, S4 and S5 choose their courses for the following year by
filling a 32-period timetable from option columns. Higher columns take 6
periods and National 5 columns take 4, so choices clash. The builder enforces
the rules and produces a **15-character choice code**. A **Submit my choices**
button opens a Google Form with the code pre-filled. A **Choices** tab in the
form's response spreadsheet decodes every code back into courses using plain
formulas. V1 is finished, tested end to end by the user, and live on the
school Google Site.

- **Repo:** `reganhay/Interactive-Columns`. `main` is current; the **`v1`**
  branch is a frozen snapshot of V1 (commit `658f91d`).
- **Hosted copy:** `https://timetable.reganhay.com` (Cloudflare; every push to
  `main` deploys `public/`). **The school network blocks this domain.**
- **What pupils actually use:** `embed/embed.html`, pasted into Google Sites
  as *Embed code*.

## 2. How the user likes to work

- Agree the plan and steps first, then **build one step at a time**, and
  report after each step.
- Work on a branch. **Push to `main` only when the user says "push to main".**
- Ask questions when something is genuinely unclear. The user answers quickly.
- Show screenshots of UI changes (desktop, Chromebook 1366×657 and phone).
- Be honest about what was and wasn't tested.

## 3. Files

| Path | What it is |
|---|---|
| `PROJECT.md` | Original plan, rules and design decisions (V1). |
| `public/index.html` | **The whole app, in one file** (about 47 KB). Script blocks, in order: `DATA` (course data), `RULES` (timetable rules), `CODE` (choice code), `APP` (page behaviour). |
| `embed/embed.html` | Minified copy for Google Sites (about 30 KB). **Must be rebuilt after any change to `public/index.html`**: run `node tools/build_embed.js` (first time: `cd tools && npm install`). |
| `sheet/Choices.csv` | Tab imported into the response spreadsheet. Regenerate with `node tools/make_sheet.js` if the course data changes. |
| `tools/xlsx_to_data.py` | Rebuilds the `DATA` block from the school's columns spreadsheet. |
| `tools/build_embed.js`, `tools/sheet.js`, `tools/make_sheet.js` | Build scripts. `tools/package.json` pins `html-minifier-terser@7.2.0`. It's kept out of the repo root so the Cloudflare build is unaffected. |
| `tests/` | `node --test 'tests/*.test.js'`. 53 tests across `rules`, `code`, `sheet` and `embed`. The tests load the `DATA`, `RULES` and `CODE` blocks straight from `public/index.html` (`tests/load.js`). `tests/eval_sheet.py` recalculates the sheet in LibreOffice. `tests/embed.test.js` runs the embed in a sandboxed iframe with Playwright. |
| `docs/google-sites.md`, `docs/sheet-setup.md` | User-facing setup guides. |

## 4. Timetable model (in `DATA` and `RULES`)

- 32 periods. **Higher** columns H, I, J, K, L take 6 periods each. **N5**
  columns A to G take 4 periods each.
- Clashes: H blocks A and B; I blocks B and C; J blocks D and E; K blocks E
  and F; L blocks G.
- **Core periods:**
  - S5/S6: periods 31 (SE) and 32 (S5/6 meet).
  - S4: periods 29–30 (PE), 31 (SE) and 32 (RMPS).
- **Year groups.** The pupil picks their *current* year; the builder works
  with the *target* year:

  | Current year | Target year | Can choose |
  |---|---|---|
  | S3 | S4 | N5 columns A–G only, and must fill all 7. No S5/6-only courses. |
  | S4 | S5 | Highers, N5s and S5/6-only (`seniorOnly`) courses. |
  | S5 | S6 | Same as S5. |

- **Rules for S5/S6:**
  - Cover periods 1–30, with at most **4 study periods**.
  - Study periods are allowed only where nothing can fill them. Every empty
    column that doesn't clash with a choice must be filled.
  - This gives **28 valid column patterns** (S4 has exactly 1, A–G).
- **No duplicate subjects at any level.** `Rules.subjectOf()` strips level
  prefixes and notes, so "H English", "N5 English" and "AH English" are all
  "english". `DATA.subjectOverrides` can merge differently named courses.
  Maths/Apps Maths, Biology/Human Biology and the Business courses are
  **currently allowed together**, pending school confirmation.
- **Size of the data:** 139 courses in 12 columns.
  - S4: 45 distinct course names (41 subjects).
  - S5/S6: 84 distinct course names (46 subjects).
- **Many courses run in several columns.** Examples:
  - N5 English: all of A–G.
  - H English: H, I, J, K.
  - N5 Biology: A, B, C, E, F.
  - N5 Maths: B, C, E, F.
- **Useful `Rules` functions:**
  - `columnsFor(year)` and `coursesFor(year, colId)`; courses carry a 1-based
    `index`, which is their code index.
  - `evaluate(year, selection)` returns `{ slots, gaps, problems, valid }`.
  - `options(year, selection)` returns `{ columns: [{ clashesWith, courses: [{ disabled, reason }] }], unavoidableGaps, stuck }`.
  - A **selection** is `{ colId: courseIndex }`, e.g. `{ H: 4, C: 8 }`.
- **Choice code:** version letter + target year digit + 12 slots (in the order
  H I J K L A B C D E F G; `0` = empty, otherwise the course index) + a Luhn
  mod-36 check character. **Don't change the code format for this feature.**

## 5. Constraints that must hold

1. **Single self-contained HTML file:** no external scripts, fonts or
   requests. Everything is inline.
2. **`embed/embed.html` must stay under 40 KB.** `tests/embed.test.js`
   enforces this; it's about 30 KB now. Google Sites limits are unknown, so
   keep it lean.
3. **It must work inside the Google Sites sandboxed iframe:**
   - `localStorage` may be unavailable, so wrap every use in `try`/`catch`.
   - Popups open in a new tab.
   - The page detects the frame and adds `.embedded` to `<html>`.
4. **Layout:**
   - On a Chromebook (1366×657) the code and **Submit** button must be visible
     without scrolling.
   - On phones the status/code panel is pinned to the bottom of the screen.
   - No sideways scrolling.
5. **Light theme only.** It sits in a white Google Site.
6. **Keep the existing code format, form link and sheet working.** V1 codes
   must still decode.
7. After any change: run all tests, rebuild `embed/embed.html`, and confirm
   the embed tests pass.

---

## 6. The feature: "Where can I take…?" subject finder

### Problem

Pupils think in subjects ("I want English, Maths, Chemistry and Physics"),
not in columns. Today they must discover by trial and error which columns
offer each course, and whether those columns clash. That's the hardest part of
using the builder.

### Goal

A pupil lists the courses they want. The builder shows the timetable layouts
that include **all** of them, and loads the one they pick into the normal
builder. The pupil then fills any remaining columns as usual.

### Proposed design (to confirm with the user before building)

**Entry point:**
- A "Find by subject" mode or toggle alongside the existing "Pick your
  columns" view, after the year is chosen.
- In that mode the pupil adds courses to a "My courses" list: a searchable
  list or chips, grouped by level (Advanced Higher, Higher, National 5,
  Other).
- Only courses available to their target year are listed. S5/6-only courses
  are hidden for S4.

**What a want-list item is.** Recommended: an **exact course name** such as
"H Chemistry", so the level is explicit, since the same subject can come at
different levels. A possible extension: "any level of Chemistry".

**The search:**
- For each valid column pattern (28 for S5/S6, 1 for S4), find an assignment
  of the wanted courses to **distinct** columns in the pattern that offer
  them. This is a tiny bipartite matching; brute force is fine.
- Also respect the duplicate-subject rule (two wanted courses of the same
  subject can't both be chosen).
- Valid patterns can be generated from `Rules.evaluate` over all column
  subsets (2^12 = 4,096; precompute once per year), or derived another way.
- Remaining columns in the pattern are left for the pupil to choose. Check
  each still has at least one course that doesn't duplicate a wanted subject.

**Results:**
- Group results by where the wanted courses go, since many patterns give the
  same placement with different free columns.
- Show each option as a compact mini-timetable or a list ("H Chemistry in
  column J · N5 Physics in C · …"), with the number of study periods and the
  number of columns still to choose.
- Rank by fewest study periods first, then fewest columns left to choose.
  Cap the visible list (e.g. 6) with "show more".

**If nothing fits:**
- Say so clearly.
- Show the closest options: the most wanted courses that fit together, naming
  which course couldn't fit and why (e.g. "H Physics and H Chemistry are only
  in columns K and J, which…").
- This matters more than the happy path. Pupils will often ask for
  impossible combinations.

**Using a result:** "Use this timetable" loads the placement into the existing
builder state and returns to the column view. The status panel then guides
them to fill the remaining columns, as it does today.

**Live hints (nice to have):** while picking, grey out or flag courses that
can no longer fit with the current want-list.

### Acceptance criteria

- [ ] Works for S4 (single pattern A–G), S5 and S6, including S5/6-only courses.
- [ ] Every result, once filled, can become a **valid** timetable under the
      existing rules. Test this exhaustively against `Rules.evaluate`.
- [ ] Every combination that has a valid timetable is found. Test against
      brute force on random want-lists.
- [ ] Impossible requests give a clear message and the closest alternatives.
- [ ] "Use this timetable" produces a selection that `Rules.evaluate`
      accepts, with no clashes or duplicates.
- [ ] Usable on a phone and a Chromebook, and works in the sandboxed embed.
- [ ] `embed/embed.html` stays under 40 KB.
- [ ] Code format, form link and sheet are unchanged; V1 codes still decode.
- [ ] All existing tests pass, plus new tests for the finder (pure logic in
      its own script block, e.g. `FINDER`, loaded by `tests/load.js` like
      `RULES`).

### Questions to ask the user before building

1. **Want-list granularity:** exact courses ("H Chemistry"), or subjects with
   an optional level ("Chemistry, any level")?
2. **Where it lives:** a separate "Find by subject" view, or a panel within
   the current builder?
3. **How many courses can be listed:** up to the number of columns they'll
   take (5 Highers, or 7 for S4)? Or allow fewer, with the rest picked
   manually afterwards?
4. **Ranking:** prefer fewer study periods? Prefer Highers over N5s for S5/S6?
5. **Course notes:** should non-subject options (COLLEGE, School of Rugby,
   Sports Coaching) appear in the finder?

### Suggested build steps

1. **Finder logic** (`FINDER` block): pattern list per year, matching,
   grouping and ranking, nearest alternatives. Add tests, including
   exhaustive cross-checks against `Rules`.
2. **UI:** want-list picker, results list, "Use this timetable", empty and
   impossible states. Desktop, Chromebook and phone screenshots.
3. **Embed:** rebuild, check size, run sandbox tests, update the docs.
   Then wait for "push to main".
