"""Penyimpanan dataset di memori. Isinya hilang saat server dimatikan."""

from dataclasses import dataclass, field
from uuid import uuid4

from app.core.eventlog import EventLog
from app.core.steps import MinerResult


@dataclass(frozen=True)
class StoredDataset:
    dataset_id: str
    filename: str
    log: EventLog
    warnings: list[str]
    # Hasil miner yang sudah dihitung; aman karena isi dataset tidak berubah.
    mining_cache: dict[str, MinerResult] = field(default_factory=dict)


class DatasetStore:
    def __init__(self) -> None:
        self._datasets: dict[str, StoredDataset] = {}

    def add(self, filename: str, log: EventLog, warnings: list[str]) -> StoredDataset:
        dataset = StoredDataset(str(uuid4()), filename, log, warnings)
        self._datasets[dataset.dataset_id] = dataset
        return dataset

    def get(self, dataset_id: str) -> StoredDataset | None:
        return self._datasets.get(dataset_id)

    def __len__(self) -> int:
        return len(self._datasets)


store = DatasetStore()
