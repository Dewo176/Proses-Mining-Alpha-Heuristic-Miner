"""Menyusun laporan PDF: ringkasan, peringatan, petri net, dan langkah perhitungan."""

import re
import unicodedata
from datetime import datetime
from io import BytesIO
from pathlib import PurePath
from threading import Lock

from PIL.Image import Image as PilImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import (
    BaseDocTemplate,
    CondPageBreak,
    Flowable,
    Frame,
    Image,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.analysis.formatting import date_text
from app.core.petri_net import PetriNet
from app.core.steps import MinerResult, Step, TableBlock, integer
from app.core.store import StoredDataset
from app.export.blocks import (
    BODY,
    BOLD,
    CELL,
    GAP,
    INK,
    LANDSCAPE_WIDTH,
    LINE,
    MARGIN,
    MUTED,
    NOTE,
    PORTRAIT_WIDTH,
    SANS,
    SECTION,
    STEP_TITLE,
    data_table,
    formula,
    formula_card,
    has_unsupported_characters,
    is_wide,
    key_values,
    paragraph,
    render_block,
)
from app.export.business import business_section
from app.miners.heuristic import HeuristicParameters, HeuristicResult

METHOD_NAMES = {"alpha": "Alpha Miner", "heuristic": "Heuristic Miner"}

TITLE = ParagraphStyle("title", BODY, fontName=BOLD, fontSize=24, leading=32)
SUBTITLE = ParagraphStyle("subtitle", BODY, fontSize=12, leading=18, textColor=MUTED)
WARNING = ParagraphStyle("warning", CELL, fontSize=9, leading=13, textColor="#461901")

PROBLEM = colors.HexColor("#ea580c")  # sama dengan petriNetStyle.ts
# Judul, legenda, dan keterangan di halaman petri net. Frontend memakai angka yang
# sama (PDF_AREAS di petriNetLayout.ts) untuk memilih arah layout.
AROUND_PICTURE = 34 * mm
PICTURE_AREAS = {
    "portrait": (PORTRAIT_WIDTH, A4[1] - 2 * MARGIN - AROUND_PICTURE),
    "landscape": (LANDSCAPE_WIDTH, A4[0] - 2 * MARGIN - AROUND_PICTURE),
}
# Teks di gambar tingginya 24 piksel pada skala ekspor 3.
TEXT_PIXELS = 72
MIN_TEXT_POINTS = 8
# Batas pembesaran. Tanpa ini petri net kecil melar selebar halaman.
MAX_TEXT_POINTS = 14

# Cache font ReportLab dipakai bersama, sedangkan request dilayani banyak thread.
_build_lock = Lock()


def build_pdf(
    dataset: StoredDataset,
    result: MinerResult,
    image: PilImage | None,
    created_at: datetime,
    include_business: bool = False,
) -> bytes:
    """`image` hanya boleh None bila petri net memang tidak dibentuk."""
    method = METHOD_NAMES[result.algorithm]
    buffer = BytesIO()
    document = BaseDocTemplate(
        buffer,
        title=f"Laporan Process Mining: {dataset.filename} ({method})",
        pageTemplates=[
            _page_template("portrait", A4),
            _page_template("landscape", landscape(A4)),
        ],
    )

    def make_canvas(*args, **kwargs) -> Canvas:
        return _NumberedCanvas(*args, footer=method, **kwargs)

    aliases = _alias_table(result.aliases)
    orientation, scale = _fit_picture(image, aliases) if image else ("portrait", 0)
    business = (
        [PageBreak(), *business_section(dataset.analysis.report)]
        if include_business
        else []
    )
    story = [
        *_title_page(dataset, result, created_at),
        *_warnings(dataset, result),
        *business,
        NextPageTemplate(orientation),
        PageBreak(),
        *_petri_net_page(result, image, scale, aliases),
        *_steps(result.steps, orientation, result.algorithm),
    ]
    with _build_lock:
        document.build(story, canvasmaker=make_canvas)
    return buffer.getvalue()


def pdf_filename(dataset_filename: str, algorithm: str, created_at: datetime) -> str:
    """Hanya berisi ASCII, supaya aman di header HTTP dan semua sistem file."""
    stem = unicodedata.normalize("NFKD", PurePath(dataset_filename).stem)
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", stem.encode("ascii", "ignore").decode())
    name = name.strip("-.")[:80] or "dataset"
    return f"process-mining_{algorithm}_{name}_{created_at:%Y-%m-%d}.pdf"


# --------------------------------------------------------------------------
# Halaman
# --------------------------------------------------------------------------

def _page_template(name: str, size: tuple[float, float]) -> PageTemplate:
    width, height = size
    frame = Frame(
        MARGIN, MARGIN, width - 2 * MARGIN, height - 2 * MARGIN,
        leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0,
    )
    return PageTemplate(name, [frame], pagesize=size)


class _NumberedCanvas(Canvas):
    """Menunda penulisan halaman sampai jumlah totalnya diketahui."""

    def __init__(self, *args, footer: str, **kwargs):
        super().__init__(*args, **kwargs)
        self._footer = footer
        self._pages: list[dict] = []

    def showPage(self):
        self._pages.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        pages = self._pages
        for number, page in enumerate(pages, start=1):
            self.__dict__.update(page)
            self._draw_footer(f"Halaman {number} dari {len(pages)}")
            super().showPage()
        super().save()

    def _draw_footer(self, text: str):
        right = self._pagesize[0] - MARGIN
        self.setStrokeColor(LINE)
        self.setLineWidth(0.5)
        self.line(MARGIN, 12 * mm, right, 12 * mm)
        self.setFont(SANS, 8)
        self.setFillColor(MUTED)
        self.drawString(MARGIN, 8 * mm, self._footer)
        self.drawRightString(right, 8 * mm, text)


# --------------------------------------------------------------------------
# Halaman judul dan peringatan
# --------------------------------------------------------------------------

def _title_page(
    dataset: StoredDataset, result: MinerResult, created_at: datetime
) -> list[Flowable]:
    method = METHOD_NAMES[result.algorithm]
    summary = dataset.log.summary()
    start, end = (
        date_text(datetime.fromisoformat(summary[key]))
        for key in ("start_date", "end_date")
    )
    story = [
        paragraph("Laporan Process Mining", TITLE),
        paragraph(method, SUBTITLE),
        Spacer(0, 14),
        *key_values(
            "Ringkasan",
            [
                ("Nama dataset", dataset.filename),
                ("Metode", method),
                ("Dibuat pada", f"{date_text(created_at)}, {created_at:%H:%M}"),
                ("Jumlah event", integer(summary["num_events"])),
                ("Jumlah case", integer(summary["num_cases"])),
                ("Jumlah aktivitas", integer(summary["num_activities"])),
                ("Jumlah varian", integer(summary["num_variants"])),
                ("Rentang tanggal", start if start == end else f"{start} – {end}"),
                *(
                    [("Filter aktif", "; ".join(dataset.filter.description))]
                    if dataset.filter
                    else []
                ),
            ],
        ),
    ]
    if isinstance(result, HeuristicResult):
        story += key_values(
            "Parameter yang dipakai",
            _parameter_rows(result.parameters, summary["num_cases"]),
        )
    if has_unsupported_characters([dataset.filename, *result.aliases.values()]):
        story += [
            paragraph(
                "Sebagian karakter pada nama file atau aktivitas tidak tersedia di "
                "font PDF dan tampil sebagai kotak. Di gambar petri net namanya "
                "tetap tampil seperti di aplikasi.",
                NOTE,
            ),
            Spacer(0, GAP),
        ]
    return story


def _parameter_rows(used: HeuristicParameters, num_cases: int) -> list[tuple[str, str]]:
    def number(value: float) -> str:
        return f"{value:g}".replace(".", ",")

    percentage = (
        "tidak dipakai, angka absolutnya diisi langsung"
        if used.min_frequency_pct is None
        else f"{number(used.min_frequency_pct)}% dari {integer(num_cases)} case"
    )
    return [
        ("Dependency minimal", number(used.dependency_threshold)),
        ("Frekuensi minimal", percentage),
        ("Frekuensi minimal (absolut)", f"{integer(used.min_frequency)} kali"),
        ("Selisih dari arc terbaik", number(used.relative_to_best)),
        ("Batas AND", number(used.and_threshold)),
        ("Loop panjang 1", number(used.loop1_threshold)),
        ("Loop panjang 2", number(used.loop2_threshold)),
        ("Hubungkan semua aktivitas", "ya" if used.all_tasks_connected else "tidak"),
    ]


def _warnings(dataset: StoredDataset, result: MinerResult) -> list[Flowable]:
    story: list[Flowable] = []
    for title, messages in (
        ("Peringatan data", dataset.warnings),
        ("Peringatan", [warning.message for warning in result.warnings]),
    ):
        if not messages:
            continue
        box = Table(
            [[paragraph(message, WARNING)] for message in messages],
            colWidths=[PORTRAIT_WIDTH],
            splitInRow=1,
            style=TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#fffbeb")),
                    ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#fbbf24")),
                    ("LINEBELOW", (0, 0), (-1, -2), 0.5, colors.HexColor("#fde68a")),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ]
            ),
        )
        story += [CondPageBreak(40 * mm), paragraph(title, SECTION), box, Spacer(0, 16)]
    return story


# --------------------------------------------------------------------------
# Halaman petri net
# --------------------------------------------------------------------------

def _fit_picture(image: PilImage, aliases: Table) -> tuple[str, float]:
    """Orientasi halaman dan skala (pt per piksel) yang membuat gambar terbesar.

    Tabel alias diberi tempat di halaman yang sama, kecuali bila teks di gambar
    jadi terlalu kecil. Nama aktivitas toh sudah tertulis di dalam gambar.
    """
    for with_aliases in (True, False):
        scales = {}
        for orientation, (width, height) in PICTURE_AREAS.items():
            if with_aliases:
                height -= aliases.wrap(width, height)[1]
            scales[orientation] = min(width / image.width, height / image.height)
        best = max(scales, key=scales.__getitem__)
        if scales[best] * TEXT_PIXELS >= MIN_TEXT_POINTS:
            break
    return best, min(scales[best], MAX_TEXT_POINTS / TEXT_PIXELS)


def _petri_net_page(
    result: MinerResult, image: PilImage | None, scale: float, aliases: Table
) -> list[Flowable]:
    heading = paragraph("Petri net", SECTION)
    if image is None:
        message = paragraph("Petri net tidak dibentuk. Lihat bagian peringatan.")
        return [heading, message, Spacer(0, GAP), aliases]

    picture = BytesIO()
    image.save(picture, "PNG", compress_level=1)
    picture.seek(0)
    return [
        heading,
        Spacer(0, 4),
        Image(picture, width=image.width * scale, height=image.height * scale),
        Spacer(0, GAP),
        _Legend(_legend_items(result)),
        Spacer(0, 7),
        paragraph(_size_text(result.petri_net), NOTE),
        Spacer(0, GAP),
        aliases,
    ]


def _size_text(net: PetriNet) -> str:
    silent = sum(t.silent for t in net.transitions)
    parts = [
        f"{integer(len(net.places))} place",
        f"{integer(len(net.transitions) - silent)} transition",
        *([f"{integer(silent)} silent transition (τ)"] if silent else []),
        f"{integer(len(net.arcs))} arc",
    ]
    text = f"{', '.join(parts)}. Angka di dalam kotak adalah jumlah event."
    if any(arc.dependency is not None for arc in net.arcs):
        text += (
            " Angka di arc adalah nilai dependency; makin tebal garisnya, makin "
            "sering dilalui."
        )
    return text


def _alias_table(aliases: dict[str, str]) -> Table:
    """Pasangan alias dan nama dibagi ke samping supaya hemat tempat."""
    items = list(aliases.items())
    across = min(3, len(items))
    items += [("", "")] * (-len(items) % across)
    rows = [
        [text for pair in items[start:start + across] for text in pair]
        for start in range(0, len(items), across)
    ]
    block = TableBlock(
        caption="Alias aktivitas", columns=["Alias", "Aktivitas"] * across, rows=rows
    )
    # Lebar halaman tegak, supaya muat di kedua orientasi.
    return data_table(block, PORTRAIT_WIDTH)


def _legend_items(result: MinerResult) -> list[str]:
    """Hanya bentuk yang benar-benar ada di petri net ini."""
    net = result.petri_net
    place_types = {place.type for place in net.places}
    silent = {transition.silent for transition in net.transitions}
    structural = any(
        warning.kind == "structural" and any(warning.related.model_dump().values())
        for warning in result.warnings
    )
    present = {
        "Place": "normal" in place_types,
        "Transition": False in silent,
        "Silent transition (τ)": True in silent,
        "Token awal": "source" in place_types,
        "Place akhir": "sink" in place_types,
        "Masalah struktural": structural,
    }
    return [name for name, exists in present.items() if exists]


class _Legend(Flowable):
    """Bentuk yang sama dengan PetriNetLegend.tsx."""

    SIZE = 10
    FONT_SIZE = 8.5

    def __init__(self, items: list[str]):
        super().__init__()
        self._items = items

    def wrap(self, available_width, available_height):
        return available_width, self.SIZE + 2

    def draw(self):
        x = 1
        for name in self._items:
            self._draw_shape(name, x)
            x += self.SIZE + 5
            self.canv.setFillColor(INK)
            self.canv.setFont(SANS, self.FONT_SIZE)
            self.canv.drawString(x, 2, name)
            x += stringWidth(name, SANS, self.FONT_SIZE) + 18

    def _draw_shape(self, name: str, x: float):
        canvas, size, center = self.canv, self.SIZE, self.SIZE / 2
        canvas.saveState()
        canvas.setStrokeColor(INK)
        canvas.setFillColor(INK)
        canvas.setLineWidth(1)
        match name:
            case "Place":
                canvas.circle(x + center, center, center - 0.5)
            case "Transition":
                canvas.rect(x, 0, size, size)
            case "Silent transition (τ)":
                canvas.rect(x + center - 1.5, 0, 3, size, fill=1)
            case "Token awal":
                canvas.circle(x + center, center, center - 0.5)
                canvas.circle(x + center, center, 1.8, fill=1)
            case "Place akhir":
                canvas.setLineWidth(2.5)
                canvas.circle(x + center, center, center - 1.2)
            case "Masalah struktural":
                canvas.setStrokeColor(PROBLEM)
                canvas.setLineWidth(1.5)
                canvas.setDash(3, 1.6)
                canvas.rect(x, 0, size, size)
        canvas.restoreState()


# --------------------------------------------------------------------------
# Langkah perhitungan
# --------------------------------------------------------------------------

def _steps(steps: list[Step], orientation: str, algorithm: str) -> list[Flowable]:
    """`orientation` adalah orientasi halaman petri net, tempat langkah menyambung."""
    story: list[Flowable] = []
    for number, step in enumerate(steps, start=1):
        # Satu langkah tidak dipecah ke dua orientasi, supaya penjelasan tetap
        # berada di dekat tabelnya.
        wanted = "landscape" if is_wide(step) else "portrait"
        if wanted != orientation:
            story += [NextPageTemplate(wanted), PageBreak()]
            orientation = wanted
        elif number == 1:
            story += [Spacer(0, 16), CondPageBreak(90 * mm)]
        if number == 1:
            story += [paragraph("Langkah perhitungan", SECTION), Spacer(0, 4)]
        width = LANDSCAPE_WIDTH if wanted == "landscape" else PORTRAIT_WIDTH
        intro = [
            paragraph(f"{number}. {step.title}", STEP_TITLE),
            Spacer(0, 3),
            paragraph(step.explanation),
            Spacer(0, GAP),
        ]
        if step.formula_card:
            intro += [formula_card(step.formula_card, width, algorithm), Spacer(0, GAP)]
        elif step.formula:
            intro += [formula(step.formula, width), Spacer(0, GAP)]
        story += [CondPageBreak(70 * mm), KeepTogether(intro)]
        for block in step.blocks:
            story += render_block(block, width)
    # Jarak setelah block terakhir bisa jatuh tepat di batas halaman dan
    # membuat halaman kosong di akhir laporan.
    while story and isinstance(story[-1], Spacer):
        story.pop()
    return story
