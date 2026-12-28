"""Format langkah perhitungan yang seragam untuk semua miner.

Frontend dan ekspor PDF cukup punya satu penampil untuk format ini.
"""

from collections.abc import Iterable
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.petri_net import PetriNet

# Penanda warna sel tabel.
CellStyle = Literal[
    # relasi: →, ←, ||, #
    "causal", "reverse", "parallel", "unrelated",
    # status seleksi arc
    "accepted", "rejected", "forced",
]

MAX_DISPLAY_ITEMS = 100  # batas baris/anggota yang ditampilkan per blok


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


class DependencyArc(_Strict):
    """Arc dependency graph a → b, digambar langsung antar transition aktivitas.

    Tidak ada di `petri_net`; hanya tampil pada langkah dependency graph.
    """

    id: str
    source: str  # id transition
    target: str
    dependency: float


class RemovedSilent(_Strict):
    """τ yang dihapus saat penyederhanaan. `place` adalah place hasil
    penggabungan di `petri_net`, tempat τ itu digambar memudar."""

    id: str
    label: str
    place: str


class Reveal(_Strict):
    """Bagian petri net yang sudah terlihat pada suatu langkah (mode wizard),
    supaya gambar tumbuh mengikuti perhitungan. Id harus ada di `petri_net`."""

    places: list[str] = []
    transitions: list[str] = []
    arcs: list[str] = []
    dependency_arcs: list[DependencyArc] = []
    removed_silents: list[RemovedSilent] = []
    # Ditulis di kanvas bila belum ada yang terlihat.
    message: str | None = None


NOT_FORMED = "Model belum terbentuk"


def full_reveal(net: PetriNet) -> Reveal:
    return Reveal(
        places=[p.id for p in net.places],
        transitions=[t.id for t in net.transitions],
        arcs=[a.id for a in net.arcs],
    )


class Step(_Strict):
    id: str
    title: str
    explanation: str
    formula: str | None = None
    blocks: list[Block] = []
    highlight: Highlight = Field(default_factory=Highlight)
    reveal: Reveal = Field(default_factory=Reveal)


# structural: model rusak di bagian itu (tidak terhubung ke alur proses).
# Hanya jenis ini yang ditandai otomatis di petri net.
WarningKind = Literal["structural", "noise", "split_join", "other"]


class MinerWarning(_Strict):
    message: str
    kind: WarningKind
    # Elemen petri net yang disebut di pesan; kosong bila tidak ada.
    related: Highlight = Field(default_factory=Highlight)


class MinerResult(_Strict):
    algorithm: str
    aliases: dict[str, str]  # alias -> nama asli aktivitas
    steps: list[Step]
    petri_net: PetriNet
    warnings: list[MinerWarning]
    stats: dict[str, bool | int | float]


# --------------------------------------------------------------------------
# Pembantu untuk menyusun blocks
# --------------------------------------------------------------------------

def integer(value: int) -> str:
    """Format ribuan gaya Indonesia: 30000 menjadi 30.000."""
    return f"{value:,}".replace(",", ".")


def percent(part: int, total: int) -> str:
    percentage = 100 * part / total
    if 0 < percentage < 0.01:
        return "<0,01%"  # "0,00%" akan terbaca seolah tidak pernah terjadi
    return f"{percentage:.2f}%".replace(".", ",")


def limited(items: Iterable[str]) -> list[str]:
    items = list(items)
    hidden = len(items) - MAX_DISPLAY_ITEMS
    if hidden <= 0:
        return items
    return [*items[:MAX_DISPLAY_ITEMS], f"... dan {hidden} lainnya"]


def table(
    caption: str,
    columns: list[str],
    rows: list[list],
    cell_styles: list[list[CellStyle | None]] | None = None,
) -> TableBlock:
    if len(rows) > MAX_DISPLAY_ITEMS:
        caption += f" (ditampilkan {MAX_DISPLAY_ITEMS} dari {len(rows)} baris)"
    return TableBlock(
        caption=caption,
        columns=columns,
        rows=rows[:MAX_DISPLAY_ITEMS],
        cell_styles=cell_styles and cell_styles[:MAX_DISPLAY_ITEMS],
    )


def sets(**items: Iterable[str]) -> SetsBlock:
    return SetsBlock(
        items=[SetItem(label=k, value=limited(v)) for k, v in items.items()]
    )


def decimal(value: float, digits: int = 3) -> str:
    """Format desimal gaya Indonesia: 0.615 menjadi 0,615."""
    text = f"{value:.{digits}f}"
    # Dependency tidak pernah tepat 1. Tanda ">" sengaja tidak dipakai karena di
    # process mining artinya relasi directly-follows.
    rounded_to_one = abs(value) < 1 and text.lstrip("-") == f"{1:.{digits}f}"
    return ("≈" if rounded_to_one else "") + text.replace(".", ",")
