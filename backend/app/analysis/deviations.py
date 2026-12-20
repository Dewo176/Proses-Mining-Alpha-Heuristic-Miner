"""Case yang tidak mengikuti varian utama, dikelompokkan menurut penyimpangannya."""

import re
from collections import Counter
from dataclasses import dataclass
from typing import Literal

import pandas as pd
from pydantic import BaseModel

from app.analysis.cases import CaseTable
from app.analysis.formatting import duration_text, number, percent_text, share
from app.core.eventlog import EventLog, Trace

Risk = Literal["high", "medium", "unrated"]
Kind = Literal["order", "skipped", "repeated", "extra", "other"]
RISK_ORDER: dict[Risk, int] = {"high": 0, "medium": 1, "unrated": 2}
RISK_NAMES: dict[Risk, str] = {
    "high": "Tinggi", "medium": "Sedang", "unrated": "Belum dinilai",
}
MAX_CATEGORIES = 100

# Urutan yang terbalik (yang terjadi lebih dulu, yang seharusnya lebih dulu) untuk
# aktivitas klaim asuransi. Dataset lain memakai label generik.
_KNOWN_ORDERS: dict[tuple[str, str], tuple[str, Risk, str]] = {
    ("payment sent", "claim decision"): (
        "Pembayaran sebelum keputusan klaim",
        "high",
        "Uang keluar sebelum klaim disetujui, sehingga bisa terbayar untuk klaim yang "
        "seharusnya ditolak.",
    ),
    ("close claim", "payment sent"): (
        "Klaim ditutup sebelum pembayaran",
        "high",
        "Klaim tercatat selesai padahal pembayarannya belum dikirim, sehingga "
        "kewajiban ke nasabah bisa terlewat.",
    ),
    ("claim decision", "assign claim"): (
        "Keputusan sebelum klaim ditugaskan",
        "medium",
        "Klaim diputuskan sebelum ada petugas yang bertanggung jawab.",
    ),
    ("payment sent", "set reserve"): (
        "Cadangan dana diatur terlambat",
        "medium",
        "Pembayaran dikirim sebelum cadangan dananya dicatat.",
    ),
}


class DeviationCategory(BaseModel):
    id: str
    label: str
    kind: Kind
    risk: Risk
    explanation: str
    cases: int
    percentage: float  # dari seluruh case
    affected_value: float | None


class Deviations(BaseModel):
    cases: int
    percentage: float
    affected_value: float | None
    high_risk_cases: int  # satu case bisa masuk beberapa kategori, di sini dihitung sekali
    high_risk_value: float | None
    value_column: str | None
    categories: list[DeviationCategory]
    total_categories: int
    insight: str
    note: str


class CasePage(BaseModel):
    """Baris tabel case menyimpang, sudah siap tampil."""

    columns: list[str]
    rows: list[list[str]]
    total: int


@dataclass(frozen=True)
class DeviationAnalysis:
    summary: Deviations
    categories_of: dict[int, list[str]]  # nomor varian -> id kategori
    labels: dict[str, str]


@dataclass(frozen=True)
class _Finding:
    id: str
    kind: Kind
    label: str
    risk: Risk
    explanation: str


def build_deviations(log: EventLog, cases: CaseTable) -> DeviationAnalysis:
    main = log.variants[0][0]
    findings: dict[str, _Finding] = {}
    categories_of: dict[int, list[str]] = {}
    for rank, (trace, _) in enumerate(log.variants[1:], start=2):
        found = find_deviations(trace, main)
        findings.update((finding.id, finding) for finding in found)
        categories_of[rank] = [finding.id for finding in found]

    data, values = cases.data, cases.values
    variant_size = data["variant"].value_counts()
    variant_value = None if values is None else values.groupby(data["variant"]).sum()

    def totals(ranks: list[int]) -> tuple[int, float | None]:
        money = None
        if variant_value is not None:
            money = round(float(sum(variant_value[rank] for rank in ranks)), 2)
        return int(sum(variant_size[rank] for rank in ranks)), money

    ranks_of: dict[str, list[int]] = {finding_id: [] for finding_id in findings}
    for rank, ids in categories_of.items():
        for finding_id in ids:
            ranks_of[finding_id].append(rank)

    categories = []
    for finding in findings.values():
        count, money = totals(ranks_of[finding.id])
        categories.append(
            DeviationCategory(
                id=finding.id,
                label=finding.label,
                kind=finding.kind,
                risk=finding.risk,
                explanation=finding.explanation,
                cases=count,
                percentage=share(count, len(data)),
                affected_value=money,
            )
        )
    categories.sort(key=lambda c: (RISK_ORDER[c.risk], -c.cases, c.label))

    high = {c.id for c in categories if c.risk == "high"}
    high_cases, high_value = totals(
        [rank for rank, ids in categories_of.items() if high.intersection(ids)]
    )
    total, affected = totals(list(categories_of))
    summary = Deviations(
        cases=total,
        percentage=share(total, len(data)),
        affected_value=affected,
        high_risk_cases=high_cases,
        high_risk_value=high_value,
        value_column=cases.value_column,
        categories=categories[:MAX_CATEGORIES],
        total_categories=len(categories),
        insight=_insight(total, high_cases, high_value, categories),
        note=(
            "Urutan normal diambil dari varian utama. Satu case bisa masuk lebih dari "
            "satu kategori. Data hanya menunjukkan urutan pencatatan; periksa dulu "
            "apakah kejadiannya benar atau sekadar salah catat waktu."
        ),
    )
    return DeviationAnalysis(
        summary, categories_of, {c.id: c.label for c in categories}
    )


def find_deviations(trace: Trace, main: Trace) -> list[_Finding]:
    """Semua perbedaan satu varian terhadap varian utama."""
    position, normal = _first_positions(trace), _first_positions(main)
    counts, normal_counts = Counter(trace), Counter(main)
    shared = [activity for activity in normal if activity in position]
    findings = [
        _reversed(later, earlier)
        for i, earlier in enumerate(shared)
        for later in shared[i + 1:]
        if position[later] < position[earlier]
    ]
    for activity in normal:
        if activity not in position:
            findings.append(
                _Finding(
                    f"skipped:{activity}", "skipped", f"{activity} dilewati", "unrated",
                    f"Varian utama selalu memuat {activity}, tetapi di case ini tidak "
                    "ada.",
                )
            )
        elif counts[activity] != normal_counts[activity]:
            findings.append(
                _Finding(
                    f"repeated:{activity}", "repeated",
                    f"Jumlah {activity} tidak biasa", "unrated",
                    f"{activity} terjadi {normal_counts[activity]} kali di varian "
                    "utama, tetapi jumlahnya berbeda di case ini.",
                )
            )
    findings += [
        _Finding(
            f"extra:{activity}", "extra", f"{activity} di luar alur utama", "unrated",
            f"{activity} tidak ada di varian utama.",
        )
        for activity in position
        if activity not in normal
    ]
    if not findings and trace != main:
        findings.append(
            _Finding(
                "other", "other", "Pengulangan dengan urutan lain", "unrated",
                "Aktivitas dan jumlahnya sama dengan varian utama, tetapi "
                "pengulangannya terjadi di tempat lain.",
            )
        )
    return findings


def _first_positions(trace: Trace) -> dict[str, int]:
    positions: dict[str, int] = {}
    for index, activity in enumerate(trace):
        positions.setdefault(activity, index)
    return positions


def _reversed(early: str, late: str) -> _Finding:
    """`early` terjadi lebih dulu, padahal normalnya setelah `late`."""
    label, risk, explanation = _KNOWN_ORDERS.get(
        (_normalized(early), _normalized(late)),
        (
            f"{early} terjadi sebelum {late}",
            "unrated",
            f"Normalnya {late} terjadi lebih dulu daripada {early}.",
        ),
    )
    return _Finding(f"order:{early}>{late}", "order", label, risk, explanation)


def _normalized(activity: str) -> str:
    return " ".join(re.findall(r"[^\W_]+", activity.casefold()))


def _insight(
    total: int, high_cases: int, high_value: float | None, categories: list
) -> str:
    if not total:
        return "Semua case mengikuti alur yang sama, jadi tidak ada penyimpangan."
    if high_cases:
        money = "" if high_value is None else f" dengan total nilai {number(high_value)}"
        return (
            f"{number(high_cases)} case{money} berisiko tinggi dan layak diperiksa lebih "
            "dulu, karena menyangkut uang yang dibayarkan ke nasabah."
        )
    largest = max(categories, key=lambda c: c.cases)
    return (
        f"Penyimpangan tersering adalah {largest.label} ({number(largest.cases)} case, "
        f"{percent_text(largest.percentage)}). Tentukan bersama tim mana yang berisiko."
    )


# --------------------------------------------------------------------------
# Tabel case
# --------------------------------------------------------------------------

def deviating_cases(
    analysis: DeviationAnalysis,
    cases: CaseTable,
    category: str | None = None,
    search: str = "",
) -> pd.DataFrame:
    """Case menyimpang dengan nilai terbesar di atas. Durasi dalam detik."""
    ranks = [
        rank
        for rank, ids in analysis.categories_of.items()
        if category is None or category in ids
    ]
    data = cases.data[cases.data["variant"].isin(ranks)]
    labels = {
        rank: "; ".join(analysis.labels[i] for i in ids)
        for rank, ids in analysis.categories_of.items()
    }
    frame = pd.DataFrame(
        {
            "case_id": data.index.astype("str"),
            "penyimpangan": data["variant"].map(labels).astype("str"),
            "varian": data["variant"],
            "durasi": data["duration"],
        },
        index=data.index,
    )
    shown = [c for c in (cases.value_column, *cases.categorical) if c is not None]
    for column in shown:
        # Nama kolom dataset bisa sama dengan nama kolom di atas.
        name = column if column not in frame else f"{column} (atribut)"
        frame[name] = cases.attributes[column].loc[data.index]
    order = "durasi" if cases.value_column is None else frame.columns[4]
    frame = frame.sort_values(order, ascending=False, kind="stable", na_position="last")

    text = search.strip().casefold()
    if text:
        found = pd.Series(False, index=frame.index)
        for column in frame.columns.difference(["durasi"]):
            values = frame[column].astype("str").str.casefold()
            found |= values.str.contains(text, regex=False)
        frame = frame[found]
    return frame


def case_page(frame: pd.DataFrame, offset: int, limit: int, value_column: str | None):
    page = frame.iloc[offset:offset + limit]
    columns = ["Case", "Penyimpangan", "Varian", "Durasi", *frame.columns[4:]]
    has_value = value_column is not None
    rows = []
    for row in page.itertuples(index=False, name=None):
        case_id, label, variant, seconds, *rest = row
        if has_value:
            rest[0] = "" if pd.isna(rest[0]) else number(rest[0], 2)
        rows.append(
            [case_id, label, str(variant), duration_text(seconds), *map(str, rest)]
        )
    return CasePage(columns=columns, rows=rows, total=len(frame))


def cases_csv(frame: pd.DataFrame) -> bytes:
    """Angka dibiarkan mentah supaya bisa dihitung lagi di spreadsheet."""
    table = frame.rename(columns={"durasi": "durasi_jam"})
    table["durasi_jam"] = (table["durasi_jam"] / 3600).round(2)
    # BOM membuat Excel membaca huruf beraksen dengan benar.
    return table.to_csv(index=False, lineterminator="\r\n").encode("utf-8-sig")
