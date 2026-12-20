"""Ringkasan KPI, analisis varian, dan tren bulanan."""

import pandas as pd
from pydantic import BaseModel

from app.analysis.cases import CaseTable
from app.analysis.formatting import (
    MONTHS,
    Duration,
    duration,
    number,
    percent_text,
    share,
)
from app.core.eventlog import EventLog

MAX_VARIANTS = 100
# Di bawah ini varian utama terlalu lemah untuk dianggap sebagai alur normal.
WEAK_MAIN_VARIANT = 50


class TotalValue(BaseModel):
    column: str
    total: float
    mean: float
    cases_without_value: int


class Kpi(BaseModel):
    num_cases: int
    median_duration: Duration
    p90_duration: Duration
    main_variant_cases: int
    main_variant_percentage: float
    deviating_cases: int
    deviating_percentage: float
    value: TotalValue | None
    insight: str
    note: str | None


class Variant(BaseModel):
    number: int
    activities: list[str]
    cases: int
    percentage: float
    cumulative_percentage: float
    median_duration: Duration


class Variants(BaseModel):
    items: list[Variant]
    total: int  # bisa lebih banyak dari `items`
    insight: str


class Month(BaseModel):
    month: str  # "2020-09"
    cases: int
    median_duration: Duration | None  # None bila tidak ada case


class Trend(BaseModel):
    months: list[Month]
    insight: str
    note: str


def build_kpi(cases: CaseTable) -> Kpi:
    durations, variants = cases.data["duration"], cases.data["variant"]
    total = len(durations)
    followed = int((variants == 1).sum())
    percentage = share(followed, total)
    median, p90 = durations.median(), durations.quantile(0.9)

    value = None
    if cases.values is not None:
        value = TotalValue(
            column=cases.value_column,
            total=round(float(cases.values.sum()), 2),
            mean=round(float(cases.values.mean()), 2),
            cases_without_value=int(cases.values.isna().sum()),
        )
    note = None
    if percentage < WEAK_MAIN_VARIANT:
        note = (
            f"Varian utama hanya mencakup {percent_text(percentage)} case. Alur normal "
            'proses ini tidak jelas, jadi case yang "menyimpang" belum tentu salah.'
        )
    return Kpi(
        num_cases=total,
        median_duration=duration(median),
        p90_duration=duration(p90),
        main_variant_cases=followed,
        main_variant_percentage=percentage,
        deviating_cases=total - followed,
        deviating_percentage=share(total - followed, total),
        value=value,
        insight=(
            f"Separuh case selesai dalam {duration(median).text}, dan 1 dari 10 case "
            f"butuh lebih dari {duration(p90).text}. Gunakan angka kedua saat "
            "menjanjikan batas waktu ke pelanggan."
        ),
        note=note,
    )


def build_variants(log: EventLog, cases: CaseTable) -> Variants:
    total = len(cases.data)
    medians = cases.data.groupby("variant")["duration"].median()
    items, running = [], 0
    for rank, (trace, count) in enumerate(log.variants[:MAX_VARIANTS], start=1):
        running += count
        items.append(
            Variant(
                number=rank,
                activities=list(trace),
                cases=count,
                percentage=share(count, total),
                cumulative_percentage=share(running, total),
                median_duration=duration(medians[rank]),
            )
        )
    main = items[0]
    if len(log.variants) == 1:
        insight = "Semua case mengikuti satu alur yang sama, jadi prosesnya seragam."
    elif main.percentage >= 80:
        insight = (
            f"Proses sudah sangat seragam: {percent_text(main.percentage)} case "
            f"mengikuti satu alur. {number(len(log.variants) - 1)} varian lain hanya "
            f"mencakup {number(total - main.cases)} case, jadi cukup ditangani sebagai "
            "pengecualian."
        )
    else:
        needed = next(
            (v.number for v in items if v.cumulative_percentage >= 80), None
        )
        insight = (
            f"Proses berjalan dengan {number(len(log.variants))} cara berbeda, dan cara "
            f"tersering hanya {percent_text(main.percentage)} case. "
            + (
                f"Dengan membakukan {needed} varian teratas, 80% case sudah tercakup."
                if needed
                else f"{len(items)} varian teratas pun belum mencakup 80% case."
            )
        )
    return Variants(items=items, total=len(log.variants), insight=insight)


def build_trend(cases: CaseTable) -> Trend:
    """Case dihitung di bulan event pertamanya."""
    month = cases.data["start"].dt.to_period("M")
    grouped = cases.data.groupby(month)["duration"].agg(["size", "median"])
    grouped = grouped.reindex(
        pd.period_range(grouped.index.min(), grouped.index.max(), freq="M")
    )
    months = [
        Month(
            month=str(period),
            cases=0 if pd.isna(size) else int(size),
            median_duration=None if pd.isna(median) else duration(median),
        )
        for period, size, median in grouped.itertuples()
    ]
    return Trend(
        months=months,
        insight=_trend_insight(months),
        note=(
            "Case dihitung pada bulan event pertamanya. Bulan pertama dan terakhir bisa "
            "tampak lebih sepi bila datanya tidak mencakup satu bulan penuh."
        ),
    )


def _trend_insight(months: list[Month]) -> str:
    # Bulan di ujung data sering tidak penuh, jadi tidak ikut dibandingkan.
    full = [m for m in months[1:-1] if m.median_duration]
    if len(full) < 2:
        return "Data belum cukup panjang untuk menilai tren bulanan."
    busiest = max(full, key=lambda m: m.cases)
    quietest = min(full, key=lambda m: m.cases)
    slowest = max(full, key=lambda m: m.median_duration.seconds)
    fastest = min(full, key=lambda m: m.median_duration.seconds)
    volume = (
        f"Jumlah case per bulan berkisar {number(quietest.cases)} sampai "
        f"{number(busiest.cases)}"
    )
    if slowest.median_duration.seconds <= 1.1 * fastest.median_duration.seconds:
        return (
            f"{volume}, tetapi median durasinya stabil di sekitar "
            f"{fastest.median_duration.text} sampai {slowest.median_duration.text}. "
            "Lama proses tidak tampak dipengaruhi ramai atau sepinya bulan."
        )
    return (
        f"{volume}. Durasi paling lama terjadi pada {month_name(slowest.month)} (median "
        f"{slowest.median_duration.text}), paling cepat pada "
        f"{month_name(fastest.month)} ({fastest.median_duration.text})."
    )


def month_name(month: str) -> str:
    year, index = month.split("-")
    return f"{MONTHS[int(index) - 1]} {year}"
