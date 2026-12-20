"""Menyatukan semua analisis bisnis untuk satu dataset."""

from dataclasses import dataclass

from pydantic import BaseModel

from app.analysis.cases import CaseTable, build_case_table
from app.analysis.deviations import DeviationAnalysis, Deviations, build_deviations
from app.analysis.overview import (
    Kpi,
    Trend,
    Variants,
    build_kpi,
    build_trend,
    build_variants,
)
from app.analysis.segments import Segmentation, build_segmentation
from app.analysis.waiting import Waiting, build_waiting
from app.core.eventlog import EventLog


class BusinessReport(BaseModel):
    kpi: Kpi
    variants: Variants
    waiting: Waiting
    segmentation: Segmentation
    trend: Trend
    deviations: Deviations


@dataclass(frozen=True)
class BusinessAnalysis:
    report: BusinessReport
    cases: CaseTable
    deviations: DeviationAnalysis


def analyze(log: EventLog) -> BusinessAnalysis:
    cases = build_case_table(log)
    deviations = build_deviations(log, cases)
    report = BusinessReport(
        kpi=build_kpi(cases),
        variants=build_variants(log, cases),
        waiting=build_waiting(log),
        segmentation=build_segmentation(cases),
        trend=build_trend(cases),
        deviations=deviations.summary,
    )
    return BusinessAnalysis(report, cases, deviations)
