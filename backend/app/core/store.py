"""Penyimpanan dataset di memori. Isinya hilang saat server dimatikan."""

from collections import OrderedDict
from collections.abc import Hashable
from dataclasses import dataclass, field
from functools import cached_property
from threading import Lock
from uuid import uuid4

from pydantic import BaseModel

from app.analysis.report import BusinessAnalysis, analyze
from app.core.eventlog import EventLog
from app.core.filtering import FilterCriteria, apply_filter, describe
from app.core.steps import MinerResult


@dataclass(frozen=True)
class ActiveFilter:
    source_dataset_id: str  # dataset sebelum filter ini dipasang
    criteria: FilterCriteria
    description: list[str]


@dataclass(frozen=True)
class StoredDataset:
    dataset_id: str
    filename: str
    log: EventLog
    warnings: list[str]
    filter: ActiveFilter | None = None
    # Hasil miner yang sudah dihitung; aman karena isi dataset tidak berubah.
    mining_cache: dict[str, MinerResult] = field(default_factory=dict)

    @cached_property
    def analysis(self) -> BusinessAnalysis:
        """Dihitung saat pertama diminta, lalu disimpan selama dataset ada."""
        return analyze(self.log)


class DatasetStore:
    def __init__(self) -> None:
        self._datasets: dict[str, StoredDataset] = {}
        self._filtered: dict[tuple[str, str], StoredDataset] = {}

    def add(self, filename: str, log: EventLog, warnings: list[str]) -> StoredDataset:
        dataset = StoredDataset(str(uuid4()), filename, log, warnings)
        self._datasets[dataset.dataset_id] = dataset
        return dataset

    def add_filtered(
        self, source: StoredDataset, criteria: FilterCriteria
    ) -> StoredDataset:
        """Filter yang sama menghasilkan dataset yang sama, beserta cache-nya."""
        key = (source.dataset_id, criteria.model_dump_json())
        if key not in self._filtered:
            log = apply_filter(source.log, source.analysis.cases, criteria)
            description = describe(criteria)
            if source.filter:
                description = [*source.filter.description, *description]
            active = ActiveFilter(source.dataset_id, criteria, description)
            dataset = StoredDataset(
                str(uuid4()), source.filename, log, source.warnings, active
            )
            self._datasets[dataset.dataset_id] = dataset
            self._filtered[key] = dataset
        return self._filtered[key]

    def get(self, dataset_id: str) -> StoredDataset | None:
        return self._datasets.get(dataset_id)

    def __len__(self) -> int:
        return len(self._datasets)


class ResultCache:
    """Cache LRU: bila penuh, hasil yang paling lama tidak dipakai dibuang."""

    def __init__(self, max_entries: int) -> None:
        self._max_entries = max_entries
        self._results: OrderedDict[Hashable, BaseModel] = OrderedDict()
        self._lock = Lock()  # request dilayani oleh beberapa thread

    def get(self, key: Hashable) -> BaseModel | None:
        with self._lock:
            if key not in self._results:
                return None
            self._results.move_to_end(key)
            return self._results[key]

    def put(self, key: Hashable, result: BaseModel) -> None:
        with self._lock:
            self._results[key] = result
            self._results.move_to_end(key)
            if len(self._results) > self._max_entries:
                self._results.popitem(last=False)


store = DatasetStore()
# Dibatasi karena slider di frontend menghasilkan banyak kombinasi parameter.
heuristic_cache = ResultCache(max_entries=20)
quality_cache = ResultCache(max_entries=100)
# Satu hasil per varian; pengguna biasanya hanya membuka beberapa varian.
replay_cache = ResultCache(max_entries=200)
