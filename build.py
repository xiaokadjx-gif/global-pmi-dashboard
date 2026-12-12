from datetime import date
import json
import math
from pathlib import Path
import re
from urllib.parse import urlsplit

from openpyxl import load_workbook

SOURCE = Path("data/pmi.xlsx")
HEADER = ("月份", "经济体", "指标", "PMI", "来源", "来源链接")


def read_bloomberg(sheet):
    rows = sheet.values
    header = next((row for row in rows if row[0] == "Headline Release"), ())
    months = {}
    for column, value in enumerate(header[2:], 2):
        if isinstance(value, date):
            months[column] = value.strftime("%Y-%m")
        else:
            match = re.fullmatch(r"(1[0-2]|0?[1-9])月\s+(\d{4})", str(value).strip())
            if match:
                months[column] = f"{match[2]}-{int(match[1]):02d}"
    if not months or len(set(months.values())) != len(months):
        raise ValueError("底稿_全球PMI 缺少月份或月份重复")

    sections = {
        "S&P Global Manufacturing PMIs": "制造业",
        "Markit Service PMIs": "服务业",
        "Markit Composite PMIs": "综合",
    }
    result, seen = [], set()
    kind = None
    for row in rows:
        label = str(row[0] or "").strip()
        if label in sections or label.endswith((" Surveys", " PMIs")):
            kind = sections.get(label)
            continue
        if not kind or not label or label.endswith(":"):
            continue
        economy = str(row[1] or label).strip()
        for column, month in months.items():
            pmi = row[column]
            if pmi in (None, "", "-", "—", "N/A", "#N/A"):
                continue
            if type(pmi) not in (int, float) or not math.isfinite(pmi) or not 0 <= pmi <= 100:
                raise ValueError(f"底稿_全球PMI 无效读数：{economy} {kind} {month}")
            key = (month, economy, kind)
            if key in seen:
                raise ValueError(f"底稿_全球PMI 重复：{month} {economy} {kind}")
            seen.add(key)
            result.append(dict(month=month, economy=economy, type=kind, pmi=pmi, source="标普全球 / 彭博", url=""))
    if not result:
        raise ValueError("底稿_全球PMI 暂无可发布数据")
    return result


def read_rows():
    if not SOURCE.exists():
        snapshot = Path("data/published.json")
        return json.loads(snapshot.read_text(encoding="utf-8")) if snapshot.exists() else []
    workbook = load_workbook(SOURCE, read_only=True, data_only=True)
    try:
        if "底稿_全球PMI" in workbook.sheetnames:
            return read_bloomberg(workbook["底稿_全球PMI"])
        if "PMI" not in workbook.sheetnames:
            raise ValueError("缺少 PMI 工作表")
        rows = workbook["PMI"].iter_rows(max_col=6, values_only=True)
        if next(rows, ()) != HEADER:
            raise ValueError("PMI 表前六列表头须为：" + "、".join(HEADER))
        result, seen = [], set()
        for line, (month, economy, kind, pmi, source, url) in enumerate(rows, 2):
            if all(value is None for value in (month, economy, kind, pmi, source, url)):
                continue
            month = month.strftime("%Y-%m") if isinstance(month, date) else str(month).strip()
            economy, kind, source, url = (str(v).strip() if v is not None else "" for v in (economy, kind, source, url))
            if not re.fullmatch(r"(?:19|20)[0-9]{2}-(?:0[1-9]|1[0-2])", month):
                raise ValueError(f"第 {line} 行月份格式须为 YYYY-MM")
            if not economy or not source or kind not in {"制造业", "服务业", "综合"}:
                raise ValueError(f"第 {line} 行须填写经济体、来源及有效指标")
            if type(pmi) not in (int, float) or not math.isfinite(pmi) or not 0 <= pmi <= 100:
                raise ValueError(f"第 {line} 行 PMI 须为 0 至 100 的数字")
            if url and (urlsplit(url).scheme not in {"http", "https"} or not urlsplit(url).hostname):
                raise ValueError(f"第 {line} 行须填写有效的 HTTP 或 HTTPS 来源链接")
            key = (month, economy, kind)
            if key in seen:
                raise ValueError(f"第 {line} 行重复：{month} {economy} {kind}")
            seen.add(key)
            result.append(dict(month=month, economy=economy, type=kind, pmi=pmi, source=source, url=url))
        if not result:
            raise ValueError("PMI 工作表暂无数据")
        return result
    finally:
        workbook.close()


if __name__ == "__main__":
    Path("site/data.json").write_text(json.dumps(read_rows(), ensure_ascii=False), encoding="utf-8")



