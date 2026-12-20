"""Alias huruf untuk aktivitas, dipakai bersama oleh semua miner."""

from collections.abc import Iterable
from string import ascii_lowercase

from app.core.eventlog import Trace


def build_aliases(variants: Iterable[tuple[Trace, int]]) -> dict[str, str]:
    """Petakan nama aktivitas ke alias: a, b, ..., z, aa, ab, ...

    `variants` harus terurut dari yang paling sering, sehingga alias mengikuti
    urutan kemunculan pada varian utama dan mudah dibaca (a lalu b lalu c).
    """
    activities = dict.fromkeys(name for trace, _ in variants for name in trace)
    return {name: _alias(index) for index, name in enumerate(activities)}


def alias_key(alias: str) -> tuple[int, str]:
    """Kunci pengurutan alias, supaya 'z' berada sebelum 'aa'."""
    return len(alias), alias


def ordered(aliases: Iterable[str]) -> list[str]:
    return sorted(aliases, key=alias_key)


def _alias(index: int) -> str:
    letters = ""
    index += 1
    while index:
        index, remainder = divmod(index - 1, 26)
        letters = ascii_lowercase[remainder] + letters
    return letters
