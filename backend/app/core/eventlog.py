"""Membentuk trace, varian, dan ringkasan dari data yang sudah tervalidasi."""

from collections import Counter
from dataclasses import asdict, dataclass

import pandas as pd

from app.core.validation import ColumnMapping

Trace = tuple[str, ...]


@dataclass(frozen=True)
class EventLog:
    df: pd.DataFrame  # terurut per case lalu timestamp, nama kolom asli
    mapping: ColumnMapping
    traces: dict[str, Trace]  # case id -> urutan aktivitas
    variants: list[tuple[Trace, int]]  # dari yang paling sering

    @property
    def activities(self) -> list[str]:
        return sorted({activity for trace, _ in self.variants for activity in trace})

    @property
    def attribute_columns(self) -> list[str]:
        required = asdict(self.mapping).values()
        return [col for col in self.df.columns if col not in required]

    def summary(self) -> dict:
        timestamps = self.df[self.mapping.timestamp_col]
        return {
            "num_events": len(self.df),
            "num_cases": len(self.traces),
            "num_activities": len(self.activities),
            "num_variants": len(self.variants),
            "start_date": timestamps.min().isoformat(),
            "end_date": timestamps.max().isoformat(),
            "attribute_columns": self.attribute_columns,
        }


def build_event_log(df: pd.DataFrame, mapping: ColumnMapping) -> EventLog:
    df = sort_events(df, mapping)

    events_by_case: dict[str, list[str]] = {}
    for case_id, activity in zip(df[mapping.case_col], df[mapping.activity_col]):
        events_by_case.setdefault(case_id, []).append(activity)
    traces = {case_id: tuple(events) for case_id, events in events_by_case.items()}

    return EventLog(df, mapping, traces, Counter(traces.values()).most_common())


def select_cases(log: EventLog, case_ids: set[str]) -> EventLog:
    """EventLog yang hanya berisi case terpilih."""
    df = log.df[log.df[log.mapping.case_col].isin(case_ids)].reset_index(drop=True)
    traces = {case: trace for case, trace in log.traces.items() if case in case_ids}
    return EventLog(df, log.mapping, traces, Counter(traces.values()).most_common())


def sort_events(df: pd.DataFrame, mapping: ColumnMapping) -> pd.DataFrame:
    """Urutkan per case (sesuai kemunculan di file) lalu per timestamp.

    Dilakukan sebagai dua stable sort berurutan karena pandas mengabaikan
    `kind` saat mengurutkan beberapa kolom sekaligus. Dengan begitu event
    bertimestamp sama dijamin tetap dalam urutan asli di file.
    """
    case_order = pd.Series(pd.factorize(df[mapping.case_col])[0], index=df.index)
    by_time = df[mapping.timestamp_col].sort_values(kind="stable").index
    by_case_and_time = case_order.loc[by_time].sort_values(kind="stable").index
    return df.loc[by_case_and_time].reset_index(drop=True)
