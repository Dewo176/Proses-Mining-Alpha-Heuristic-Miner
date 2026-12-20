"""Perbandingan antar kelompok case menurut kolom kategorikal."""

import pandas as pd
from pydantic import BaseModel

from app.analysis.cases import CaseTable, ColumnProfile, is_automated
from app.analysis.formatting import Duration, duration, number, percent_text, share

# Kelompok yang lebih kecil tetap ditampilkan, tetapi tidak dipakai menarik
# kesimpulan karena mediannya mudah berubah oleh beberapa case saja.
MIN_GROUP = 30
# Selisih di bawah ini dianggap tidak berarti untuk keputusan bisnis.
SAME_DURATION = 0.05
SAME_PERCENTAGE = 1.0


class Segment(BaseModel):
    value: str
    cases: int
    percentage: float
    median_duration: Duration
    main_variant_percentage: float
    mean_value: float | None


class SegmentColumn(BaseModel):
    column: str
    automation: bool  # membedakan pekerjaan mesin dan manusia
    segments: list[Segment]
    insight: str


class Segmentation(BaseModel):
    columns: list[SegmentColumn]  # kolom otomasi selalu yang pertama
    value_column: str | None
    skipped: list[ColumnProfile]
    insight: str


def build_segmentation(cases: CaseTable) -> Segmentation:
    names = sorted(cases.categorical, key=lambda name: name != cases.automation_column)
    columns = [_segment_column(cases, name) for name in names]
    return Segmentation(
        columns=columns,
        value_column=cases.value_column,
        skipped=[
            column
            for column in cases.columns
            if column.kind != "categorical" and column.name != cases.value_column
        ],
        insight=_overall_insight(columns),
    )


def _segment_column(cases: CaseTable, name: str) -> SegmentColumn:
    frame = pd.DataFrame(
        {
            "group": cases.attributes[name],
            "duration": cases.data["duration"],
            "main": cases.data["variant"] == 1,
        }
    )
    if cases.values is not None:
        frame["value"] = cases.values
    total = len(frame)
    segments = []
    for value, group in frame.groupby("group", sort=False):
        mean = group["value"].mean() if "value" in group else float("nan")
        segments.append(
            Segment(
                value=value,
                cases=len(group),
                percentage=share(len(group), total),
                median_duration=duration(group["duration"].median()),
                main_variant_percentage=share(group["main"].sum(), len(group)),
                mean_value=None if pd.isna(mean) else round(float(mean), 2),
            )
        )
    if all(_is_number(segment.value) for segment in segments):
        segments.sort(key=lambda s: float(s.value))  # misalnya tahun
    else:
        segments.sort(key=lambda s: (-s.cases, s.value))
    automation = name == cases.automation_column
    return SegmentColumn(
        column=name,
        automation=automation,
        segments=segments,
        insight=_automation_insight(segments) if automation else _insight(name, segments),
    )


def _is_number(text: str) -> bool:
    try:
        float(text)
    except ValueError:
        return False
    return True


def _comparable(segments: list[Segment]) -> list[Segment]:
    return [segment for segment in segments if segment.cases >= MIN_GROUP]


def _same_duration(a: Segment, b: Segment) -> bool:
    low, high = sorted((a.median_duration.seconds, b.median_duration.seconds))
    return high - low <= SAME_DURATION * high


def _automation_insight(segments: list[Segment]) -> str:
    groups = _comparable(segments)
    machine = max(
        (s for s in groups if is_automated(s.value)), key=lambda s: s.cases, default=None
    )
    human = max(
        (s for s in groups if not is_automated(s.value)),
        key=lambda s: s.cases,
        default=None,
    )
    if machine is None or human is None:
        return (
            f"Salah satu kelompok berisi kurang dari {MIN_GROUP} case, jadi belum bisa "
            "disimpulkan."
        )
    times = (
        f"{machine.median_duration.text} untuk {machine.value} dan "
        f"{human.median_duration.text} untuk {human.value}"
    )
    same_duration = _same_duration(machine, human)
    if same_duration:
        text = f"Otomasi belum terlihat mempercepat proses: median durasinya {times}."
    elif machine.median_duration.seconds < human.median_duration.seconds:
        saved = 1 - machine.median_duration.seconds / human.median_duration.seconds
        text = (
            f"Case yang ditangani {machine.value} selesai {number(100 * saved)}% lebih "
            f"cepat: median {times}."
        )
    else:
        text = f"Case yang ditangani {machine.value} justru lebih lama: median {times}."

    gap = machine.main_variant_percentage - human.main_variant_percentage
    rates = (
        f"{percent_text(machine.main_variant_percentage)} berbanding "
        f"{percent_text(human.main_variant_percentage)}"
    )
    if abs(gap) < SAME_PERCENTAGE:
        text += f" Kepatuhan pada alur utama juga hampir sama ({rates})."
    else:
        better = machine if gap > 0 else human
        text += f" {better.value} lebih patuh pada alur utama ({rates})."
    if same_duration and abs(gap) < SAME_PERCENTAGE:
        text += (
            " Menambah otomasi saja belum tentu memperpendek proses; kurangi dulu "
            "waktu tunggu di bottleneck."
        )
    return text


def _insight(name: str, segments: list[Segment]) -> str:
    groups = _comparable(segments)
    if len(groups) < 2:
        return (
            f"Kurang dari dua kelompok {name} berisi minimal {MIN_GROUP} case, jadi "
            "belum bisa dibandingkan."
        )
    fastest = min(groups, key=lambda s: s.median_duration.seconds)
    slowest = max(groups, key=lambda s: s.median_duration.seconds)
    if _same_duration(fastest, slowest):
        return (
            f"{name} tidak berpengaruh berarti pada lama proses: median tiap kelompok "
            f"berkisar {fastest.median_duration.text} sampai "
            f"{slowest.median_duration.text}."
        )
    return (
        f"Case dengan {name} {slowest.value} paling lama (median "
        f"{slowest.median_duration.text}), sedangkan {fastest.value} paling cepat "
        f"({fastest.median_duration.text})."
    )


def _overall_insight(columns: list[SegmentColumn]) -> str:
    if not columns:
        return (
            "Tidak ada kolom kategorikal yang bisa dibandingkan di dataset ini."
        )
    if columns[0].automation:
        return columns[0].insight
    different = [c for c in columns if "tidak berpengaruh berarti" not in c.insight]
    if not different:
        return (
            "Tidak ada kelompok yang lama prosesnya berbeda berarti, jadi perbaikan "
            "sebaiknya dilakukan pada prosesnya, bukan pada kelompok tertentu."
        )
    return different[0].insight
