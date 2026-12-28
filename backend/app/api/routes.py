"""Endpoint HTTP."""

from dataclasses import asdict
from datetime import datetime
from typing import Annotated, Any, Literal

import pandas as pd
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.analysis.deviations import CasePage, case_page, cases_csv, deviating_cases
from app.analysis.evaluation import (
    Evaluation,
    ModelQuality,
    conclude,
    evaluate_model,
)
from app.analysis.replay import ReplayError, ReplayResult, replay
from app.analysis.report import BusinessReport
from app.core.eventlog import build_event_log
from app.core.filtering import (
    FilterCriteria,
    FilterError,
    FilterOptions,
    filter_options,
)
from app.core.samples import INSURANCE, ROOT, SAMPLES, load_sample
from app.core.steps import MinerResult
from app.core.store import (
    StoredDataset,
    heuristic_cache,
    quality_cache,
    replay_cache,
    store,
)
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


class FilterResponse(BaseModel):
    source_dataset_id: str
    criteria: FilterCriteria
    description: list[str]


class DatasetResponse(BaseModel):
    dataset_id: str
    filename: str
    mapping: MappingResponse
    summary: SummaryResponse
    warnings: list[str]
    filter: FilterResponse | None  # None untuk dataset asli


class UploadErrorResponse(BaseModel):
    errors: list[str]
    available_columns: list[str]
    # Kolom yang sempat dikenali, untuk mengisi awal form mapping manual.
    detected_mapping: dict[str, str | None]


class SampleResponse(BaseModel):
    name: str
    filename: str
    title: str
    description: str
    cases: int
    available: bool  # dataset asuransi tidak ikut di repo


class WarmupResponse(BaseModel):
    insurance: bool  # False bila file datasetnya tidak ada


class AlphaParameters(BaseModel):
    """Alpha Miner tidak punya parameter, jadi kiriman apa pun ditolak."""

    model_config = ConfigDict(extra="forbid")


class ExportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    method: Literal["alpha", "heuristic"]
    parameters: dict[str, Any] = {}
    # PNG base64. Boleh kosong hanya bila petri net-nya tidak dibentuk.
    petri_net_image: str | None = None
    include_business_analysis: bool = False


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
        return _rejected(exc)

    log = build_event_log(data.df, data.mapping)
    return _to_response(store.add(filename, log, data.warnings))


@router.get("/samples", response_model=list[SampleResponse])
def get_samples():
    return [
        SampleResponse(
            name=name,
            filename=sample.path.name,
            title=sample.title,
            description=sample.description,
            cases=sample.cases,
            available=sample.path.is_file(),
        )
        for name, sample in SAMPLES.items()
    ]


@router.post(
    "/samples/{name}",
    response_model=DatasetResponse,
    responses={422: {"model": UploadErrorResponse}},
)
def open_sample(
    name: str,
    case_col: str | None = Form(None),
    activity_col: str | None = Form(None),
    timestamp_col: str | None = Form(None),
):
    """Seperti upload, tetapi filenya dipilih dari daftar tetap di server."""
    if name not in SAMPLES:
        raise HTTPException(
            status_code=404,
            detail=f"Dataset contoh tidak dikenal. Pilihannya: {', '.join(SAMPLES)}.",
        )
    try:
        dataset = load_sample(
            name,
            case_col=case_col,
            activity_col=activity_col,
            timestamp_col=timestamp_col,
        )
    except FileNotFoundError:
        path = SAMPLES[name].path
        raise HTTPException(
            status_code=404,
            detail=(
                f"File {path.name} belum ada. Salin dulu ke folder "
                f"{path.parent.relative_to(ROOT).as_posix()}/."
            ),
        ) from None
    except DatasetValidationError as exc:
        return _rejected(exc)
    return _to_response(dataset)


@router.post("/warmup", response_model=WarmupResponse)
def warm_up():
    """Hitung di awal semua yang lambat, supaya tidak ada jeda saat demo."""
    # Log kecil ini memuat pm4py walau dataset asuransinya tidak ada.
    names = ["alpha_bersih"]
    has_insurance = SAMPLES[INSURANCE].path.is_file()
    if has_insurance:
        names.append(INSURANCE)
    for name in names:
        mapping = dict.fromkeys(("case_col", "activity_col", "timestamp_col"))
        # get_evaluation juga menjalankan Alpha dan Heuristic Miner.
        dataset = load_sample(name, **mapping)
        get_evaluation(dataset.dataset_id, HeuristicParameters())
        get_analysis(dataset.dataset_id)
    return WarmupResponse(insurance=has_insurance)


@router.get("/datasets/{dataset_id}/summary", response_model=DatasetResponse)
def get_summary(dataset_id: str):
    return _to_response(_get_dataset(dataset_id))


@router.get("/datasets/{dataset_id}/filter-options", response_model=FilterOptions)
def get_filter_options(dataset_id: str):
    return filter_options(_get_dataset(dataset_id).analysis.cases)


@router.post("/datasets/{dataset_id}/filter", response_model=DatasetResponse)
def filter_dataset(dataset_id: str, criteria: FilterCriteria):
    """Membuat dataset turunan; dataset asalnya tidak berubah."""
    try:
        dataset = store.add_filtered(_get_dataset(dataset_id), criteria)
    except FilterError as exc:
        return JSONResponse(status_code=422, content={"errors": [str(exc)]})
    return _to_response(dataset)


@router.get("/datasets/{dataset_id}/mine/alpha", response_model=MinerResult)
def get_alpha(dataset_id: str):
    return _mine_alpha(_get_dataset(dataset_id))


@router.get("/datasets/{dataset_id}/mine/heuristic", response_model=HeuristicResult)
def get_heuristic(
    dataset_id: str, parameters: Annotated[HeuristicParameters, Query()]
):
    return _mine_heuristic(_get_dataset(dataset_id), parameters)


class ReplayQuery(HeuristicParameters):
    """Parameter Heuristic sama dengan endpoint mining, ditambah nomor varian."""

    variant_index: int = Field(0, ge=0)  # 0 = varian tersering


@router.get("/datasets/{dataset_id}/replay/{method}", response_model=ReplayResult)
def get_replay(
    dataset_id: str,
    method: Literal["alpha", "heuristic"],
    query: Annotated[ReplayQuery, Query()],
):
    """Token-based replay satu varian, langkah demi langkah, untuk animasi."""
    dataset = _get_dataset(dataset_id)
    index = query.variant_index
    if method == "alpha":
        model, result = "alpha", _mine_alpha(dataset)
    else:
        model = HeuristicParameters(**query.model_dump(exclude={"variant_index"}))
        result = _mine_heuristic(dataset, model)
    key = (dataset.dataset_id, model, index)
    cached = replay_cache.get(key)
    if cached is None:
        try:
            cached = replay(method, result.petri_net, dataset.log.variants, index)
        except ReplayError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        replay_cache.put(key, cached)
    return cached


@router.get("/datasets/{dataset_id}/analysis", response_model=BusinessReport)
def get_analysis(dataset_id: str):
    return _get_dataset(dataset_id).analysis.report


@router.get("/datasets/{dataset_id}/analysis/cases", response_model=CasePage)
def get_deviating_cases(
    dataset_id: str,
    category: str | None = None,
    search: str = "",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 25,
):
    """Tabel case yang tidak mengikuti varian utama, satu halaman."""
    dataset = _get_dataset(dataset_id)
    frame = _deviating_cases(dataset, category, search)
    return case_page(frame, offset, limit, dataset.analysis.cases.value_column)


@router.get("/datasets/{dataset_id}/analysis/cases.csv", response_class=Response)
def download_deviating_cases(
    dataset_id: str, category: str | None = None, search: str = ""
):
    """Semua case yang lolos filter, bukan hanya halaman yang sedang tampil."""
    frame = _deviating_cases(_get_dataset(dataset_id), category, search)
    return Response(
        cases_csv(frame),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="case-menyimpang.csv"'
        },
    )


@router.get("/datasets/{dataset_id}/evaluation", response_model=Evaluation)
def get_evaluation(
    dataset_id: str, parameters: Annotated[HeuristicParameters, Query()]
):
    """Mutu model Alpha, Heuristic default, dan Heuristic dengan `parameters`."""
    dataset, default = _get_dataset(dataset_id), HeuristicParameters()
    alpha = _quality(dataset, "Alpha Miner", "alpha", _mine_alpha(dataset))
    heuristic = _quality(
        dataset, "Heuristic Miner (default)", default, _mine_heuristic(dataset, default)
    )
    name = "Heuristic Miner (parameter di slider)"
    conclusion = conclude(alpha, heuristic)
    if parameters == default:
        note = f"Slider masih di nilai default. {heuristic.note or ''}".strip()
        current = heuristic.model_copy(update={"name": name, "note": note})
        current_conclusion = conclusion
    else:
        result = _mine_heuristic(dataset, parameters)
        current = _quality(dataset, name, parameters, result)
        current_conclusion = conclude(alpha, current)
    return Evaluation(
        models=[alpha, heuristic, current],
        conclusion=conclusion,
        current_conclusion=current_conclusion,
    )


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
        build_pdf(dataset, result, image, now, request.include_business_analysis),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _rejected(exc: DatasetValidationError) -> JSONResponse:
    body = UploadErrorResponse(
        errors=exc.errors,
        available_columns=exc.available_columns,
        detected_mapping=exc.detected_mapping,
    )
    return JSONResponse(status_code=422, content=body.model_dump())


def _deviating_cases(
    dataset: StoredDataset, category: str | None, search: str
) -> pd.DataFrame:
    analysis = dataset.analysis
    return deviating_cases(analysis.deviations, analysis.cases, category, search)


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


def _quality(
    dataset: StoredDataset, name: str, model: object, result: MinerResult
) -> ModelQuality:
    key = (dataset.dataset_id, model)
    quality = quality_cache.get(key)
    if quality is None:
        quality = evaluate_model(name, result.petri_net, dataset.log)
        quality_cache.put(key, quality)
    return quality


def _get_dataset(dataset_id: str) -> StoredDataset:
    dataset = store.get(dataset_id)
    if dataset is None:
        raise HTTPException(
            status_code=404,
            detail="Dataset tidak ada di memori server. Silakan muat ulang datasetnya.",
        )
    return dataset


def _to_response(dataset: StoredDataset) -> dict:
    return {
        "dataset_id": dataset.dataset_id,
        "filename": dataset.filename,
        "mapping": asdict(dataset.log.mapping),
        "summary": dataset.log.summary(),
        "warnings": dataset.warnings,
        "filter": dataset.filter and vars(dataset.filter),
    }
