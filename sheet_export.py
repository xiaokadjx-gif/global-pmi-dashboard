from datetime import date
import json
from pathlib import Path
import sys

from openpyxl import load_workbook


def workbook_view(source):
    workbook = load_workbook(source, read_only=True, data_only=True)
    try:
        sheets = []
        for sheet in workbook:
            if sheet.title.strip().casefold() in {"read me", "底稿_全球pmi", "raw_全球pmi"}:
                continue
            sparse = {}
            for row_index, row in enumerate(sheet.values):
                for column, value in enumerate(row):
                    if value not in (None, ""):
                        sparse[row_index, column] = value
            if sparse:
                sheets.append((sheet.title, sparse))
    finally:
        workbook.close()

    views = []
    latest = ""
    for index, (name, cells) in enumerate(sheets):
        # Keep the more complete version when populated cells match at their original coordinates.
        if any(cells.items() <= other.items() and (len(cells) < len(other) or index > i)
               for i, (_, other) in enumerate(sheets) if i != index):
            continue
        width = max(column for _, column in cells) + 1
        rows = []
        header = -1
        fixed = 1
        for r in range(max(row for row, _ in cells) + 1):
            row = [cells.get((r, c)) for c in range(width)]
            if all(value is None for value in row):
                continue
            if row[0] in ("Headline Release", "国家／地区", "年份", "月份"):
                header = len(rows)
                fixed = 2 if row[0] == "Headline Release" and row[1] == "主要指标发布" else 1
            for c, value in enumerate(row):
                if isinstance(value, date):
                    if len(rows) == header and c >= fixed:
                        row[c] = value.strftime("%Y-%m")
                        latest = max(latest, row[c])
                    else:
                        row[c] = value.strftime("%Y-%m-%d")
            while row and row[-1] is None:
                row.pop()
            rows.append(row)
        views.append(dict(name=name, rows=rows, width=width, fixed=fixed, header=header))
    return dict(sheets=views, latest=latest)


if __name__ == "__main__":
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/pmi.xlsx")
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("site/sheets.json")
    snapshot = Path("data/workbook.json")
    if source.exists():
        payload = workbook_view(source)
        if not payload["sheets"]:
            raise ValueError("工作簿没有可展示的工作表")
        target.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    else:
        target.write_bytes(snapshot.read_bytes())
