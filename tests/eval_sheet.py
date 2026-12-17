#!/usr/bin/env python3
"""Recalculate the Choices tab in a real spreadsheet engine (LibreOffice).

Usage: python3 tests/eval_sheet.py sheet/Choices.csv responses.json OUT_DIR
Builds a workbook with a "Form responses 1" tab (from responses.json: list of
[timestamp, email, code, other]) and a "Choices" tab (from the CSV, formulas
kept), recalculates it headlessly, and prints the Choices rows as JSON.
"""
import csv
import json
import subprocess
import sys
from pathlib import Path

import openpyxl

csv_path, responses_path, out_dir = sys.argv[1], sys.argv[2], Path(sys.argv[3])
out_dir.mkdir(parents=True, exist_ok=True)

wb = openpyxl.Workbook()
resp = wb.active
resp.title = "Form responses 1"
resp.append(["Timestamp", "Email address", "Submit your code here", "Other information (Optional)"])
for row in json.loads(Path(responses_path).read_text()):
    resp.append(row)

ch = wb.create_sheet("Choices")
with open(csv_path, newline="", encoding="utf-8") as f:
    for r, row in enumerate(csv.reader(f), start=1):
        for c, v in enumerate(row, start=1):
            if v != "":
                ch.cell(r, c, v)   # openpyxl stores strings starting with "=" as formulas

src = out_dir / "in.xlsx"
wb.save(src)
calc = out_dir / "calc"
calc.mkdir(exist_ok=True)
subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx", "--outdir", str(calc), str(src)],
               check=True, capture_output=True, timeout=300)

done = openpyxl.load_workbook(calc / "in.xlsx", data_only=True)["Choices"]
rows = []
for r in range(1, 40):
    rows.append(["" if v is None else (v if isinstance(v, (int, float)) else str(v))
                 for v in (done.cell(r, c).value for c in range(1, 20))])
print(json.dumps(rows))
