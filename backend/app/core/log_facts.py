"""Fakta dari event log (dalam alias) yang dipakai bersama oleh semua miner."""

from collections import Counter
from dataclasses import dataclass

from app.core.aliases import alias_key, build_aliases
from app.core.eventlog import Trace


@dataclass(frozen=True)
class LogFacts:
    """Semua yang perlu diketahui miner dari event log."""

    traces: list[tuple[Trace, int]]
    activities: list[str]  # T_L
    frequency: Counter[str]  # jumlah event per aktivitas
    starts: Counter[str]  # T_I beserta jumlah case
    ends: Counter[str]  # T_O beserta jumlah case
    follows: Counter[tuple[str, str]]  # a > b beserta frekuensinya
    short_loops: Counter[tuple[str, str]]  # (a, b) -> jumlah pola a,b,a

    @property
    def num_cases(self) -> int:
        return sum(count for _, count in self.traces)


def encode_log(variants: list[tuple[Trace, int]]) -> tuple[LogFacts, dict[str, str]]:
    """Terjemahkan varian ke alias. Mengembalikan fakta dan peta alias -> nama."""
    alias_of = build_aliases(variants)
    facts = collect_facts(
        [(tuple(alias_of[name] for name in trace), count) for trace, count in variants]
    )
    return facts, {alias: name for name, alias in alias_of.items()}


def collect_facts(traces: list[tuple[Trace, int]]) -> LogFacts:
    frequency, starts, ends = Counter(), Counter(), Counter()
    follows, short_loops = Counter(), Counter()
    for trace, count in traces:
        starts[trace[0]] += count
        ends[trace[-1]] += count
        for activity in trace:
            frequency[activity] += count
        for a, b in zip(trace, trace[1:]):
            follows[a, b] += count
        for a, b, c in zip(trace, trace[1:], trace[2:]):
            if a == c and a != b:
                short_loops[a, b] += count
    activities = sorted(frequency, key=alias_key)
    return LogFacts(traces, activities, frequency, starts, ends, follows, short_loops)
