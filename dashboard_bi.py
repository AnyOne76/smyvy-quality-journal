"""Серверная выгрузка рабочего дашборда в Excel."""
import datetime as dt
import io
import zipfile
from xml.sax.saxutils import escape

try:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
except ImportError:
    Workbook = None


def workshop(pr, cehs):
    return pr.get("cn") or (cehs[pr.get("c")] if isinstance(pr.get("c"), int) and 0 <= pr["c"] < len(cehs) else "Без цеха")


def signals(pr, inds):
    return [inds[i] for i, status in enumerate(str(pr.get("s") or "")) if i < len(inds) and status in "xo"]


def selected(probes, cehs, inds, period, ceh, today):
    return sorted((pr for pr in filtered(probes, cehs, period, ceh, today) if signals(pr, inds)),
                  key=lambda pr: pr["d"], reverse=True)


def filtered(probes, cehs, period, ceh, today):
    cutoff = today - dt.timedelta(days=int(period) - 1) if period != "all" else None
    return [pr for pr in probes if pr.get("d") and pr.get("stage") != "taken"
                   and (not ceh or workshop(pr, cehs) == ceh)
                   and (not cutoff or pr["d"] >= cutoff.isoformat())]


def last_dates(probes, cehs):
    latest = {}
    for pr in probes:
        if not pr.get("d"):
            continue
        ceh = workshop(pr, cehs)
        for key in ((ceh, ""), (ceh, pr.get("p") or "Без точки отбора")):
            if pr["d"] > latest.get(key, ""):
                latest[key] = pr["d"]
    return latest


def sheet(book, name, headers, rows):
    book.append((name, headers, list(rows)))


def write_xlsx(book):
    if Workbook is None:
        return write_xlsx_minimal(book)
    wb = Workbook()
    wb.remove(wb.active)
    for name, headers, rows in book:
        ws = wb.create_sheet(name)
        format_sheet(ws, headers, rows)
    output = io.BytesIO()
    wb.save(output)
    return output.getvalue()


def format_sheet(ws, headers, rows):
    ws.append(headers)
    for row in rows:
        ws.append(list(row))
        for cell in ws[ws.max_row]:
            if isinstance(cell.value, str):
                cell.data_type = "s"  # данные пользователя не должны стать формулами Excel
            if isinstance(cell.value, dt.date):
                cell.number_format = "DD.MM.YYYY"
    for cell in ws[1]:
        cell.fill = PatternFill("solid", fgColor="137F78")
        cell.font = Font(color="FFFFFF", bold=True)
        cell.alignment = Alignment(wrap_text=True)
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    for col in ws.columns:
        letter = get_column_letter(col[0].column)
        ws.column_dimensions[letter].width = min(48, max(14, max(len(str(cell.value or "")) for cell in col) + 2))
    return ws


def write_xlsx_minimal(book):
    """Стандартная библиотека: валидный XLSX для локального запуска без openpyxl."""
    def xml(value):
        return escape(str(value), {'"': '&quot;'})

    def letter(number):
        result = ""
        while number:
            number, rem = divmod(number - 1, 26)
            result = chr(65 + rem) + result
        return result

    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        overrides = [f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in range(1, len(book) + 1)]
        overrides += ['<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>', '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>']
        z.writestr('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + ''.join(overrides) + '</Types>')
        z.writestr('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + ''.join(f'<sheet name="{xml(name)}" sheetId="{i}" r:id="rId{i}"/>' for i, (name, _, _) in enumerate(book, 1)) + '</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in range(1, len(book) + 1)) + f'<Relationship Id="rId{len(book)+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
        z.writestr('xl/styles.xml', '<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font/><font><b/><color rgb="FFFFFFFF"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF137F78"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>')
        for index, (_, headers, rows) in enumerate(book, 1):
            content = []
            for ri, row in enumerate([headers, *rows], 1):
                cells = []
                for ci, value in enumerate(row, 1):
                    ref = f'{letter(ci)}{ri}'
                    if value is None:
                        continue
                    if isinstance(value, dt.date):
                        serial = (value - dt.date(1899, 12, 30)).days
                        cells.append(f'<c r="{ref}" s="2"><v>{serial}</v></c>')
                    elif isinstance(value, (int, float)):
                        cells.append(f'<c r="{ref}"><v>{value}</v></c>')
                    else:
                        cells.append(f'<c r="{ref}" t="inlineStr" s="{1 if ri == 1 else 0}"><is><t xml:space="preserve">{xml(value)}</t></is></c>')
                content.append(f'<row r="{ri}">{"".join(cells)}</row>')
            last = f'{letter(len(headers))}{len(rows)+1}'
            ws = '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>' + ''.join(f'<col min="{i}" max="{i}" width="{min(45,max(14,len(str(h))+3))}" customWidth="1"/>' for i, h in enumerate(headers, 1)) + '</cols><sheetData>' + ''.join(content) + f'</sheetData><autoFilter ref="A1:{last}"/></worksheet>'
            z.writestr(f'xl/worksheets/sheet{index}.xml', ws)
    return out.getvalue()


def excel_date(value):
    return dt.date.fromisoformat(value) if value else None


def build_report(probes, cehs, inds, params, layout, rules, today=None):
    today = today or dt.date.today()
    period = params.get("period", "all")
    ceh = params.get("ceh", "")
    issues = selected(probes, cehs, inds, period, ceh, today)
    last = last_dates(probes, cehs)
    unfollowed = {}
    for pr in issues:
        key = (workshop(pr, cehs), pr.get("p") or "Без точки отбора")
        if last.get(key, "") <= pr["d"]:
            unfollowed.setdefault(key, pr)
    hidden = set(layout.get("hidden") or [])
    wb = []
    meta = [
        ("Дата формирования", today), ("Период", {"all": "Всё время", "90": "90 дней", "365": "Год"}[period]),
        ("Цех", ceh or "Все цеха"), ("Проб с нарушениями", len(issues)),
        ("Затронутых точек", len({(workshop(p, cehs), p.get("p")) for p in issues})),
        ("Без более позднего смыва", len(unfollowed)),
        ("Мастер указан у проб с нарушениями", sum(bool(p.get("foreman")) for p in issues)),
    ]
    sheet(wb, "Сводка", ["Показатель", "Значение"], meta)
    if "risk" not in hidden:
        counts = {}
        for pr in issues:
            name = workshop(pr, cehs)
            counts[name] = counts.get(name, 0) + 1
        follow_counts = {}
        for name, _point in unfollowed:
            follow_counts[name] = follow_counts.get(name, 0) + 1
        sheet(wb, "Цеха", ["Цех", "Проб с нарушениями", "Точек без повторного смыва"],
              [(name, count, follow_counts.get(name, 0)) for name, count in sorted(counts.items(), key=lambda p: -p[1])])
    if "queue" not in hidden:
        sheet(wb, "Повторный контроль", ["Цех", "Точка", "Дата нарушения", "Показатели", "Статус"],
              [(c, p, excel_date(pr["d"]), ", ".join(signals(pr, inds)), "Нет более позднего смыва в журнале")
               for (c, p), pr in sorted(unfollowed.items(), key=lambda p: p[1]["d"])])
    if "issues" not in hidden:
        sheet(wb, "Нарушения", ["Дата", "Цех", "Точка", "Показатели", "Мастер цеха", "Статус"],
              [(excel_date(pr["d"]), workshop(pr, cehs), pr.get("p") or "", ", ".join(signals(pr, inds)),
                pr.get("foreman") or "Не указан", "Нарушение") for pr in issues])
    if "schedule" not in hidden:
        controls = []
        known = sorted(set(cehs) | {workshop(pr, cehs) for pr in probes})
        active = {(r["workshop"], r["point"]): int(r["interval_days"]) for r in rules}
        for name in known:
            if ceh and ceh != name:
                continue
            scoped = [(point, days) for (shop, point), days in active.items() if shop == name]
            if not scoped:
                scoped = [("", None)]
            for point, days in scoped:
                previous = last.get((name, point), "")
                due = excel_date(previous) + dt.timedelta(days=days) if previous and days else None
                controls.append((name, point or "Весь цех", excel_date(previous), days,
                                 due, "График не задан" if days is None else
                                 "Нет смывов" if due is None else "Просрочено" if due < today else "По графику"))
        sheet(wb, "Контроль", ["Цех", "Точка / уровень", "Последний смыв", "Интервал, дней", "Проверить до", "Статус"], controls)
    custom_rows = []
    for w in layout.get("widgets") or []:
        if w.get("id") in hidden:
            continue
        metric, group = w["metric"], w["group"]
        groups = {}
        count = 0
        for pr in filtered(probes, cehs, period, ceh, today):
            status = str(pr.get("s") or "")
            matches = metric == "total" or metric == "bad" and signals(pr, inds) or metric == "elev" and "e" in status or metric == "missing" and not pr.get("foreman")
            if not matches:
                continue
            count += 1
            if group == "ceh":
                labels = [workshop(pr, cehs)]
            elif group == "point":
                labels = [workshop(pr, cehs) + " · " + (pr.get("p") or "Без точки")]
            elif group == "master":
                labels = [pr.get("foreman") or "Не указан"]
            elif group == "month":
                labels = [pr["d"][:7]]
            else:
                labels = [inds[i] for i, ch in enumerate(status) if i < len(inds) and ch != "." and
                          (metric in ("total", "missing") or metric == "bad" and ch in "xo" or metric == "elev" and ch == "e")]
            for label in labels:
                groups[label] = groups.get(label, 0) + 1
        if w["view"] == "number":
            custom_rows.append((w["title"], "Итого", count, "Число"))
        else:
            ranked = sorted(groups.items(), key=lambda p: p[0] if group == "month" else -p[1])[:10]
            custom_rows.extend((w["title"], label, value, w["view"]) for label, value in ranked)
    if custom_rows:
        sheet(wb, "Мои блоки", ["Блок", "Категория", "Значение", "Вид"], custom_rows)
    sheet(wb, "Параметры", ["Параметр", "Значение"], [
        ("Основание", "Состояние общего журнала на дату формирования"),
        ("Нарушение", "Статусы x/o, одна проба считается один раз"),
        ("Повторный смыв", "Более поздняя дата по тому же цеху и названию точки"),
        ("Контроль", "Даты только для записей с заданной периодичностью"),
        ("Мастер", "Из самой пробы; отсутствие не означает отсутствия ответственного"),
    ])
    return write_xlsx(wb)
