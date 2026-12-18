#!/usr/bin/env python3
"""Recalculate a workbook of several tabs in a real spreadsheet engine (LibreOffice).

Usage: python3 tests/eval_book.py spec.json OUT_DIR
spec.json: {"tabs": [{"name": ..., "rows": [[...], ...]} or {"name": ..., "csv": path}, ...],
            "read": {"tab": ..., "rows": N, "cols": N}}
Tabs from "rows" hold plain values; tabs from "csv" keep their formulas. Prints the
recalculated values of the "read" tab's top-left block as JSON.
"""
import csv
import json
import subprocess
import sys
from pathlib import Path

import openpyxl

spec = json.loads(Path(sys.argv[1]).read_text())
out_dir = Path(sys.argv[2])
out_dir.mkdir(parents=True, exist_ok=True)

wb = openpyxl.Workbook()
wb.remove(wb.active)
for tab in spec["tabs"]:
    ws = wb.create_sheet(tab["name"])
    if "rows" in tab:
        for row in tab["rows"]:
            ws.append(row)
    else:
        with open(tab["csv"], newline="", encoding="utf-8") as f:
            for r, row in enumerate(csv.reader(f), start=1):
                for c, v in enumerate(row, start=1):
                    if v != "":
                        ws.cell(r, c, v)   # strings starting with "=" are stored as formulas

src = out_dir / "book.xlsx"
wb.save(src)
calc = out_dir / "calc"
calc.mkdir(exist_ok=True)
subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx", "--outdir", str(calc), str(src)],
               check=True, capture_output=True, timeout=600)

read = spec["read"]
done = openpyxl.load_workbook(calc / "book.xlsx", data_only=True)[read["tab"]]
rows = []
for r in range(1, read["rows"] + 1):
    rows.append(["" if v is None else (v if isinstance(v, (int, float)) else str(v))
                 for v in (done.cell(r, c).value for c in range(1, read["cols"] + 1))])
print(json.dumps(rows))
