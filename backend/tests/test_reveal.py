"""Field `reveal`: petri net yang tumbuh mengikuti langkah perhitungan."""

import pytest

from app.core.steps import NOT_FORMED, MinerResult
from app.miners.alpha import mine_alpha
from app.miners.heuristic import HeuristicParameters, mine_heuristic
from tests.test_alpha import L1, TOO_MANY_ACTIVITIES
from tests.test_heuristic import AND, SELF_LOOP, SHORT_LOOP, XOR

LOGS = {"L1": L1, "XOR": XOR, "AND": AND, "self_loop": SELF_LOOP, "short_loop": SHORT_LOOP}


def ids(result: MinerResult):
    net = result.petri_net
    return (
        {p.id for p in net.places},
        {t.id for t in net.transitions},
        {a.id for a in net.arcs},
    )


def visible(result: MinerResult, step_id: str):
    reveal = next(s.reveal for s in result.steps if s.id == step_id)
    return set(reveal.places), set(reveal.transitions), set(reveal.arcs)


def assert_valid(result: MinerResult):
    """Setiap id di reveal ada di petri net; arc hanya tampil bila kedua ujungnya tampil."""
    places, transitions, arcs = ids(result)
    by_id = {a.id: a for a in result.petri_net.arcs}
    for step in result.steps:
        reveal = step.reveal
        assert set(reveal.places) <= places, step.id
        assert set(reveal.transitions) <= transitions, step.id
        assert set(reveal.arcs) <= arcs, step.id
        shown = set(reveal.places) | set(reveal.transitions)
        for arc_id in reveal.arcs:
            assert {by_id[arc_id].source, by_id[arc_id].target} <= shown, step.id
        for arc in reveal.dependency_arcs:
            assert {arc.source, arc.target} <= set(reveal.transitions), step.id
        for silent in reveal.removed_silents:
            assert silent.place in reveal.places and silent.id not in transitions
        if not (reveal.places or reveal.transitions):
            assert reveal.message == NOT_FORMED, step.id


@pytest.mark.parametrize("name", LOGS)
def test_ids_are_valid(name):
    assert_valid(mine_alpha(LOGS[name]))
    assert_valid(mine_heuristic(LOGS[name]))
    assert_valid(mine_heuristic(LOGS[name], HeuristicParameters(dependency_threshold=0)))


def test_alpha_grows_with_t_l_p_l_and_f_l():
    result = mine_alpha(L1)
    places, transitions, arcs = ids(result)
    event_log = result.steps[0].reveal
    assert (event_log.places, event_log.transitions, event_log.arcs) == ([], [], [])
    assert event_log.message == "Model belum terbentuk"
    for step_id in ("activity_sets", "directly_follows", "footprint", "x_l", "y_l"):
        assert visible(result, step_id) == (set(), transitions, set()), step_id
    assert visible(result, "places") == (places, transitions, set())
    for step_id in ("arcs", "petri_net", "diagnostics"):
        assert visible(result, step_id) == (places, transitions, arcs), step_id
    assert all(step.reveal.message is None for step in result.steps[1:])


def test_heuristic_shows_dependency_graph_then_full_net():
    result = mine_heuristic(XOR)
    places, transitions, arcs = ids(result)
    activities = {t.id for t in result.petri_net.transitions if not t.silent}
    for step_id in ("frequency", "dependency", "loop1", "loop2"):
        assert visible(result, step_id) == (set(), activities, set()), step_id
    for step_id in ("arc_selection", "dependency_graph", "gateways"):
        reveal = next(s.reveal for s in result.steps if s.id == step_id)
        assert visible(result, step_id) == (set(), activities, set())
        # Alias mengikuti varian tersering: a b d menjadi a b c, jadi c log = d.
        assert [(a.source, a.target) for a in reveal.dependency_arcs] == [
            ("t_a", "t_b"),
            ("t_a", "t_d"),
            ("t_b", "t_c"),
            ("t_d", "t_c"),
        ]
        assert all(a.dependency > 0.9 for a in reveal.dependency_arcs)
    conversion = next(s.reveal for s in result.steps if s.id == "conversion")
    assert visible(result, "conversion") == (places, transitions, arcs)
    assert visible(result, "petri_net") == (places, transitions, arcs)
    assert next(s.reveal for s in result.steps if s.id == "petri_net").removed_silents == []
    # Hanya τ pilihan XOR yang dipertahankan; τ lainnya dihapus dan placenya digabung.
    rows = next(s for s in result.steps if s.id == "conversion").blocks[0].rows
    before, after = rows[2][1], rows[2][2]
    assert len(conversion.removed_silents) == before - after
    assert {s.label for s in conversion.removed_silents} == {"τ(source,a)", "τ(c,sink)"}
    assert {s.place for s in conversion.removed_silents} == {"source", "sink"}


def test_dependency_graph_includes_forced_and_loop_arcs():
    result = mine_heuristic(SELF_LOOP)
    reveal = next(s.reveal for s in result.steps if s.id == "dependency_graph")
    pairs = {(a.source, a.target) for a in reveal.dependency_arcs}
    assert ("t_b", "t_b") in pairs
    accepted = result.stats["arcs_accepted"] + result.stats["arcs_forced"]
    assert len(reveal.dependency_arcs) == accepted


def test_stopped_alpha_reveals_no_places_or_arcs():
    # Batas Alpha 30 aktivitas; Heuristic baru berhenti jauh di atas itu.
    result = mine_alpha(TOO_MANY_ACTIVITIES)
    assert result.petri_net.places == []
    for step in result.steps:
        assert (step.reveal.places, step.reveal.arcs) == ([], [])


def test_reveal_is_sent_by_the_api(client, upload):
    from tests.test_export import to_csv

    dataset_id = upload(to_csv(*["abd"] * 5, *["acd"] * 5)).json()["dataset_id"]
    for method in ("alpha", "heuristic"):
        steps = client.get(f"/api/datasets/{dataset_id}/mine/{method}").json()["steps"]
        assert all("reveal" in step for step in steps)
        first = steps[0]["reveal"]
        assert set(first) == {
            "places",
            "transitions",
            "arcs",
            "dependency_arcs",
            "removed_silents",
            "message",
        }
