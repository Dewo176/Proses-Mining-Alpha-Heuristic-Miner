"""Dataset contoh di disk, supaya demo tidak perlu membuka file explorer.

Pengguna hanya mengirim nama dari daftar di bawah, tidak pernah path.
"""

from dataclasses import dataclass
from pathlib import Path
from threading import Lock

from app.core.eventlog import build_event_log
from app.core.store import StoredDataset, store
from app.core.validation import load_and_validate

ROOT = Path(__file__).resolve().parents[3]
INSURANCE = "asuransi"


@dataclass(frozen=True)
class Sample:
    title: str
    description: str
    path: Path
    cases: int  # untuk kartu di halaman awal; dicocokkan dengan isinya oleh test


SAMPLES: dict[str, Sample] = {
    INSURANCE: Sample(
        "Klaim asuransi",
        "Dataset tugas: 30.000 klaim dengan sedikit noise",
        ROOT / "backend" / "data" / "Insurance_claims_event_log.csv",
        30_000,
    ),
    "alpha_bersih": Sample(
        "Pemesanan (log L1)",
        "Log bersih, Alpha Miner menghasilkan model yang benar",
        ROOT / "demo_data" / "alpha_bersih.csv",
        6,
    ),
    "heuristic_cabang": Sample(
        "Bengkel (XOR, AND, loop)",
        "Percabangan, pekerjaan paralel, dan self-loop dengan sedikit noise",
        ROOT / "demo_data" / "heuristic_cabang.csv",
        200,
    ),
    "tidak_valid": Sample(
        "Tanpa kolom timestamp",
        "Harus ditolak dengan peringatan",
        ROOT / "demo_data" / "tidak_valid.csv",
        8,
    ),
    "kolom_berbeda": Sample(
        "Nama kolom tidak standar",
        "Kolomnya dipilih sendiri lewat form mapping",
        ROOT / "demo_data" / "kolom_berbeda.csv",
        30,
    ),
}

_loaded: dict[tuple, StoredDataset] = {}
_lock = Lock()


def load_sample(name: str, **mapping: str | None) -> StoredDataset:
    """Dataset yang sama dipakai ulang, beserta semua hasil yang sudah dihitung.

    Melempar KeyError bila namanya tidak ada di daftar, FileNotFoundError bila
    filenya tidak ada, dan DatasetValidationError bila isinya ditolak.
    """
    path = SAMPLES[name].path
    key = (name, *mapping.values())
    # Lock mencegah pemanasan dan pengguna memuat file besar yang sama dua kali.
    with _lock:
        if key not in _loaded:
            data = load_and_validate(path.read_bytes(), path.name, **mapping)
            log = build_event_log(data.df, data.mapping)
            _loaded[key] = store.add(path.name, log, data.warnings)
        return _loaded[key]
