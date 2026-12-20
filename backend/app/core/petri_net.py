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
    frequency: int  # jumlah event di log


class Arc(_Strict):
    id: str
    source: str
    target: str


class PetriNet(_Strict):
    places: list[Place] = []
    transitions: list[Transition] = []
    arcs: list[Arc] = []
