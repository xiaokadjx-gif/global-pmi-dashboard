"""Export workbook drawing relationships, line-chart data, and embedded pictures."""
from datetime import date
import json
from pathlib import Path
from io import BytesIO
from posixpath import join, normpath
import shutil
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from PIL import Image
from openpyxl import load_workbook
from openpyxl.utils.cell import range_boundaries

R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
C = "{http://schemas.openxmlformats.org/drawingml/2006/chart}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
S = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
X = "{http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing}"


def xml(archive, path):
    return ET.fromstring(archive.read(path))


def relationships(archive, path):
    folder, filename = path.rsplit("/", 1)
    rels = f"{folder}/_rels/{filename}.rels"
    if rels not in archive.namelist():
        return {}
    return {node.get("Id"): normpath(join(folder, target)).lstrip("/")
            for node in xml(archive, rels) if not node.get("TargetMode")
            for target in [node.get("Target")]}


def attr(node, path, key="val", default=None):
    child = node.find(path)
    return child.get(key, default) if child is not None else default


def read_cells(book, reference, sheet=None):
    if "!" in reference:
        sheet, reference = reference.rsplit("!", 1)
        sheet = sheet.strip("'").replace("''", "'")
    left, top, right, bottom = range_boundaries(reference)
    return list(book[sheet].iter_rows(min_row=top, max_row=bottom, min_col=left,
                                      max_col=right, values_only=True))


def label(value):
    return value.strftime("%Y-%m") if isinstance(value, date) else str(value or "")


def line_chart(archive, path, book):
    chart = xml(archive, path).find(C + "chart")
    plot = chart.find(C + "plotArea")
    title = "".join(node.text or "" for node in chart.findall(f"{C}title//{A}t"))
    axis = plot.find(C + "valAx")
    category = next(node for node in plot if node.tag in (C + "catAx", C + "dateAx"))
    reverse = attr(category, f"{C}scaling/{C}orientation") == "maxMin"
    traces = []
    periods = None
    for series in plot.findall(f"{C}lineChart/{C}ser"):
        def cells(kind):
            reference = series.findtext(f"{C}{kind}//{C}f")
            return [value for row in read_cells(book, reference) for value in row]
        name = cells("tx")[0]
        series_periods = [label(value) for value in cells("cat")]
        values = [value if type(value) in (int, float) else None for value in cells("val")]
        if reverse:
            series_periods.reverse()
            values.reverse()
        if periods is not None and series_periods != periods:
            raise ValueError(f"图表系列月份不一致：{title}")
        periods = series_periods
        stroke = f"{C}spPr/{A}ln"
        color = attr(series, f"{stroke}/{A}solidFill/{A}srgbClr", default="346283")
        width = series.find(stroke).get("w", "19050") if series.find(stroke) is not None else "19050"
        traces.append(dict(name=label(name), values=values, color="#" + color,
                           width=int(width) / 9525,
                           dash=attr(series, f"{stroke}/{A}prstDash", default="solid"),
                           marker=attr(series, f"{C}marker/{C}symbol", default="none"),
                           size=int(attr(series, f"{C}marker/{C}size", default="5"))))
    return dict(kind="line", title=title, periods=periods, traces=traces,
                overview="季节图" in title,
                minimum=float(attr(axis, f"{C}scaling/{C}min", default="40")),
                maximum=float(attr(axis, f"{C}scaling/{C}max", default="60")),
                step=float(attr(axis, f"{C}majorUnit", default="2")),
                grid=axis.find(f"{C}majorGridlines/{C}spPr/{A}ln/{A}noFill") is None,
                legend=attr(chart, f"{C}legend/{C}legendPos", default="b"),
                tick_skip=int(attr(category, C + "tickLblSkip", default="1")))


def service_figures(book, style):
    sheet = book["全球服务业PMI"]
    rows = iter(sheet.values)
    header = next(row for row in rows if row[0] in ("国家／地区", "国家 / 地区"))
    periods = [label(value) for value in header[1:] if isinstance(value, date)]
    groups = {
        "美洲": "美洲各国服务业PMI",
        "欧洲": "欧洲各国服务业PMI",
        "亚洲": "亚太各国服务业PMI",
        "地理及地缘政治区域": "主要经济体组别服务业PMI",
    }
    charts = []
    active = None
    for row in rows:
        name = row[0]
        if name in groups:
            active = dict(style, title=groups[name], periods=periods[::-1], traces=[], overview=False)
            charts.append(active)
        elif active is not None and name:
            values = [value if type(value) in (int, float) else None for value in row[1:len(periods)+1]][::-1]
            if not any(value is not None for value in values):
                continue
            palette = style["traces"]
            index = len(active["traces"])
            active["traces"].append(dict(palette[index % len(palette)], name=name, values=values,
                                         dash="dash" if index >= len(palette) else palette[index]["dash"]))
    for chart in charts:
        numbers = [v for series in chart["traces"] for v in series["values"] if v is not None]
        if numbers:
            chart["minimum"] = int(min(numbers) // 2) * 2
            chart["maximum"] = max(chart["minimum"] + 2, int(-(-max(numbers) // 2)) * 2)
    return [chart for chart in charts if chart["traces"]]



def write_picture(content, extension, target):
    if extension != ".emf":
        target.write_bytes(content)
        return
    with Image.open(BytesIO(content)) as image:
        image.load()
        image.save(target)


def export(source, output):
    output.mkdir(parents=True, exist_ok=True)
    book = load_workbook(source, read_only=True, data_only=True)
    drawings = {}
    try:
        with ZipFile(source) as archive:
            wb_path = "xl/workbook.xml"
            workbook_rels = relationships(archive, wb_path)
            for sheet in xml(archive, wb_path).find(S + "sheets"):
                name = sheet.get("name")
                sheet_path = workbook_rels[sheet.get(R + "id")]
                sheet_rels = relationships(archive, sheet_path)
                objects = []
                for link in xml(archive, sheet_path).findall(S + "drawing"):
                    drawing = sheet_rels[link.get(R + "id")]
                    drawing_rels = relationships(archive, drawing)
                    for anchor in xml(archive, drawing):
                        chart = anchor.find(f".//{C}chart")
                        picture = anchor.find(f".//{X}pic")
                        if chart is not None:
                            objects.append(line_chart(archive, drawing_rels[chart.get(R + "id")], book))
                        if picture is not None:
                            blip = picture.find(f".//{A}blip")
                            path = drawing_rels[blip.get(R + "embed")]
                            extension = Path(path).suffix.lower()
                            if extension not in {".emf", ".png", ".jpeg", ".jpg", ".gif"}:
                                raise ValueError(f"无法显示的工作簿图片格式：{extension}")
                            filename = f"sheet{sheet.get('sheetId')}-{len(objects)+1}" + (".png" if extension == ".emf" else extension)
                            write_picture(archive.read(path), extension, output / filename)
                            camera = next((x for x in picture.iter() if x.tag.endswith("}cameraTool")), None)
                            address = camera.get("cellRange") if camera is not None else None
                            values = read_cells(book, address, name) if address else []
                            rows = [[label(v) if isinstance(v, date) else v for v in row] for row in values]
                            title = picture.find(f".//{X}cNvPr").get("name")
                            objects.append(dict(kind="image", title=title, file=filename, address=address, rows=rows))
                if objects:
                    drawings[name] = objects
        service = "全球服务业PMI"
        if service in book.sheetnames and not any(item["kind"] == "line" for item in drawings.get(service, [])):
            manufacturing = drawings.get("全球制造业PMI", [])
            style = next((chart for chart in manufacturing if chart["title"].startswith("欧洲")), None)
            if style:
                drawings[service] = service_figures(book, style) + drawings.get(service, [])
    finally:
        book.close()
    (output / "index.json").write_text(json.dumps(drawings, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/pmi.xlsx")
    output = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("site/figures")
    if source.exists():
        export(source, output)
    else:
        shutil.copytree("data/figures", output, dirs_exist_ok=True)
