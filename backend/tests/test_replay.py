"""Token-based replay buatan sendiri, diverifikasi terhadap pm4py."""

import warnings
from pathlib import Path

import pytest

from app.analysis.replay import (
    ReplayError,
    replay,
    replay_log,
    replay_variant,
    trace_fitness,
)
from app.core.eventlog import build_event_log
from app.core.petri_net import PetriNet
from app.core.store import replay_cache
from app.core.validation import load_and_validate
from app.miners.alpha import mine_alpha
from app.miners.heuristic import HeuristicParameters, mine_heuristic
from tests.test_analysis import REAL_DATASET, needs_real_dataset
from tests.test_export import to_csv

DEMO = Path(__file__).parent.parent.parent / "demo_data"
TOLERANCE = 0.001


def variants(*traces: str, counts: list[int] | None = None):
    counts = counts or [1] * len(traces)
    return [(tuple(trace), count) for trace, count in zip(traces, counts)]


def totals(petri_net: PetriNet, trace: str):
    result = replay_variant(petri_net, tuple(trace))[-1].totals
    return (result.produced, result.consumed, result.missing, result.remaining)


# --- Perilaku token ------------------------------------------------------------------


def test_fitting_trace_has_no_missing_or_remaining():
    net = mine_alpha(variants("abc")).petri_net
    events = replay_variant(net, ("a", "b", "c"))
    # Token awal (p=1), tiga transition, lalu token di o_L diambil (c+1).
    assert [event.kind for event in events] == ["start", "fire", "fire", "fire", "end"]
    assert totals(net, "abc") == (4, 4, 0, 0)
    assert events[-1].totals.fitness == 1
    assert "cocok penuh" in replay("alpha", net, variants("abc"), 0).conclusion


def test_swapped_activities_force_and_leave_tokens():
    net = mine_alpha(variants("abc")).petri_net
    events = replay_variant(net, ("a", "c", "b"))
    forced = events[2]
    assert forced.transition == "t_c" and forced.missing == ["p2"]
    assert "kosong" in forced.explanation and "dipaksa" in forced.explanation
    end = events[-1]
    # c sudah menaruh token di o_L; b kemudian menaruh token di p2 yang tidak
    # pernah diambil lagi.
    assert end.remaining == ["p2"] and end.missing == []
    assert totals(net, "acb") == (4, 4, 1, 1)
    assert end.totals.fitness == pytest.approx(trace_fitness(4, 4, 1, 1)) == 0.75


def test_conclusion_counts_forced_and_left_tokens():
    net = mine_alpha(variants("abc")).petri_net
    result = replay("alpha", net, variants("abc", "acb"), 1)
    assert not result.fits
    assert result.conclusion.startswith(
        "Model Alpha tidak bisa memutar varian ini: 1 token dipaksa dan 1 token "
        "tertinggal"
    )


def test_silent_transition_is_fired_to_skip_an_activity():
    # Pilihan XOR b/c pada Heuristic dibentuk dengan τ.
    log = variants("abd", "acd", counts=[10, 10])
    net = mine_heuristic(log, HeuristicParameters()).petri_net
    events = replay_variant(net, ("a", "b", "d"))
    silent = [event for event in events if event.silent]
    assert silent, "τ harus dijalankan supaya b bisa jalan"
    assert silent[0].explanation.startswith("τ dijalankan tanpa aktivitas nyata, supaya b")
    assert silent[0].activity is None
    assert totals(net, "abd")[2:] == (0, 0)


def test_activity_outside_the_model_is_skipped():
    net = mine_alpha(variants("abc")).petri_net
    events = replay_variant(net, ("a", "x", "b", "c"))
    skipped = [event for event in events if event.kind == "skip"]
    assert [event.activity for event in skipped] == ["x"]
    result = replay("alpha", net, [(("a", "x", "b", "c"), 1)], 0)
    assert result.fits and "x tidak ada di model" in result.conclusion


def test_every_referenced_element_exists_in_the_petri_net():
    net = mine_heuristic(
        variants("abcd", "acbd", "abd", counts=[20, 20, 5]),
        HeuristicParameters(min_frequency_pct=0),
    ).petri_net
    places = {place.id for place in net.places}
    transitions = {transition.id for transition in net.transitions}
    for trace in ("abcd", "acbd", "abd", "dcba"):
        for event in replay_variant(net, tuple(trace)):
            used = event.consumed + event.produced + event.missing + event.remaining
            assert set(used) <= places
            assert event.transition is None or event.transition in transitions


def test_totals_only_grow():
    net = mine_alpha(variants("abcd", "acbd")).petri_net
    events = replay_variant(net, tuple("adcb"))
    for before, after in zip(events, events[1:]):
        for name in ("produced", "consumed", "missing", "remaining"):
            assert getattr(after.totals, name) >= getattr(before.totals, name)


def test_missing_petri_net_is_rejected():
    with pytest.raises(ReplayError, match="tidak dibentuk"):
        replay("alpha", PetriNet(), variants("abc"), 0)


def test_unknown_variant_is_rejected():
    net = mine_alpha(variants("abc")).petri_net
    with pytest.raises(ReplayError, match="Varian nomor 3 tidak ada"):
        replay("alpha", net, variants("abc"), 2)


# --- Verifikasi silang dengan pm4py --------------------------------------------------


def _load(path: Path, **mapping):
    data = load_and_validate(path.read_bytes(), path.name, **mapping)
    return build_event_log(data.df, data.mapping)


DEMO_LOGS = {
    "alpha_bersih": {},
    "heuristic_cabang": {},
    "kolom_berbeda": {
        "case_col": "No Klaim",
        "activity_col": "Kegiatan",
        "timestamp_col": "Waktu Kejadian",
    },
}


@pytest.fixture(scope="module")
def demo_logs():
    return {name: _load(DEMO / f"{name}.csv", **m) for name, m in DEMO_LOGS.items()}


@pytest.fixture(scope="module")
def real_log():
    return _load(REAL_DATASET)


def _models(log, parameters=None):
    return {
        "alpha": mine_alpha(log.variants).petri_net,
        "heuristic": mine_heuristic(
            log.variants, parameters or HeuristicParameters()
        ).petri_net,
    }


def _pm4py_per_variant(petri_net, log):
    import pm4py
    from pm4py.objects.log.obj import Event, EventLog, Trace
    from pm4py.util import constants

    from app.analysis.evaluation import _to_pm4py

    constants.SHOW_PROGRESS_BAR = False
    traces = [
        Trace([Event({"concept:name": a}) for a in activities], attributes={"concept:name": str(i)})
        for i, (activities, _) in enumerate(log.variants)
    ]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return pm4py.conformance_diagnostics_token_based_replay(
            EventLog(traces), *_to_pm4py(petri_net)
        )


def _pm4py_log(petri_net, log):
    import pm4py

    from app.analysis.evaluation import _event_log, _to_pm4py

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return pm4py.fitness_token_based_replay(_event_log(log), *_to_pm4py(petri_net))


def assert_matches_pm4py(petri_net, log):
    """Setiap varian: p, c, m, r dan fitness sama. Seluruh log: fitness log dan
    rata-rata fitness per case (bobot = jumlah case) sama."""
    for (activities, _), expected in zip(log.variants, _pm4py_per_variant(petri_net, log)):
        ours = replay_variant(petri_net, activities)[-1].totals
        assert (ours.produced, ours.consumed, ours.missing, ours.remaining) == (
            expected["produced_tokens"],
            expected["consumed_tokens"],
            expected["missing_tokens"],
            expected["remaining_tokens"],
        ), activities
        assert ours.fitness == pytest.approx(expected["trace_fitness"], abs=TOLERANCE)
    total, average = replay_log(petri_net, log.variants)
    expected = _pm4py_log(petri_net, log)
    assert total.fitness == pytest.approx(expected["log_fitness"], abs=TOLERANCE)
    assert average == pytest.approx(expected["average_trace_fitness"], abs=TOLERANCE)


@pytest.mark.parametrize("method", ["alpha", "heuristic"])
@pytest.mark.parametrize("name", DEMO_LOGS)
def test_demo_data_matches_pm4py(demo_logs, name, method):
    log = demo_logs[name]
    assert_matches_pm4py(_models(log)[method], log)


@needs_real_dataset
@pytest.mark.parametrize("method", ["alpha", "heuristic"])
def test_real_dataset_matches_pm4py(real_log, method):
    assert_matches_pm4py(_models(real_log)[method], real_log)


@needs_real_dataset
def test_real_dataset_main_variant(real_log):
    nets = _models(real_log)
    alpha = replay("alpha", nets["alpha"], real_log.variants, 0)
    heuristic = replay("heuristic", nets["heuristic"], real_log.variants, 0)
    assert alpha.variant.cases == 29_265 and not alpha.fits
    assert alpha.fitness == pytest.approx(0.875)
    assert alpha.conclusion == (
        "Model Alpha tidak bisa memutar varian ini: 2 token tertinggal (fitness 0,875)."
    )
    # Noise membuat b dan e terputus dari model Alpha; penjelasannya jujur.
    by_transition = {event.transition: event.explanation for event in alpha.events}
    assert "tidak punya place output" in by_transition["t_b"]
    assert "tidak punya place input" in by_transition["t_e"]
    assert heuristic.fits and heuristic.fitness == 1
    assert heuristic.conclusion.startswith("Varian ini cocok penuh dengan model Heuristic")


@needs_real_dataset
def test_extreme_parameters_differ_only_in_rare_unfit_variants(real_log):
    """Keterbatasan yang diketahui: bila τ hanya bisa membantu sebagian, pilihan τ
    di akhir replay bisa berbeda dari heuristik pm4py. Pada parameter paling
    longgar ini terjadi di 2 varian (3 dari 30.000 case); fitness seluruh log
    tetap sama sampai 0,001."""
    parameters = HeuristicParameters(dependency_threshold=0, min_frequency_pct=0)
    net = _models(real_log, parameters)["heuristic"]
    total, average = replay_log(net, real_log.variants)
    expected = _pm4py_log(net, real_log)
    assert total.fitness == pytest.approx(expected["log_fitness"], abs=TOLERANCE)
    assert average == pytest.approx(expected["average_trace_fitness"], abs=TOLERANCE)
    differing = [
        count
        for (activities, count), pm4py_result in zip(
            real_log.variants, _pm4py_per_variant(net, real_log)
        )
        if abs(replay_variant(net, activities)[-1].totals.fitness - pm4py_result["trace_fitness"])
        > TOLERANCE
    ]
    assert sum(differing) <= 3


# --- Endpoint -------------------------------------------------------------------------


@pytest.fixture
def dataset_id(upload):
    return upload(to_csv(*["abcd"] * 6, *["acbd"] * 3, "abd")).json()["dataset_id"]


def test_endpoint_alpha(client, dataset_id):
    response = client.get(f"/api/datasets/{dataset_id}/replay/alpha")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["algorithm"] == "alpha"
    assert body["variant"] == {
        "index": 0,
        "activities": ["a", "b", "c", "d"],
        "cases": 6,
        "percentage": 60.0,
    }
    assert body["total_variants"] == len(body["variants"]) == 3
    assert body["events"][0]["kind"] == "start"
    assert body["events"][-1]["kind"] == "end"
    assert body["fits"] is True and body["fitness"] == 1


def test_endpoint_heuristic_uses_parameters_and_variant(client, dataset_id):
    url = f"/api/datasets/{dataset_id}/replay/heuristic"
    default = client.get(url, params={"variant_index": 2}).json()
    loose = {"dependency_threshold": 0, "min_frequency_pct": 0, "relative_to_best": 1}
    changed = client.get(url, params={"variant_index": 2, **loose}).json()
    assert default["variant"]["activities"] == ["a", "b", "d"]
    # Parameter longgar menambah arc, jadi token yang diputar ikut berubah.
    assert changed["totals"] != default["totals"]


def test_endpoint_caches_results(client, dataset_id):
    url = f"/api/datasets/{dataset_id}/replay/alpha"
    client.get(url, params={"variant_index": 1})
    cached = replay_cache.get((dataset_id, "alpha", 1))
    assert cached is not None
    assert client.get(url, params={"variant_index": 1}).json() == cached.model_dump(
        mode="json"
    )


def test_endpoint_rejects_bad_requests(client, dataset_id):
    base = f"/api/datasets/{dataset_id}/replay"
    unknown_variant = client.get(f"{base}/alpha", params={"variant_index": 9})
    assert unknown_variant.status_code == 422
    assert "Varian nomor 10 tidak ada" in unknown_variant.json()["detail"]
    assert client.get(f"{base}/alpha", params={"variant_index": -1}).status_code == 422
    assert client.get(f"{base}/inductive").status_code == 422
    missing = client.get("/api/datasets/tidak-ada/replay/alpha")
    assert missing.status_code == 404


def test_endpoint_without_petri_net(client, upload):
    # Lebih dari 30 aktivitas: Alpha berhenti tanpa membentuk petri net.
    dataset_id = upload(to_csv([f"x{i}" for i in range(31)])).json()["dataset_id"]
    response = client.get(f"/api/datasets/{dataset_id}/replay/alpha")
    assert response.status_code == 422
    assert "tidak dibentuk" in response.json()["detail"]
