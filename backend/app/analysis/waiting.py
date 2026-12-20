"""Waktu tunggu antar aktivitas yang berurutan, dan bottleneck-nya."""

from math import ceil

import pandas as pd
from pydantic import BaseModel

from app.analysis.formatting import Duration, duration, number, share
from app.core.eventlog import EventLog

# Transisi yang lebih jarang dari ini tidak dijadikan bottleneck: lambat di
# segelintir case bukan masalah seluruh proses.
FREQUENT_SHARE = 0.05
MAX_BOTTLENECKS = 3
# Transisi berikutnya hanya ikut disebut bila lamanya sebanding dengan yang terlama.
COMPARABLE = 0.5
MAX_TRANSITIONS = 200


class Activity(BaseModel):
    name: str
    events: int


class Transition(BaseModel):
    source: str
    target: str
    count: int
    median: Duration
    p90: Duration
    mean: Duration
    share_of_time: float  # persen dari seluruh waktu tunggu di log
    frequent: bool
    heat: float  # 0 (tercepat) sampai 1 (terlambat), untuk warna arc


class Bottleneck(BaseModel):
    source: str
    target: str
    explanation: str


class Waiting(BaseModel):
    activities: list[Activity]
    transitions: list[Transition]  # dari median terlama
    total: int  # bisa lebih banyak dari `transitions`
    bottlenecks: list[Bottleneck]
    insight: str
    note: str


def build_waiting(log: EventLog) -> Waiting:
    df, mapping = log.df, log.mapping
    case, name = df[mapping.case_col], df[mapping.activity_col]
    time = df[mapping.timestamp_col]
    same_case = case == case.shift()
    pairs = pd.DataFrame(
        {
            "source": name.shift()[same_case],
            "target": name[same_case],
            "wait": (time - time.shift())[same_case].dt.total_seconds(),
        }
    )
    num_cases = len(log.traces)
    grouped = pairs.groupby(["source", "target"], sort=False)["wait"]
    stats = pd.DataFrame(
        {
            "count": grouped.size(),
            "median": grouped.median(),
            "p90": grouped.quantile(0.9),
            "mean": grouped.mean(),
            "sum": grouped.sum(),
        }
    ).sort_values(["median", "count"], ascending=False, kind="stable")

    stats["frequent"] = stats["count"] >= FREQUENT_SHARE * num_cases
    if not stats["frequent"].any():
        stats["frequent"] = True
    stats["heat"] = _heat(stats["median"], stats.loc[stats["frequent"], "median"])

    total_time = float(stats["sum"].sum())
    transitions = [
        Transition(
            source=row.Index[0],
            target=row.Index[1],
            count=int(row.count_),
            median=duration(row.median),
            p90=duration(row.p90),
            mean=duration(row.mean),
            share_of_time=share(row.sum, total_time),
            frequent=bool(row.frequent),
            heat=round(float(row.heat), 3),
        )
        for row in stats.rename(columns={"count": "count_"}).itertuples()
    ]
    bottlenecks = _bottlenecks(transitions)
    events = name.value_counts(sort=False)
    return Waiting(
        activities=[Activity(name=k, events=int(v)) for k, v in events.items()],
        transitions=transitions[:MAX_TRANSITIONS],
        total=len(transitions),
        bottlenecks=bottlenecks,
        insight=_insight(transitions, bottlenecks),
        note=(
            "Waktu tunggu adalah selisih timestamp dua event berurutan dalam satu case, "
            "jadi lama pengerjaan ikut terhitung. Bottleneck hanya dipilih dari "
            f"transisi yang terjadi minimal {number(100 * FREQUENT_SHARE)}% "
            f"dari jumlah case ({number(ceil(FREQUENT_SHARE * num_cases))} kali)."
        ),
    )


def _heat(medians: pd.Series, reference: pd.Series) -> pd.Series:
    low, high = reference.min(), reference.max()
    # Selisih kecil tidak boleh tampak seperti hijau melawan merah.
    if not high > 1.2 * low:
        return pd.Series(0.5, index=medians.index)
    return ((medians - low) / (high - low)).clip(0, 1)


def _bottlenecks(transitions: list[Transition]) -> list[Bottleneck]:
    candidates = [t for t in transitions if t.frequent and t.median.seconds > 0]
    if not candidates:
        return []
    slowest = candidates[0]
    chosen = [
        t
        for t in candidates[:MAX_BOTTLENECKS]
        if t.median.seconds >= COMPARABLE * slowest.median.seconds
    ]
    ranks = ("terlama", "terlama kedua", "terlama ketiga")
    return [
        Bottleneck(
            source=t.source,
            target=t.target,
            explanation=(
                f"Dari {t.source} ke {t.target} butuh median {t.median.text}, {rank} di "
                f"seluruh proses. Bagian ini memakan {number(t.share_of_time)}% dari "
                "seluruh waktu tunggu."
            ),
        )
        for t, rank in zip(chosen, ranks)
    ]


def _insight(transitions: list[Transition], bottlenecks: list[Bottleneck]) -> str:
    if not transitions:
        return "Tidak ada case dengan dua event atau lebih, jadi tidak ada waktu tunggu."
    if not bottlenecks:
        return "Semua transisi terjadi seketika menurut data, jadi tidak ada bottleneck."
    slowest = bottlenecks[0]
    others = [
        t for t in transitions
        if t.frequent and (t.source, t.target) != (slowest.source, slowest.target)
    ]
    text = (
        f"Mulailah perbaikan dari {slowest.source} ke {slowest.target}, karena di sanalah "
        "case paling lama menunggu."
    )
    if others and others[0].median.seconds:
        (top,) = [
            t for t in transitions
            if (t.source, t.target) == (slowest.source, slowest.target)
        ]
        ratio = top.median.seconds / others[0].median.seconds
        if ratio >= 1.5:
            text += (
                f" Waktunya {number(ratio, 1)} kali transisi terlama berikutnya "
                f"({others[0].median.text})."
            )
    return text
