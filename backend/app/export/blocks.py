"""Penampil block untuk PDF, pasangan dari BlockRenderer.tsx di frontend.

Semua teks melewati `paragraph()`, yang meng-escape markup ReportLab. Jadi nama
aktivitas seperti "Cek <stok> & kirim" aman di mana pun ia muncul.
"""

import re
from collections.abc import Iterable, Sequence
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    CondPageBreak,
    Flowable,
    KeepTogether,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

from app.core.steps import (
    Block,
    CellStyle,
    FormulaCard,
    SetItem,
    SetsBlock,
    Step,
    TableBlock,
    TextBlock,
    decimal,
    integer,
)

SANS, BOLD, MONO = "DejaVuSans", "DejaVuSans-Bold", "DejaVuSansMono"
ITALIC = "DejaVuSans-Oblique"
for _name in (SANS, BOLD, MONO, ITALIC):
    pdfmetrics.registerFont(
        TTFont(_name, Path(__file__).parent / "fonts" / f"{_name}.ttf")
    )

MARGIN = 16 * mm
PORTRAIT_WIDTH = A4[0] - 2 * MARGIN
LANDSCAPE_WIDTH = landscape(A4)[0] - 2 * MARGIN

INK = colors.HexColor("#0f172a")
MUTED = colors.HexColor("#475569")
LINE = colors.HexColor("#cbd5e1")
HEADER = colors.HexColor("#e2e8f0")
SOFT = colors.HexColor("#f1f5f9")

# Latar, warna teks, dan tebal/tidak; warnanya sama dengan di layar.
CELL_STYLES: dict[CellStyle, tuple[str, str, bool]] = {
    "causal": ("#b9f8cf", "#032e15", True),
    "reverse": ("#b8e6fe", "#052f4a", True),
    "parallel": ("#fee685", "#461901", True),
    "unrelated": ("#f1f5f9", "#45556c", False),
    "accepted": ("#b9f8cf", "#032e15", True),
    "rejected": ("#ffe2e2", "#82181a", False),
    "forced": ("#fee685", "#461901", True),
}

BODY = ParagraphStyle("body", fontName=SANS, fontSize=9.5, leading=14, textColor=INK)
STEP_TITLE = ParagraphStyle(
    "step", BODY, fontName=BOLD, fontSize=13, leading=18, spaceBefore=16
)
SECTION = ParagraphStyle(
    "section", BODY, fontName=BOLD, fontSize=16, leading=22, spaceAfter=6
)
CAPTION = ParagraphStyle("caption", BODY, fontName=BOLD, spaceAfter=4)
NOTE = ParagraphStyle("note", BODY, fontSize=8.5, leading=12, textColor=MUTED)
CELL = ParagraphStyle("cell", BODY, fontSize=8.5, leading=11.5)
LABEL = ParagraphStyle("label", CELL, fontName=BOLD)
_BOX = dict(
    leftIndent=7, rightIndent=7, borderPadding=6, borderWidth=0.5, borderColor=LINE,
    borderRadius=3, backColor=SOFT, spaceBefore=6, spaceAfter=6,
)
FORMULA = ParagraphStyle("formula", BODY, fontName=MONO, fontSize=9, **_BOX)
TEXT = ParagraphStyle("text", BODY, fontSize=9, leading=13, **_BOX)
SETS = ParagraphStyle(
    "sets", BODY, fontName=MONO, fontSize=9, leftIndent=12, firstLineIndent=-12
)

# Kartu rumus. Warna "Di data ini" mengikuti metode, sama dengan --alpha-ink dan
# --heuristic-ink di layar.
ACCENT_INK = {"alpha": "#6d28d9", "heuristic": "#0f766e"}
EXPRESSION = ParagraphStyle("expression", BODY, fontSize=10.5, leading=15)
READING = ParagraphStyle("reading", BODY, fontSize=9, leading=13)
SYMBOL_NOTE = ParagraphStyle("symbols", NOTE, leading=12.5)

# Penulisan rumus, sama dengan formulaNotation.ts: T_L menjadi T dengan subscript
# L, dan huruf tunggal di rumus dicetak miring sebagai variabel. Nama parameter
# seperti min_frequency tidak tersentuh karena hurufnya tidak berdiri sendiri.
# Karakter subscript Unicode (t₁, tᵢ₊₁) juga dijadikan subscript biasa, karena
# glyph-nya di font terlalu kecil untuk dibaca.
NOTATION = re.compile(
    r"(?<![A-Za-z0-9_])([A-Za-z])(?:_([A-Za-z0-9]{1,2}))?(?![A-Za-z0-9_])"
    r"|([\u2080-\u208b\u1d62\u2099\u2c7c]+)"
)
UNICODE_SUBSCRIPTS = str.maketrans("₀₁₂₃₄₅₆₇₈₉₊₋ᵢₙⱼ", "0123456789+-inj")

GAP = 10  # jarak antar block
CELL_PADDING = 5
# Kolom teks yang lebih panjang dari ini dilipat, bukan dianggap melebarkan tabel.
WRAP_WIDTH = 55 * mm
MATRIX_FONT_SIZES = (8.5, 7.5, 6.5)
# Tabel sependek ini tidak dipotong di tengah halaman.
KEEP_TOGETHER_ROWS = 15

# Ditambahkan oleh steps.table() bila barisnya dipotong.
TRUNCATED = re.compile(r"^(.*) \(ditampilkan (\d+) dari (\d+) baris\)$", re.DOTALL)


def paragraph(
    text: str,
    style: ParagraphStyle = BODY,
    *,
    notation: bool = False,
    variables: bool = False,
    label: str | None = None,
) -> Paragraph:
    """`notation`: tulis T_L dengan subscript; `variables`: huruf tunggal miring.

    `label` dicetak tebal di depan teks, misalnya "Dibaca:".
    """
    markup = _notation_markup(text, variables) if notation else _escape(text)
    if label:
        markup = f'<font name="{BOLD}">{_escape(label)}</font> {markup}'
    markup = markup.replace("\n", "<br/>")
    if style.fontName == MONO:
        # Panah di font mono sangat kecil, sehingga ⇒ sulit dibedakan dari →.
        markup = re.sub("[←→⇒⇔]+", rf'<font name="{SANS}">\g<0></font>', markup)
    return Paragraph(markup, style)


def _escape(text: str) -> str:
    # Spasi ganda di formula punya arti; tanpa ini ReportLab menyatukannya.
    return escape(text).replace("  ", "\u00a0 ")


def _notation_markup(text: str, variables: bool) -> str:
    pieces, last = [], 0
    for match in NOTATION.finditer(text):
        base, subscript, unicode_subscript = match.groups()
        if base and not subscript and not variables:
            continue
        pieces.append(_escape(text[last : match.start()]))
        if unicode_subscript:
            subscript = unicode_subscript.translate(UNICODE_SUBSCRIPTS)
        elif variables:
            pieces.append(f'<font name="{ITALIC}">{base}</font>')
        else:
            pieces.append(base)
        if subscript:
            pieces.append(f"<sub>{subscript}</sub>")
        last = match.end()
    pieces.append(_escape(text[last:]))
    return "".join(pieces)


def formula_card(card: FormulaCard, width: float, algorithm: str) -> Table:
    """Pasangan FormulaCard.tsx: tiap bagian rumus, cara membaca, dan contohnya."""
    example_style = ParagraphStyle(
        "example", READING, textColor=colors.HexColor(ACCENT_INK[algorithm])
    )
    rows = []
    for part in card.parts:
        cell = [
            paragraph(part.expression, EXPRESSION, notation=True, variables=True),
            Spacer(0, 3),
            paragraph(part.reading, READING, notation=True, label="Dibaca:"),
        ]
        if part.example:
            cell += [
                Spacer(0, 2),
                paragraph(part.example, example_style, notation=True, label="Di data ini:"),
            ]
        rows.append([cell])
    if card.symbols:
        meanings = " · ".join(f"{s.symbol} = {s.meaning}" for s in card.symbols)
        rows.append([paragraph(meanings, SYMBOL_NOTE, notation=True, label="Simbol:")])
    result = Table(rows, colWidths=[width], hAlign="LEFT")
    result.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), SOFT),
                ("BOX", (0, 0), (-1, -1), 0.5, LINE),
                ("LINEBELOW", (0, 0), (-1, -2), 0.25, LINE),
                ("LEFTPADDING", (0, 0), (-1, -1), 9),
                ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    return result


def formula(text: str, width: float) -> Paragraph:
    """Formula yang terlalu panjang dipatahkan di antara bagiannya.

    Bagian-bagian formula dipisahkan dengan spasi ganda.
    """
    available = width - 2 * FORMULA.leftIndent
    if pdfmetrics.stringWidth(text, MONO, FORMULA.fontSize) > available:
        text = re.sub(r"(?<=[;,])  ", "\n", text)
    return paragraph(text, FORMULA)


def has_unsupported_characters(texts: Iterable[str]) -> bool:
    """Apakah ada karakter, misalnya aksara Jepang, yang tidak ada di font."""
    glyphs = pdfmetrics.getFont(SANS).face.charToGlyph
    return any(ord(char) not in glyphs for text in texts for char in text if char > " ")


def is_wide(step: Step) -> bool:
    """Apakah langkah ini punya tabel yang tidak muat di halaman tegak."""
    return any(
        _natural_width(block) > PORTRAIT_WIDTH
        for block in step.blocks
        if block.type == "table"
    )


def render_block(block: Block, width: float) -> list[Flowable]:
    match block:
        case TableBlock():
            return [*_render_table(block, width), Spacer(0, GAP)]
        case SetsBlock():
            return [*map(_render_set, block.items), Spacer(0, GAP)]
        case TextBlock():
            return [paragraph(block.content, TEXT), Spacer(0, GAP)]


def _render_set(item: SetItem) -> Paragraph:
    members = f"{{ {', '.join(item.value)} }}" if item.value else "∅"
    return paragraph(f"{item.label} = {members}", SETS)


# --------------------------------------------------------------------------
# Tabel
# --------------------------------------------------------------------------

def _is_matrix(block: TableBlock) -> bool:
    """Kolom pertama tanpa judul berisi judul baris."""
    return block.columns[0] == ""


def _cell_text(value: str | int | float) -> str:
    if isinstance(value, str):
        return value
    return integer(int(value)) if float(value).is_integer() else decimal(value)


def _column_widths(block: TableBlock, size: float = CELL.fontSize) -> list[float]:
    """Lebar setiap kolom bila tidak ada teks yang dilipat."""
    return [
        max(
            pdfmetrics.stringWidth(text, BOLD, size)
            for text in [header, *(_cell_text(row[index]) for row in block.rows)]
        )
        + 2 * CELL_PADDING
        + 1
        for index, header in enumerate(block.columns)
    ]


def _natural_width(block: TableBlock) -> float:
    if _is_matrix(block):
        first, *others = _column_widths(block)
        return first + max(others) * len(others)
    # Judul kolom boleh dilipat per kata, jadi tidak ikut melebarkan tabel.
    folded = block.model_copy(
        update={"columns": [max(name.split(), key=len) for name in block.columns]}
    )
    return sum(min(width, WRAP_WIDTH) for width in _column_widths(folded))


def _fit(widths: list[float], available: float) -> list[float]:
    """Kolom sempit tetap utuh; kolom lebar berbagi rata sisa ruangnya."""
    fitted = list(widths)
    remaining = available
    by_width = sorted(range(len(widths)), key=widths.__getitem__)
    for position, index in enumerate(by_width):
        fitted[index] = min(widths[index], remaining / (len(widths) - position))
        remaining -= fitted[index]
    return fitted


def _render_table(block: TableBlock, width: float) -> list[Flowable]:
    truncated = TRUNCATED.match(block.caption)
    caption = truncated[1] if truncated else block.caption
    tables = (
        _matrix(block, caption, width)
        if _is_matrix(block)
        else [(caption, data_table(block, width))]
    )
    flowables: list[Flowable] = []
    for text, table in tables:
        group = [paragraph(text, CAPTION), table]
        if len(block.rows) <= KEEP_TOGETHER_ROWS:
            flowables.append(KeepTogether(group))
        else:
            flowables += [CondPageBreak(50 * mm), *group]
        flowables.append(Spacer(0, 4))
    if truncated:
        shown, total = integer(int(truncated[2])), integer(int(truncated[3]))
        flowables.append(
            paragraph(f"Tabel dipotong: ditampilkan {shown} dari {total} baris.", NOTE)
        )
    return flowables


def _base_style() -> list[tuple]:
    return [
        ("GRID", (0, 0), (-1, -1), 0.5, LINE),
        ("BACKGROUND", (0, 0), (-1, 0), HEADER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), CELL_PADDING),
        ("RIGHTPADDING", (0, 0), (-1, -1), CELL_PADDING),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]


def key_values(
    title: str, rows: list[tuple[str, str]], style: ParagraphStyle = SECTION
) -> list[Flowable]:
    table = Table(
        [[paragraph(name, LABEL), paragraph(value, CELL)] for name, value in rows],
        colWidths=[62 * mm, PORTRAIT_WIDTH - 62 * mm],
        splitInRow=1,
        style=TableStyle(
            [
                ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINE),
                ("LINEABOVE", (0, 0), (-1, 0), 0.5, LINE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 2),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        ),
    )
    return [paragraph(title, style), table, Spacer(0, 16)]


def data_table(block: TableBlock, width: float) -> Table:
    """Tabel biasa; teks panjang dilipat di dalam selnya."""
    numeric = [
        bool(block.rows) and not isinstance(block.rows[0][index], str)
        for index in range(len(block.columns))
    ]

    def cell(text: str, column: int, style: CellStyle | None = None, bold=False):
        _, color, strong = CELL_STYLES[style] if style else (None, INK, bold)
        cell_style = ParagraphStyle(
            "cell",
            CELL,
            fontName=BOLD if strong else SANS,
            textColor=color,
            alignment=TA_RIGHT if numeric[column] else CELL.alignment,
        )
        return paragraph(text, cell_style)

    data = [[cell(name, x, bold=True) for x, name in enumerate(block.columns)]]
    commands = _base_style()
    for y, row in enumerate(block.rows):
        styles = block.cell_styles[y] if block.cell_styles else [None] * len(row)
        data.append([cell(_cell_text(v), x, styles[x]) for x, v in enumerate(row)])
        commands += _backgrounds(styles, y + 1)
    return Table(
        data,
        colWidths=_fit(_column_widths(block), width),
        repeatRows=1,
        splitInRow=1,  # satu sel bisa lebih tinggi dari halaman
        hAlign="LEFT",
        style=TableStyle(commands),
    )


def _matrix(block: TableBlock, caption: str, width: float) -> list[tuple[str, Table]]:
    """Matriks tidak dilipat: font dikecilkan dulu, lalu kolomnya dibagi."""
    count = len(block.columns) - 1
    for size in MATRIX_FONT_SIZES:
        first, *others = _column_widths(block, size)
        cell_width = max(others)
        if first + cell_width * count <= width:
            break
    per_part = max(1, int((width - first) // cell_width))

    parts = []
    for start in range(1, count + 1, per_part):
        columns = range(start, min(start + per_part, count + 1))
        title = caption
        if count > per_part:
            title += (
                f", kolom {block.columns[columns[0]]} "
                f"sampai {block.columns[columns[-1]]}"
            )
        data = [["", *(block.columns[x] for x in columns)]]
        commands = [
            *_base_style(),
            ("FONT", (0, 0), (-1, -1), SANS, size, size + 3),
            ("FONT", (0, 0), (-1, 0), BOLD, size, size + 3),
            ("FONT", (0, 0), (0, -1), BOLD, size, size + 3),
            ("BACKGROUND", (0, 0), (0, -1), HEADER),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("TEXTCOLOR", (0, 0), (-1, -1), INK),
        ]
        for y, row in enumerate(block.rows, start=1):
            data.append([row[0], *(_cell_text(row[x]) for x in columns)])
            if not block.cell_styles:
                continue
            styles = [None, *(block.cell_styles[y - 1][x] for x in columns)]
            commands += _backgrounds(styles, y)
            for x, style in enumerate(styles):
                if style:
                    _, color, strong = CELL_STYLES[style]
                    commands.append(("TEXTCOLOR", (x, y), (x, y), color))
                    if strong:
                        commands.append(("FONTNAME", (x, y), (x, y), BOLD))
        table = Table(
            data,
            colWidths=[first, *(cell_width for _ in columns)],
            repeatRows=1,
            hAlign="LEFT",
            style=TableStyle(commands),
        )
        parts.append((title, table))
    return parts


def _backgrounds(styles: Sequence[CellStyle | None], y: int) -> list[tuple]:
    return [
        ("BACKGROUND", (x, y), (x, y), CELL_STYLES[style][0])
        for x, style in enumerate(styles)
        if style
    ]
