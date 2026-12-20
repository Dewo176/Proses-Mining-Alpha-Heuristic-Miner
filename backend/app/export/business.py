"""Bagian opsional "Ringkasan analisis bisnis" di laporan PDF."""

from reportlab.lib.units import mm
from reportlab.platypus import CondPageBreak, Flowable, Spacer

from app.analysis.deviations import RISK_NAMES, Deviations
from app.analysis.formatting import number, percent_text
from app.analysis.overview import Kpi
from app.analysis.report import BusinessReport
from app.analysis.segments import Segmentation
from app.analysis.waiting import Waiting
from app.core.steps import TableBlock, table
from app.export.blocks import (
    CAPTION,
    GAP,
    NOTE,
    PORTRAIT_WIDTH,
    SECTION,
    data_table,
    key_values,
    paragraph,
)

MAX_ROWS = 15


def business_section(report: BusinessReport) -> list[Flowable]:
    return [
        paragraph("Ringkasan analisis bisnis", SECTION),
        Spacer(0, 4),
        *_kpi(report.kpi),
        *_waiting(report.waiting),
        *_automation(report.segmentation),
        *_deviations(report.deviations),
    ]


def _part(
    title: str, insight: str, block: TableBlock | None = None, note: str | None = None
) -> list[Flowable]:
    story: list[Flowable] = [
        CondPageBreak(55 * mm),
        paragraph(title, CAPTION),
        paragraph(f"Artinya bagi bisnis: {insight}"),
        Spacer(0, GAP),
    ]
    if block:
        story += [data_table(block, PORTRAIT_WIDTH), Spacer(0, 6)]
    if note:
        story.append(paragraph(note, NOTE))
    return [*story, Spacer(0, 14)]


def _kpi(kpi: Kpi) -> list[Flowable]:
    rows = [
        ("Jumlah case", number(kpi.num_cases)),
        ("Median durasi case", kpi.median_duration.text),
        ("P90 durasi case", kpi.p90_duration.text),
        (
            "Mengikuti varian utama",
            f"{percent_text(kpi.main_variant_percentage)} "
            f"({number(kpi.main_variant_cases)} case)",
        ),
        (
            "Case menyimpang",
            f"{number(kpi.deviating_cases)} "
            f"({percent_text(kpi.deviating_percentage)})",
        ),
    ]
    if kpi.value:
        rows.append((f"Total {kpi.value.column}", number(kpi.value.total)))
    return [
        *key_values("KPI", rows, CAPTION),
        paragraph(f"Artinya bagi bisnis: {kpi.insight}"),
        *([paragraph(kpi.note, NOTE)] if kpi.note else []),
        Spacer(0, 14),
    ]


def _waiting(waiting: Waiting) -> list[Flowable]:
    frequent = [t for t in waiting.transitions if t.frequent]
    if not frequent:
        return _part("Bottleneck", waiting.insight)
    block = table(
        "",
        ["Dari", "Ke", "Jumlah", "Median", "P90", "Rata-rata"],
        [
            [t.source, t.target, t.count, t.median.text, t.p90.text, t.mean.text]
            for t in frequent[:MAX_ROWS]
        ],
    )
    facts = " ".join(bottleneck.explanation for bottleneck in waiting.bottlenecks)
    return _part("Bottleneck", f"{facts} {waiting.insight}".strip(), block, waiting.note)


def _automation(segmentation: Segmentation) -> list[Flowable]:
    column = next((c for c in segmentation.columns if c.automation), None)
    if column is None:
        return _part(
            "Mesin dan manusia",
            "Dataset ini tidak punya kolom yang membedakan pekerjaan mesin dan manusia.",
        )
    value = segmentation.value_column
    block = table(
        "",
        [
            column.column, "Case", "Median durasi", "Ikut varian utama",
            *([f"Rata-rata {value}"] if value else []),
        ],
        [
            [
                s.value,
                s.cases,
                s.median_duration.text,
                percent_text(s.main_variant_percentage),
                *([_optional(s.mean_value)] if value else []),
            ]
            for s in column.segments
        ],
    )
    return _part(f"Mesin dan manusia ({column.column})", column.insight, block)


def _deviations(deviations: Deviations) -> list[Flowable]:
    title = "Kasus menyimpang berisiko"
    if not deviations.cases:
        return _part(title, deviations.insight)
    value = deviations.value_column
    block = table(
        "",
        ["Risiko", "Jenis penyimpangan", "Case", *([f"Total {value}"] if value else [])],
        [
            [
                RISK_NAMES[c.risk], c.label, c.cases,
                *([_optional(c.affected_value)] if value else []),
            ]
            for c in deviations.categories[:MAX_ROWS]
        ],
    )
    note = deviations.note
    if deviations.total_categories > MAX_ROWS:
        note = (
            f"Ditampilkan {MAX_ROWS} dari {number(deviations.total_categories)} jenis. "
            f"{note}"
        )
    return _part(title, deviations.insight, block, note)


def _optional(value: float | None) -> int | str:
    return "–" if value is None else round(value)
