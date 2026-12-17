#!/usr/bin/env python3
"""Regenerate the DATA block in public/index.html from the columns spreadsheet.

Usage:
    python3 tools/xlsx_to_data.py PATH/TO/columns.xlsx [--version B] [--dry-run]

Reads the "Senior Columns" sheet:
    Row 1  period numbers (1-32)
    Row 2  Higher column headings (merged across their periods)
    Row 3  Higher courses, one per line
    Row 4  N5 column headings
    Row 5  N5 courses (S4 and above)
    Row 6  S5/6-only courses that sit in the N5 column above them
Headings named CORE are read as core periods.

The block between the DATA:START and DATA:END markers in public/index.html is
replaced. Course order defines the choice code, so if an existing course moves
or disappears the script stops unless you pass a new --version letter.

Requires: openpyxl (pip install openpyxl)
"""
import argparse
import json
import re
import sys
from pathlib import Path

import openpyxl

SHEET = "Senior Columns"
HTML = Path(__file__).resolve().parent.parent / "public" / "index.html"
START = "/* DATA:START"
END = "/* DATA:END */"
CODE_ORDER = list("HIJKLABCDEFG")  # slot order in the choice code


def lines(value):
    """Split a cell into course names: trim, drop blanks and '(x2)' class-count notes."""
    if value is None:
        return []
    out = []
    for raw in str(value).split("\n"):
        name = re.sub(r"\s*\(x\d+\)\s*$", "", raw).strip()
        if name:
            out.append(name)
    return out


def header_spans(ws, row):
    """Return [(label, first_col, last_col)] for headings in a row, using merged ranges."""
    merged = {r.min_col: r.max_col for r in ws.merged_cells.ranges if r.min_row == row == r.max_row}
    spans = []
    for col in range(2, ws.max_column + 1):
        v = ws.cell(row, col).value
        if v is None:
            continue
        spans.append((str(v).strip(), col, merged.get(col, col)))
    return spans


def read(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb[SHEET]
    period = {c: int(ws.cell(1, c).value) for c in range(2, ws.max_column + 1)
              if isinstance(ws.cell(1, c).value, (int, float))}

    columns, core = {}, {"senior": [], "S4": []}
    for head_row, course_row, level, core_key in ((2, 3, "Higher", "senior"), (4, 5, "N5", "S4")):
        for label, c0, c1 in header_spans(ws, head_row):
            if label.upper() == "CORE":
                for c in range(c0, c1 + 1):
                    names = lines(ws.cell(course_row, c).value)
                    if names:
                        core[core_key].append({"period": period[c], "name": names[0]})
                continue
            col = {
                "id": label,
                "level": level,
                "periods": [period[c0], period[c1]],
                "courses": [{"name": n} for n in lines(ws.cell(course_row, c0).value)],
            }
            if level == "N5":
                col["courses"] += [{"name": n, "seniorOnly": True}
                                   for n in lines(ws.cell(6, c0).value)]
            columns[label] = col

    for key in core:
        core[key].sort(key=lambda x: x["period"])
    missing = [c for c in CODE_ORDER if c not in columns]
    if missing:
        sys.exit(f"Missing columns in sheet: {', '.join(missing)}")
    return [columns[c] for c in CODE_ORDER], core


def existing(html):
    m = re.search(r"/\* DATA:START.*?\*/\s*const DATA = (\{.*?\});\s*/\* DATA:END \*/", html, re.S)
    return json.loads(m.group(1)) if m else None


def index_changes(old, new_cols):
    """List courses whose code index changed (moved or removed)."""
    problems = []
    new = {c["id"]: [x["name"] for x in c["courses"]] for c in new_cols}
    for col in old["columns"]:
        for i, course in enumerate(col["courses"]):
            names = new.get(col["id"], [])
            if i >= len(names) or names[i] != course["name"]:
                problems.append(f"  column {col['id']} #{i + 1}: {course['name']!r}")
    return problems


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("xlsx")
    ap.add_argument("--version", help="data version letter A-Z (bump when courses move or are removed)")
    ap.add_argument("--dry-run", action="store_true", help="print the block instead of writing it")
    args = ap.parse_args()

    columns, core = read(args.xlsx)
    html = HTML.read_text()
    old = existing(html)
    version = args.version or (old["version"] if old else "A")
    if not re.fullmatch(r"[A-Z]", version):
        sys.exit("--version must be a single letter A-Z")

    if old and version == old["version"]:
        problems = index_changes(old, columns)
        if problems:
            sys.exit("These courses moved or were removed, which changes existing codes:\n"
                     + "\n".join(problems)
                     + f"\nRe-run with --version {chr(ord(version) + 1)} (or add new courses to the end of a column).")

    data = {
        "version": version,
        "core": core,
        "columns": columns,
        # Courses with different names that count as the same subject, e.g. {"H Apps Maths": "Maths"}.
        "subjectOverrides": (old or {}).get("subjectOverrides", {}),
        # Google Form pre-filled link details (step 5).
        "form": (old or {}).get("form", {"url": "", "codeEntryId": ""}),
    }
    body = json.dumps(data, indent=2, ensure_ascii=False)
    # Keep each course on one line so the block is easy to read and edit.
    body = re.sub(r'\{\s+"name": (".*?")(,\s+"seniorOnly": true)?\s+\}',
                  lambda m: '{ "name": ' + m.group(1) + (', "seniorOnly": true' if m.group(2) else '') + ' }', body)
    body = re.sub(r'\{\s+"period": (\d+),\s+"name": (".*?")\s+\}', r'{ "period": \1, "name": \2 }', body)
    body = re.sub(r'"periods": \[\s+(\d+),\s+(\d+)\s+\]', r'"periods": [\1, \2]', body)

    block = (f"{START} — edit course data here, or regenerate with tools/xlsx_to_data.py.\n"
             "   Course order sets the choice code: add new courses at the END of a column,\n"
             "   and change \"version\" (A→B…) if you reorder or remove any. */\n"
             f"const DATA = {body};\n{END}")
    if args.dry_run:
        print(block)
        return
    if START not in html:
        sys.exit(f"No DATA:START marker found in {HTML}")
    html = re.sub(r"/\* DATA:START.*?/\* DATA:END \*/", lambda _: block, html, flags=re.S)
    HTML.write_text(html)
    n = sum(len(c["courses"]) for c in columns)
    print(f"Wrote {n} courses in {len(columns)} columns (version {version}) to {HTML}")


if __name__ == "__main__":
    main()
