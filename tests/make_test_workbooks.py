# Builds "next year" and edge-case copies of a site workbook to test the app's parser.
#
#   python3 tests/make_test_workbooks.py "<site workbook>.xlsx" <output folder>
#
# Write the output somewhere outside this repo: the copies contain client figures,
# and .gitignore blocks *.xlsx anyway. Load each file in the app and confirm:
#   next_year.xlsx        -> loads as the following fiscal year; all data checks pass
#   broken_tie.xlsx       -> Data Checks flags "Total - 41010 ... off by $1,000"
#   renamed_tab.xlsx      -> clear error naming the missing "Balance Sheet" tab
#   no_cached_values.xlsx -> clear error asking to re-save the file in Excel
import openpyxl, shutil, sys, os, copy
SRC = sys.argv[1]; OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)
K = 1.08   # "next year" = this year's current-year values x 1.08

def is_num(v): return isinstance(v, (int, float)) and not isinstance(v, bool)

# ---------- 1. next_year.xlsx ----------
wb = openpyxl.load_workbook(SRC, data_only=True)
ws = wb["Income Statement"]
for r in ws.iter_rows(min_row=1):
    a, b, c, d = r[0], r[1], r[2], r[3]
    if isinstance(b.value, str) and "Prior Year" in b.value:
        b.value = "Prior Year\nOct 2025 - Sep 2026"; d.value = "Current Year\nOct 2026 - Sep 2027"; continue
    if is_num(d.value):
        b.value = d.value; d.value = d.value * K
# new G&A account with a nonzero value; roll it through every subtotal below it
NEW = 5000.0
rows = {str(r[0].value).strip(): r for r in ws.iter_rows() if r[0].value}
target = rows["65503 - Legal & Professional Fees"][0].row
ws.insert_rows(target + 1)
ws.cell(target + 1, 1, "65504 - Consulting Fees (new account)"); ws.cell(target + 1, 2, 0.0); ws.cell(target + 1, 4, NEW)
rows = {str(r[0].value).strip(): r for r in ws.iter_rows() if r[0].value}
for lab, sign in [("Total - 65000 - General and Administrative", 1), ("Total - General and Administrative", 1),
                  ("Net Ordinary Income", -1), ("Net Income", -1)]:
    rows[lab][3].value += sign * NEW
ws.insert_rows(4, 2)   # shift the whole statement down two rows

bs = wb["Balance Sheet"]
for r in bs.iter_rows():
    if r[1].value == "9/30/2025": r[1].value, r[2].value = "9/30/2026", "9/30/2027"; continue
    if is_num(r[2].value): r[1].value = r[2].value; r[2].value = r[2].value * K
bs.insert_rows(2, 1)

cc = wb["Car Counts & Passes"]
data = [r for r in cc.iter_rows() if r[1].value in ("PY", "CY")]
cy_vals = [[c.value for c in r] for r in data if r[1].value == "CY"]
for i, r in enumerate(data):
    src = cy_vals[i % 12]
    yr_py, yr_cy = ("2025", "2026"), ("2026", "2027")
    mon = src[0].split()[0]
    if r[1].value == "PY":
        r[0].value = f"{mon} {'2025' if mon in ('Oct','Nov','Dec') else '2026'}"
        for j in range(2, 9): r[j].value = src[j]
    else:
        r[0].value = f"{mon} {'2026' if mon in ('Oct','Nov','Dec') else '2027'}"
        for j in (2, 3, 5, 6): r[j].value = round(src[j] * K)
        r[4].value = r[2].value / r[3].value; r[7].value = r[5].value / r[6].value; r[8].value = r[5].value / r[2].value * 100
tot = {r[0].value[:2]: r for r in cc.iter_rows() if isinstance(r[0].value, str) and r[0].value[:2] in ("PY", "CY") and "total" in r[0].value}
for tag in ("PY", "CY"):
    ms = [r for r in data if r[1].value == tag]
    t = tot[tag]
    t[0].value = f"{tag} total " + ("Oct25-Sep26" if tag == "PY" else "Oct26-Sep27")
    t[2].value = sum(r[2].value for r in ms); t[3].value = sum(r[3].value for r in ms)
    t[5].value = sum(r[5].value for r in ms) / 12; t[6].value = sum(r[6].value for r in ms) / 12
    # keep the income statement's statistical rows equal to these totals
    col = 2 if tag == "PY" else 4
    for r in ws.iter_rows():
        if r[0].value == "xx100000 - Total Car Count": r[col - 1].value = t[2].value
        if r[0].value == "xx200000 - Unlimited Passes (12-month average)": r[col - 1].value = t[5].value
wb.move_sheet("Balance Sheet", offset=-1)   # change tab order
wb.save(f"{OUT}/next_year.xlsx")

# ---------- 2. broken_tie.xlsx: one line changed without fixing totals ----------
wb = openpyxl.load_workbook(SRC, data_only=True)
for r in wb["Income Statement"].iter_rows():
    if r[0].value == "41011 - Single Washes": r[3].value += 1000
wb.save(f"{OUT}/broken_tie.xlsx")

# ---------- 3. renamed_tab.xlsx ----------
wb = openpyxl.load_workbook(SRC, data_only=True)
wb["Balance Sheet"].title = "BS FY27"
wb.save(f"{OUT}/renamed_tab.xlsx")

# ---------- 4. no_cached_values.xlsx: formulas saved without results ----------
wb = openpyxl.load_workbook(SRC)   # keeps formulas; openpyxl writes no cached values
wb.save(f"{OUT}/no_cached_values.xlsx")
print("written:", sorted(os.listdir(OUT)))
