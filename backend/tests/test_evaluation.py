"""Perbandingan model yang diukur dengan pm4py."""

import ast
from pathlib import Path

import pytest

from app.analysis import evaluation
from app.analysis.evaluation import ModelQuality, conclude
from tests.test_analysis import REAL_DATASET, needs_real_dataset
from tests.test_export import to_csv

APP = Path(__file__).parent.parent / "app"


@pytest.fixture
def evaluate(client, upload):
    def _evaluate(content, **parameters) -> dict:
        dataset_id = upload(content).json()["dataset_id"]
        url = f"/api/datasets/{dataset_id}/evaluation"
        response = client.get(url, params=parameters)
        assert response.status_code == 200, response.text
        return response.json()

    return _evaluate


def test_perfect_models_are_a_tie(evaluate):
    result = evaluate(to_csv(*["abc"] * 5))
    alpha, default, current = result["models"]
    for model in result["models"]:
        assert (model["fitness"], model["fitting_cases"]) == (1, 100)
        assert (model["precision"], model["sound"]) == (1, True)
    assert current["note"] == "Slider masih di nilai default."
    assert default["note"] is None
    assert result["conclusion"].startswith("Keduanya sama baik")
    assert result["current_conclusion"] == result["conclusion"]


def test_slider_parameters_are_evaluated(evaluate):
    log = to_csv(*["abcd"] * 95, *["acbd"] * 5)
    result = evaluate(log, dependency_threshold=0, min_frequency_pct=0)
    _, default, current = result["models"]
    assert current["note"] is None
    assert default["name"] != current["name"]
    assert "Heuristic Miner (parameter di slider)" in result["current_conclusion"]


def test_missing_petri_net_is_explained(evaluate):
    # Semua aktivitas membentuk loop panjang 1, yang tidak bisa diproses Alpha.
    models = evaluate(to_csv("aa", "aa"))["models"]
    empty = [model for model in models if model["fitness"] is None]
    for model in empty:
        assert model["note"] == "Petri net tidak dibentuk."


def test_large_model_skips_soundness(evaluate, monkeypatch):
    monkeypatch.setattr(evaluation, "MAX_SOUNDNESS_TRANSITIONS", 2)
    alpha = evaluate(to_csv("abc"))["models"][0]
    assert alpha["sound"] is None and alpha["fitness"] == 1
    assert "Soundness tidak diperiksa" in alpha["note"]


def test_conclusion_prefers_the_sound_model():
    alpha = ModelQuality(
        name="Alpha Miner", fitness=0.9, fitting_cases=80, precision=1, sound=False
    )
    heuristic = ModelQuality(
        name="Heuristic Miner", fitness=0.8, fitting_cases=70, precision=0.8, sound=True
    )
    text = conclude(alpha, heuristic)
    assert text.startswith("Heuristic Miner lebih layak dipakai: 70,00% case cocok")
    assert "sedangkan Alpha Miner 80,00%" in text
    missing = ModelQuality(name="Alpha Miner")
    assert "belum bisa dibandingkan" in conclude(missing, heuristic)


def test_evaluation_is_cached(client, upload, monkeypatch):
    from app.api import routes

    calls = []
    original = routes.evaluate_model
    monkeypatch.setattr(
        routes, "evaluate_model", lambda *a: calls.append(a[0]) or original(*a)
    )
    dataset_id = upload(to_csv("abc")).json()["dataset_id"]
    for _ in range(2):
        client.get(f"/api/datasets/{dataset_id}/evaluation")
    assert calls == ["Alpha Miner", "Heuristic Miner (default)"]


def test_pm4py_is_only_used_for_evaluation():
    """Aturan tugas: model harus ditemukan oleh algoritma buatan sendiri."""
    users = []
    for path in APP.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            modules = [alias.name for alias in getattr(node, "names", [])]
            modules.append(getattr(node, "module", None) or "")
            if any(module.split(".")[0] == "pm4py" for module in modules):
                users.append(path.name)
    assert set(users) == {"evaluation.py"}
    assert "discover" not in (APP / "analysis" / "evaluation.py").read_text("utf-8")


@needs_real_dataset
def test_real_dataset(evaluate):
    result = evaluate(REAL_DATASET.read_bytes(), min_frequency_pct=0)
    alpha, default, noisy = result["models"]
    assert alpha["fitness"] == pytest.approx(0.875)
    assert (alpha["fitting_cases"], alpha["sound"]) == (0, False)
    assert default["fitting_cases"] == pytest.approx(97.55)
    assert (default["precision"], default["sound"]) == (1, True)
    assert noisy["sound"] is False
    assert result["conclusion"].startswith("Heuristic Miner (default) lebih layak")
    # Kesimpulan kedua membandingkan Alpha dengan model di slider.
    assert result["current_conclusion"].startswith(
        "Heuristic Miner (parameter di slider) lebih layak"
    )
