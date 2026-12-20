"""Filter dataset per case. Hasilnya EventLog biasa, jadi semua fitur tetap bekerja."""

from datetime import date

import pandas as pd
from pydantic import BaseModel, ConfigDict

from app.analysis.cases import CaseTable
from app.analysis.formatting import date_text
from app.core.eventlog import EventLog, select_cases

MAX_VALUES_IN_TEXT = 3


class FilterCriteria(BaseModel):
    """Case harus memenuhi semua syarat. Di dalam satu kolom cukup salah satu nilai."""

    model_config = ConfigDict(extra="forbid")

    # Dibandingkan dengan event pertama case, kedua ujungnya ikut.
    start_date: date | None = None
    end_date: date | None = None
    values: dict[str, list[str]] = {}


class FilterValue(BaseModel):
    value: str
    cases: int


class FilterColumn(BaseModel):
    column: str
    values: list[FilterValue]


class FilterOptions(BaseModel):
    start_date: date
    end_date: date
    columns: list[FilterColumn]


class FilterError(Exception):
    """Filter tidak bisa diterapkan; pesannya untuk pengguna."""


def filter_options(cases: CaseTable) -> FilterOptions:
    starts = cases.data["start"]
    return FilterOptions(
        start_date=starts.min().date(),
        end_date=starts.max().date(),
        columns=[
            FilterColumn(
                column=column,
                values=[
                    FilterValue(value=value, cases=int(count))
                    for value, count in sorted(
                        cases.attributes[column].value_counts().items()
                    )
                ],
            )
            for column in cases.categorical
        ],
    )


def apply_filter(log: EventLog, cases: CaseTable, criteria: FilterCriteria) -> EventLog:
    start, end = criteria.start_date, criteria.end_date
    if start is None and end is None and not criteria.values:
        raise FilterError("Pilih rentang tanggal atau minimal satu nilai kolom.")
    if start and end and start > end:
        raise FilterError("Tanggal awal tidak boleh setelah tanggal akhir.")

    selected = pd.Series(True, index=cases.data.index)
    started = cases.data["start"].dt.normalize()
    if start:
        selected &= started >= pd.Timestamp(start)
    if end:
        selected &= started <= pd.Timestamp(end)
    for column, values in criteria.values.items():
        if column not in cases.categorical:
            raise FilterError(
                f"Kolom '{column}' tidak bisa dipakai untuk filter. Pilihannya: "
                f"{', '.join(cases.categorical) or 'tidak ada'}."
            )
        if not values:
            raise FilterError(f"Pilih minimal satu nilai untuk kolom '{column}'.")
        selected &= cases.attributes[column].isin(values)

    if not selected.any():
        raise FilterError(
            f"Tidak ada case yang cocok dengan filter ({'; '.join(describe(criteria))}). "
            "Longgarkan rentang tanggal atau tambah pilihan nilainya."
        )
    return select_cases(log, set(cases.data.index[selected]))


def describe(criteria: FilterCriteria) -> list[str]:
    """Satu teks per syarat, misalnya "user_type: RPA"."""
    parts = []
    start, end = criteria.start_date, criteria.end_date
    if start and end:
        parts.append(f"case dimulai {date_text(start)} – {date_text(end)}")
    elif start:
        parts.append(f"case dimulai sejak {date_text(start)}")
    elif end:
        parts.append(f"case dimulai sampai {date_text(end)}")
    for column, values in criteria.values.items():
        shown = ", ".join(values[:MAX_VALUES_IN_TEXT])
        hidden = len(values) - MAX_VALUES_IN_TEXT
        parts.append(f"{column}: {shown}" + (f", +{hidden} lagi" if hidden > 0 else ""))
    return parts
