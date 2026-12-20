"""Struktur petri net yang dikembalikan oleh semua miner."""

from typing import Literal

from pydantic import BaseModel, ConfigDict


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Place(_Strict):
    id: str
    label: str
    type: Literal["source", "sink", "normal"]


class Transition(_Strict):
    id: str
    alias: str
    label: str  # nama asli aktivitas
    frequency: int  # jumlah event di log, atau frekuensi arc untuk silent
    silent: bool = False  # transition τ: langkah bantu tanpa aktivitas nyata


class Arc(_Strict):
    id: str
    source: str
    target: str
    # Hanya diisi Heuristic Miner; Alpha Miner tidak memakai frekuensi.
    frequency: int | None = None
    # Diisi pada tepat satu arc untuk setiap arc a → b di dependency graph.
    dependency: float | None = None


class PetriNet(_Strict):
    places: list[Place] = []
    transitions: list[Transition] = []
    arcs: list[Arc] = []


def transition_id(alias: str) -> str:
    return f"t_{alias}"


def make_arc(source: str, target: str) -> Arc:
    return Arc(id=f"{source}->{target}", source=source, target=target)
