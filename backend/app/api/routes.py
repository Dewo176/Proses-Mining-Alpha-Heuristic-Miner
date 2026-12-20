"""Endpoint HTTP."""

from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.core.eventlog import build_event_log
from app.core.steps import MinerResult
from app.core.store import StoredDataset, heuristic_cache, store
from app.core.validation import DatasetValidationError, load_and_validate
from app.miners.alpha import mine_alpha
from app.miners.heuristic import (
    HeuristicParameters,
    HeuristicResult,
    mine_heuristic,
)

router = APIRouter(prefix="/api")


class MappingResponse(BaseModel):
    case_col: str
    activity_col: str
    timestamp_col: str


class SummaryResponse(BaseModel):
    num_events: int
    num_cases: int
    num_activities: int
    num_variants: int
    start_date: str
    end_date: str
    attribute_columns: list[str]


class DatasetResponse(BaseModel):
    dataset_id: str
    filename: str
    mapping: MappingResponse
    summary: SummaryResponse
    warnings: list[str]


class UploadErrorResponse(BaseModel):
    errors: list[str]
    available_columns: list[str]
    # Kolom yang sempat dikenali, untuk mengisi awal form mapping manual.
    detected_mapping: dict[str, str | None]


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# Sengaja `def`, bukan `async def`: pemrosesan pandas berat dan FastAPI
# menjalankannya di thread terpisah sehingga server tidak macet.
@router.post(
    "/datasets/upload",
    response_model=DatasetResponse,
    responses={422: {"model": UploadErrorResponse}},
)
def upload_dataset(
    file: UploadFile = File(...),
    case_col: str | None = Form(None),
    activity_col: str | None = Form(None),
    timestamp_col: str | None = Form(None),
):
    filename = file.filename or ""
    try:
        data = load_and_validate(
            file.file.read(), filename, case_col, activity_col, timestamp_col
        )
    except DatasetValidationError as exc:
        body = UploadErrorResponse(
            errors=exc.errors,
            available_columns=exc.available_columns,
            detected_mapping=exc.detected_mapping,
        )
        return JSONResponse(status_code=422, content=body.model_dump())

    log = build_event_log(data.df, data.mapping)
    return _to_response(store.add(filename, log, data.warnings))


@router.get("/datasets/{dataset_id}/summary", response_model=DatasetResponse)
def get_summary(dataset_id: str):
    return _to_response(_get_dataset(dataset_id))


@router.get("/datasets/{dataset_id}/mine/alpha", response_model=MinerResult)
def get_alpha(dataset_id: str):
    dataset = _get_dataset(dataset_id)
    if "alpha" not in dataset.mining_cache:
        dataset.mining_cache["alpha"] = mine_alpha(dataset.log.variants)
    return dataset.mining_cache["alpha"]


@router.get("/datasets/{dataset_id}/mine/heuristic", response_model=HeuristicResult)
def get_heuristic(
    dataset_id: str, parameters: Annotated[HeuristicParameters, Query()]
):
    dataset = _get_dataset(dataset_id)
    key = (dataset_id, parameters)
    result = heuristic_cache.get(key)
    if result is None:
        result = mine_heuristic(dataset.log.variants, parameters)
        heuristic_cache.put(key, result)
    return result


def _get_dataset(dataset_id: str) -> StoredDataset:
    dataset = store.get(dataset_id)
    if dataset is None:
        raise HTTPException(
            status_code=404,
            detail="Dataset tidak ditemukan. Silakan upload ulang file event log.",
        )
    return dataset


def _to_response(dataset: StoredDataset) -> dict:
    return {
        "dataset_id": dataset.dataset_id,
        "filename": dataset.filename,
        "mapping": asdict(dataset.log.mapping),
        "summary": dataset.log.summary(),
        "warnings": dataset.warnings,
    }
