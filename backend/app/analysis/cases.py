"""Tabel per case dan pengenalan jenis kolom atribut."""

import re
from dataclasses import dataclass
from typing import Literal

import pandas as pd
from pandas.api.types import is_numeric_dtype
from pydantic import BaseModel

from app.analysis.formatting import number
from app.core.eventlog import EventLog

# Lebih dari ini grafik per nilai tidak lagi terbaca.
MAX_CATEGORIES = 20
# Bila nilai unik melebihi bagian ini dari jumlah case, kolomnya hampir unik.
UNIQUE_RATIO = 0.5
EMPTY = "(kosong)"

# Nilai yang menandakan pekerjaan dikerjakan mesin, misalnya user_type = RPA.
# "auto" sengaja tidak ada: di asuransi artinya polis mobil.
_AUTOMATION_WORDS = {
    "rpa", "bot", "robot", "system", "sistem", "automated", "automatic", "automation",
    "otomatis", "otomasi",
}
_CLAIM_WORDS = {"claim", "klaim"}
_CLAIM_MONEY_WORDS = {
    "amount", "value", "cost", "total", "nilai", "jumlah", "biaya", "nominal",
}
_MONEY_WORDS = {"amount", "cost", "price", "biaya", "harga", "nominal"}

ColumnKind = Literal["categorical", "numeric", "high_cardinality", "constant", "varying"]


class ColumnProfile(BaseModel):
    name: str
    kind: ColumnKind
    num_values: int
    note: str | None = None  # alasan kolom tidak dibandingkan per nilai


@dataclass(frozen=True)
class CaseTable:
    """Satu baris per case, indeksnya case id.

    `data` berisi kolom `start`, `end`, `duration` (detik), dan `variant` (nomor
    varian, 1 = utama). Atribut dipisah supaya nama kolom dataset tidak bentrok.
    """

    data: pd.DataFrame
    attributes: pd.DataFrame  # kategorikal sudah berupa teks
    columns: list[ColumnProfile]
    value_column: str | None  # kolom nilai uang, misalnya claim_amount
    automation_column: str | None

    @property
    def categorical(self) -> list[str]:
        return [c.name for c in self.columns if c.kind == "categorical"]

    @property
    def values(self) -> pd.Series | None:
        return None if self.value_column is None else self.attributes[self.value_column]


def build_case_table(log: EventLog) -> CaseTable:
    mapping = log.mapping
    grouped = log.df.groupby(mapping.case_col, sort=False)
    times = grouped[mapping.timestamp_col]
    data = pd.DataFrame({"start": times.first(), "end": times.last()})
    data["duration"] = (data["end"] - data["start"]).dt.total_seconds()
    rank = {trace: i for i, (trace, _) in enumerate(log.variants, start=1)}
    data["variant"] = [rank[log.traces[case_id]] for case_id in data.index]

    names = log.attribute_columns
    first = grouped[names].first() if names else pd.DataFrame(index=data.index)
    case_ids = log.df[mapping.case_col]
    columns, attributes = [], {}
    for name in names:
        column = log.df[name]
        expected = case_ids.map(first[name])
        varies = bool((column.notna() & (column != expected)).any())
        profile = _profile(name, first[name], varies)
        columns.append(profile)
        if profile.kind == "categorical":
            attributes[name] = first[name].map(_category).astype("str")
        elif profile.kind == "numeric":
            attributes[name] = first[name]
    table = pd.DataFrame(attributes, index=data.index)
    return CaseTable(
        data, table, columns, _value_column(columns), _automation_column(columns, table)
    )


def _profile(name: str, values: pd.Series, varies: bool) -> ColumnProfile:
    present = values.dropna()
    count = int(present.nunique())

    def profile(kind: ColumnKind, note: str | None = None) -> ColumnProfile:
        return ColumnProfile(name=name, kind=kind, num_values=count, note=note)

    if varies:
        return profile(
            "varying",
            f"Nilai {name} berubah di dalam satu case, jadi satu case tidak bisa "
            "dimasukkan ke satu kelompok saja.",
        )
    # Nilai kosong ikut menjadi satu kelompok tersendiri.
    groups = count + (len(present) < len(values))
    if groups <= 1:
        return profile("constant", f"{name} hanya punya satu nilai di semua case.")

    almost_unique = count > UNIQUE_RATIO * len(present)
    # Nilai uang tetap angka walau ragamnya kebetulan sedikit.
    is_money = is_numeric_dtype(values) and _is_money(name)
    if count <= MAX_CATEGORIES and not almost_unique and not is_money:
        return profile("categorical")
    if is_numeric_dtype(values):
        return profile(
            "numeric",
            f"{name} adalah angka dengan {number(count)} nilai berbeda, jadi tidak "
            "dibandingkan per nilai.",
        )
    if almost_unique:
        note = (
            f"{name} punya {number(count)} nilai berbeda untuk {number(len(present))} "
            f"case. Setiap nilai hanya muncul di sekitar {_cases_per_value(present)} "
            "case, jadi membandingkan antar nilai tidak bermakna."
        )
    else:
        note = (
            f"{name} punya {number(count)} nilai berbeda (rata-rata "
            f"{_cases_per_value(present)} case per nilai), terlalu banyak untuk "
            "dibandingkan satu per satu."
        )
    return profile("high_cardinality", note)


def _cases_per_value(present: pd.Series) -> str:
    average = len(present) / present.nunique()
    return number(average, 0 if average >= 10 or round(average, 1) == 1 else 1)


def _category(value) -> str:
    if pd.isna(value):
        return EMPTY
    # Kolom angka yang punya sel kosong dibaca pandas sebagai desimal: 2016.0.
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def words(text: str) -> set[str]:
    """Pecah nama seperti "claim_amount" atau "ClaimAmount" menjadi kata."""
    spaced = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", text)
    return set(re.findall(r"[^\W_]+", spaced.lower()))


def _value_column(columns: list[ColumnProfile]) -> str | None:
    names = [c.name for c in columns if c.kind == "numeric"]
    claims = [name for name in names if _is_claim_value(name)]
    return next(iter(claims or filter(_is_money, names)), None)


def _is_claim_value(name: str) -> bool:
    return bool(words(name) & _CLAIM_WORDS and words(name) & _CLAIM_MONEY_WORDS)


def _is_money(name: str) -> bool:
    return _is_claim_value(name) or bool(words(name) & _MONEY_WORDS)


def _automation_column(columns: list[ColumnProfile], table: pd.DataFrame) -> str | None:
    """Kolom kategorikal yang membedakan pekerjaan mesin dan manusia."""
    for column in columns:
        if column.kind != "categorical":
            continue
        automated = [is_automated(value) for value in table[column.name].unique()]
        if any(automated) and not all(automated):
            return column.name
    return None


def is_automated(value: str) -> bool:
    return bool(words(value) & _AUTOMATION_WORDS)
