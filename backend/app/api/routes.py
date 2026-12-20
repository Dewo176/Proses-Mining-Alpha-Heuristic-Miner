"""Endpoint HTTP."""

from dataclasses import asdict
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict, ValidationError

from app.core.eventlog import build_event_log
from app.core.steps import MinerResult
from app.core.store import StoredDataset, heuristic_cache, store
from app.core.validation import DatasetValidationError, load_and_validate
from app.export.image import ImageError, decode_png
from app.export.pdf import build_pdf, pdf_filename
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


class AlphaParameters(BaseModel):
    """Alpha Miner tidak punya parameter, jadi kiriman apa pun ditolak."""

    model_config = ConfigDict(extra="forbid")


class ExportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    method: Literal["alpha", "heuristic"]
    parameters: dict[str, Any] = {}
    # PNG base64. Boleh kosong hanya bila petri net-nya tidak dibentuk.
    petri_net_image: str | None = None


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
    return _mine_alpha(_get_dataset(dataset_id))


@router.get("/datasets/{dataset_id}/mine/heuristic", response_model=HeuristicResult)
def get_heuristic(
    dataset_id: str, parameters: Annotated[HeuristicParameters, Query()]
):
    return _mine_heuristic(_get_dataset(dataset_id), parameters)


@router.post(
    "/datasets/{dataset_id}/export/pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
def export_pdf(dataset_id: str, request: ExportRequest):
    """Isi laporan diambil dari miner di sini; dari frontend hanya gambarnya."""
    dataset = _get_dataset(dataset_id)
    try:
        if request.method == "alpha":
            AlphaParameters.model_validate(request.parameters)
            result = _mine_alpha(dataset)
        else:
            parameters = HeuristicParameters.model_validate(request.parameters)
            result = _mine_heuristic(dataset, parameters)
    except ValidationError as exc:
        raise RequestValidationError(exc.errors()) from exc

    image = None
    if result.petri_net.places:
        try:
            image = decode_png(request.petri_net_image or "")
        except ImageError as exc:
            return JSONResponse(status_code=422, content={"errors": [str(exc)]})

    now = datetime.now()
    filename = pdf_filename(dataset.filename, request.method, now)
    return Response(
        build_pdf(dataset, result, image, now),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _mine_alpha(dataset: StoredDataset) -> MinerResult:
    if "alpha" not in dataset.mining_cache:
        dataset.mining_cache["alpha"] = mine_alpha(dataset.log.variants)
    return dataset.mining_cache["alpha"]


def _mine_heuristic(
    dataset: StoredDataset, parameters: HeuristicParameters
) -> HeuristicResult:
    key = (dataset.dataset_id, parameters)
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
