"""Format langkah perhitungan yang seragam untuk semua miner.

Frontend dan ekspor PDF cukup punya satu penampil untuk format ini.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.petri_net import PetriNet

# Penanda warna sel tabel: → causal, ← reverse, || parallel, # unrelated.
CellStyle = Literal["causal", "reverse", "parallel", "unrelated"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class TableBlock(_Strict):
    type: Literal["table"] = "table"
    caption: str
    columns: list[str]
    rows: list[list[str | int | float]]
    # Bila diisi, ukurannya sama dengan `rows`; None berarti tanpa warna.
    cell_styles: list[list[CellStyle | None]] | None = None

    @model_validator(mode="after")
    def _check_shape(self):
        width = len(self.columns)
        if any(len(row) != width for row in self.rows):
            raise ValueError("jumlah sel di setiap baris harus sama dengan columns")
        if self.cell_styles is not None and (
            len(self.cell_styles) != len(self.rows)
            or any(len(row) != width for row in self.cell_styles)
        ):
            raise ValueError("ukuran cell_styles harus sama dengan rows")
        return self


class SetItem(_Strict):
    label: str
    value: list[str]


class SetsBlock(_Strict):
    type: Literal["sets"] = "sets"
    items: list[SetItem]


class TextBlock(_Strict):
    type: Literal["text"] = "text"
    content: str


Block = Annotated[TableBlock | SetsBlock | TextBlock, Field(discriminator="type")]


class Highlight(_Strict):
    """Id bagian petri net yang relevan dengan suatu langkah."""

    places: list[str] = []
    transitions: list[str] = []
    arcs: list[str] = []


class Step(_Strict):
    id: str
    title: str
    explanation: str
    formula: str | None = None
    blocks: list[Block] = []
    highlight: Highlight = Field(default_factory=Highlight)


class MinerResult(_Strict):
    algorithm: str
    aliases: dict[str, str]  # alias -> nama asli aktivitas
    steps: list[Step]
    petri_net: PetriNet
    warnings: list[str]
    stats: dict[str, bool | int | float]
