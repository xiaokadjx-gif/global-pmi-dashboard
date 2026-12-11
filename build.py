from datetime import date
import json
import math
from pathlib import Path
import re
from urllib.parse import urlsplit

from openpyxl import load_workbook

SOURCE = Path("data/pmi.xlsx")
HEADER = ("月份", "经济体", "指标", "PMI", "来源", "来源链接")


def read_rows():
    if not SOURCE.exists():
        return []
    workbook = load_workbook(SOURCE, read_only=True, data_only=True)
    try:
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

