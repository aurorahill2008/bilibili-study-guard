from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output" / "docx" / "bilibili-study-guard-project-brief.docx"
SCREENSHOTS = ROOT / "docs" / "screenshots"

BLUE = "1F5FAF"
LIGHT_BLUE = "EAF2FB"
PALE_BLUE = "F5F9FE"
LIGHT_GRAY = "D9D9D9"
TEXT = RGBColor(23, 32, 51)
MUTED = RGBColor(71, 85, 110)


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=70, start=120, bottom=70, end=120):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for name, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{name}"))
        if node is None:
            node = OxmlElement(f"w:{name}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_borders(table, color=LIGHT_GRAY, size="6"):
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.first_child_found_in("w:tblBorders")
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        tag = f"w:{edge}"
        element = borders.find(qn(tag))
        if element is None:
            element = OxmlElement(tag)
            borders.append(element)
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), size)
        element.set(qn("w:color"), color)


def remove_table_borders(table):
    set_table_borders(table, color="FFFFFF", size="0")


def remove_paragraph_borders(paragraph_or_style):
    element = paragraph_or_style._element
    p_pr = element.get_or_add_pPr()
    borders = p_pr.find(qn("w:pBdr"))
    if borders is not None:
        p_pr.remove(borders)


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def set_run_font(run, size=None, bold=None, color=None, font="Microsoft YaHei"):
    run.font.name = font
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), font)
    run._element.get_or_add_rPr().rFonts.set(qn("w:ascii"), font)
    run._element.get_or_add_rPr().rFonts.set(qn("w:hAnsi"), font)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color


def add_heading(doc, text, level=1):
    paragraph = doc.add_heading(text, level=level)
    paragraph.paragraph_format.space_before = Pt(5 if level == 1 else 4)
    paragraph.paragraph_format.space_after = Pt(2)
    paragraph.paragraph_format.keep_with_next = True
    for run in paragraph.runs:
        set_run_font(run, size=15 if level == 1 else 12, bold=True, color=RGBColor(0, 0, 0))
    return paragraph


def add_body(doc, text, bold_lead=None):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_after = Pt(3)
    paragraph.paragraph_format.line_spacing = 1.15
    if bold_lead and text.startswith(bold_lead):
        lead = paragraph.add_run(bold_lead)
        set_run_font(lead, size=10.2, bold=True, color=TEXT)
        rest = paragraph.add_run(text[len(bold_lead):])
        set_run_font(rest, size=10.2, color=MUTED)
    else:
        run = paragraph.add_run(text)
        set_run_font(run, size=10.2, color=MUTED)
    return paragraph


def add_bullet(doc, text):
    paragraph = doc.add_paragraph(style="List Bullet")
    paragraph.paragraph_format.space_after = Pt(2.5)
    paragraph.paragraph_format.line_spacing = 1.15
    for run in paragraph.runs:
        set_run_font(run, size=10, color=MUTED)
    return paragraph


def add_table_text(cell, text, bold=False, color=TEXT, size=9.2, align=WD_ALIGN_PARAGRAPH.LEFT):
    paragraph = cell.paragraphs[0]
    paragraph.alignment = align
    paragraph.paragraph_format.space_after = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.15
    run = paragraph.add_run(text)
    set_run_font(run, size=size, bold=bold, color=color)
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    set_cell_margins(cell)


doc = Document()
section = doc.sections[0]
section.page_width = Cm(21.0)
section.page_height = Cm(29.7)
section.top_margin = Cm(1.3)
section.bottom_margin = Cm(1.15)
section.left_margin = Cm(1.7)
section.right_margin = Cm(1.7)

styles = doc.styles
normal = styles["Normal"]
normal.font.name = "Microsoft YaHei"
normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
normal.font.size = Pt(10.5)
normal.font.color.rgb = MUTED

title_style = styles["Title"]
title_style.font.name = "Microsoft YaHei"
title_style._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
title_style.font.size = Pt(25)
title_style.font.bold = True
title_style.font.color.rgb = RGBColor(0, 0, 0)
title_style.paragraph_format.space_after = Pt(4)
remove_paragraph_borders(title_style)

for style_name in ("Heading 1", "Heading 2"):
    style = styles[style_name]
    style.font.name = "Microsoft YaHei"
    style._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
    style.font.color.rgb = RGBColor(0, 0, 0)

title = doc.add_paragraph(style="Title")
title.add_run("Bilibili Study Guard 项目速览")
remove_paragraph_borders(title)

subtitle = doc.add_paragraph()
subtitle.paragraph_format.space_after = Pt(8)
run = subtitle.add_run("基于 AI 协作开发的专注型 Chromium 浏览器扩展")
set_run_font(run, size=12, color=MUTED)

intro = add_body(
    doc,
    "本项目针对视频平台中学习资源与娱乐推荐混杂的问题，使用作者 UID 白名单只保留三个学习账号的视频与个人空间。扩展通过 B 站公开接口确认视频作者，处理单页应用导航，并在异常情况下默认拦截。项目已在 Microsoft Edge 和 Google Chrome 中完成部署与验证。"
)
intro.paragraph_format.space_after = Pt(8)

metrics = doc.add_table(rows=2, cols=4)
metrics.alignment = WD_TABLE_ALIGNMENT.CENTER
metrics.autofit = False
metric_values = ["3", "5 秒", "2", "0"]
metric_labels = ["允许账号", "作者查询超时", "部署浏览器", "登录 Cookie 读取"]
for col in range(4):
    metrics.columns[col].width = Cm(4.25)
    set_cell_shading(metrics.cell(0, col), LIGHT_BLUE)
    set_cell_shading(metrics.cell(1, col), PALE_BLUE)
    add_table_text(metrics.cell(0, col), metric_values[col], bold=True, color=RGBColor(31, 95, 175), size=15, align=WD_ALIGN_PARAGRAPH.CENTER)
    add_table_text(metrics.cell(1, col), metric_labels[col], color=MUTED, size=8.5, align=WD_ALIGN_PARAGRAPH.CENTER)
set_table_borders(metrics)

add_heading(doc, "实现思路", level=1)
steps = [
    "导航发生：内容脚本在 document_start 执行，先隐藏未判定页面。",
    "识别页面：允许指定 UID 的个人空间；视频页则提取 BV 号。",
    "校验作者：后台 Service Worker 调用公开接口查询 owner.mid。",
    "执行策略：UID 命中白名单才显示页面；超时、异常或不匹配均跳转学习主页。",
    "持续防护：监听 History State 更新，对 B 站无刷新跳转重新判断。"
]
for index, step in enumerate(steps, start=1):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.left_indent = Cm(0.2)
    paragraph.paragraph_format.first_line_indent = Cm(-0.2)
    paragraph.paragraph_format.space_after = Pt(2.5)
    number = paragraph.add_run(f"{index}. ")
    set_run_font(number, size=10, bold=True, color=RGBColor(31, 95, 175))
    text = paragraph.add_run(step)
    set_run_font(text, size=10, color=MUTED)

add_heading(doc, "核心界面", level=1)
image_table = doc.add_table(rows=2, cols=2)
image_table.alignment = WD_TABLE_ALIGNMENT.CENTER
image_table.autofit = False
remove_table_borders(image_table)
image_files = [
    (SCREENSHOTS / "study-home.png", "允许内容入口"),
    (SCREENSHOTS / "blocked-video.png", "非允许作者被拦截")
]
for col, (image_path, caption) in enumerate(image_files):
    cell = image_table.cell(0, col)
    cell.width = Cm(8.5)
    paragraph = cell.paragraphs[0]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.add_run().add_picture(str(image_path), width=Cm(8.0))
    cap_cell = image_table.cell(1, col)
    add_table_text(cap_cell, caption, color=MUTED, size=8.5, align=WD_ALIGN_PARAGRAPH.CENTER)

doc.add_page_break()

add_heading(doc, "AI 协作过程", level=1)
roles = doc.add_table(rows=6, cols=2)
roles.alignment = WD_TABLE_ALIGNMENT.CENTER
roles.autofit = False
roles.columns[0].width = Cm(8.4)
roles.columns[1].width = Cm(8.4)
headers = ["人的责任", "AI 工具协助"]
for col, header in enumerate(headers):
    set_cell_shading(roles.cell(0, col), BLUE)
    add_table_text(roles.cell(0, col), header, bold=True, color=RGBColor(255, 255, 255), size=10.5, align=WD_ALIGN_PARAGRAPH.CENTER)
set_repeat_table_header(roles.rows[0])
human = [
    "提出真实学习场景与允许名单",
    "确定 fail-closed 和不读取 Cookie",
    "选择扩展独立实现并完成取舍",
    "完成 Edge 和 Chrome 部署验收",
    "发现重复试错并要求切换路径"
]
ai = [
    "比较策略工具和扩展实现方案",
    "生成内容脚本 Service Worker 和 DNR",
    "辅助定位安装与导航问题",
    "重构统一策略模块并补充测试",
    "整理技术文档与展示材料"
]
for row in range(1, 6):
    if row % 2 == 0:
        set_cell_shading(roles.cell(row, 0), PALE_BLUE)
        set_cell_shading(roles.cell(row, 1), PALE_BLUE)
    add_table_text(roles.cell(row, 0), human[row - 1], size=9.2)
    add_table_text(roles.cell(row, 1), ai[row - 1], size=9.2)
set_table_borders(roles)

add_heading(doc, "验证结果", level=1)
validation = doc.add_table(rows=5, cols=3)
validation.alignment = WD_TABLE_ALIGNMENT.CENTER
validation.autofit = False
widths = [Cm(4.2), Cm(9.4), Cm(3.2)]
for col, width in enumerate(widths):
    validation.columns[col].width = width
headers = ["验证项", "样本和范围", "结果"]
for col, header in enumerate(headers):
    set_cell_shading(validation.cell(0, col), BLUE)
    add_table_text(validation.cell(0, col), header, bold=True, color=RGBColor(255, 255, 255), size=9.5, align=WD_ALIGN_PARAGRAPH.CENTER)
set_repeat_table_header(validation.rows[0])
rows = [
    ("策略单元测试", "UID BVID URL 分类和失败关闭", "5 / 5 通过"),
    ("静态校验", "Manifest 6 条 DNR 和 4 个 JavaScript 文件", "通过"),
    ("公开 API 样本", "3 个允许 BV 和 1 个拒绝 BV", "4 / 4 通过"),
    ("浏览器部署", "Microsoft Edge 和 Google Chrome", "通过")
]
for row_index, row_values in enumerate(rows, start=1):
    if row_index % 2 == 0:
        for col in range(3):
            set_cell_shading(validation.cell(row_index, col), PALE_BLUE)
    for col, value in enumerate(row_values):
        color = RGBColor(0, 128, 76) if col == 2 else TEXT
        add_table_text(
            validation.cell(row_index, col),
            value,
            bold=(col == 2),
            color=color,
            size=9,
            align=WD_ALIGN_PARAGRAPH.CENTER if col == 2 else WD_ALIGN_PARAGRAPH.LEFT
        )
set_table_borders(validation)

add_heading(doc, "样本证据", level=1)
samples = doc.add_table(rows=5, cols=3)
samples.alignment = WD_TABLE_ALIGNMENT.CENTER
samples.autofit = False
sample_widths = [Cm(4.0), Cm(7.1), Cm(5.7)]
for col, width in enumerate(sample_widths):
    samples.columns[col].width = width
sample_headers = ["作者", "BV 号", "作者 UID 或结果"]
for col, header in enumerate(sample_headers):
    set_cell_shading(samples.cell(0, col), LIGHT_BLUE)
    add_table_text(samples.cell(0, col), header, bold=True, color=TEXT, size=9, align=WD_ALIGN_PARAGRAPH.CENTER)
sample_rows = [
    ("江协科技", "BV1th411z7sn", "383400717"),
    ("硬件茶谈", "BV1BG4y137mG", "14871346"),
    ("穗穗西语", "BV1Ck4y1w7SB", "700855596"),
    ("非允许作者", "BV14Pnp6hEZY", "BLOCK")
]
for row_index, row_values in enumerate(sample_rows, start=1):
    for col, value in enumerate(row_values):
        color = RGBColor(194, 59, 42) if row_index == 4 and col == 2 else TEXT
        add_table_text(samples.cell(row_index, col), value, bold=(col == 2), color=color, size=9, align=WD_ALIGN_PARAGRAPH.CENTER)
set_table_borders(samples)

add_heading(doc, "工程收获与边界", level=1)
add_body(doc, "工程收获：把模糊的“少看娱乐视频”转化为可执行规则，理解 Manifest V3、异步消息、导航监听、静态请求规则和默认拒绝策略。", bold_lead="工程收获：")
add_body(doc, "诚实边界：AI 加快了编码、测试和文档整理，但需求边界、技术取舍、停止条件和最终验收由人承担。本项目不声称全部代码独立手写。", bold_lead="诚实边界：")
add_body(doc, "项目限制：用户仍可停用扩展；接口和 URL 结构可能变化；白名单目前需要修改本地策略文件；项目定位是自律工具，不是企业级安全产品。", bold_lead="项目限制：")

footer = section.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
footer_run = footer.add_run("Bilibili Study Guard 项目速览")
set_run_font(footer_run, size=8, color=RGBColor(122, 138, 162))

doc.core_properties.title = "Bilibili Study Guard 项目速览"
doc.core_properties.subject = "AI 协作开发的 Chromium 浏览器扩展"
doc.core_properties.author = ""
doc.core_properties.keywords = "Manifest V3, AI 协作, 浏览器扩展, Bilibili"

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUTPUT)
print(OUTPUT)
