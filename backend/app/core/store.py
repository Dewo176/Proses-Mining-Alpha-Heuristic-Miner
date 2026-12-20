"""Penyimpanan dataset di memori. Isinya hilang saat server dimatikan."""

from collections import OrderedDict
from collections.abc import Hashable
from dataclasses import dataclass, field
from threading import Lock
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


class ResultCache:
    """Cache LRU: bila penuh, hasil yang paling lama tidak dipakai dibuang."""

    def __init__(self, max_entries: int) -> None:
        self._max_entries = max_entries
        self._results: OrderedDict[Hashable, MinerResult] = OrderedDict()
        self._lock = Lock()  # request dilayani oleh beberapa thread

    def get(self, key: Hashable) -> MinerResult | None:
        with self._lock:
            if key not in self._results:
                return None
            self._results.move_to_end(key)
            return self._results[key]

    def put(self, key: Hashable, result: MinerResult) -> None:
        with self._lock:
            self._results[key] = result
            self._results.move_to_end(key)
            if len(self._results) > self._max_entries:
                self._results.popitem(last=False)


store = DatasetStore()
# Dibatasi karena slider di frontend menghasilkan banyak kombinasi parameter.
heuristic_cache = ResultCache(max_entries=20)
