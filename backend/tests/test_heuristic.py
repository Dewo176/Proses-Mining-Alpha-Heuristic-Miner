import random
from collections import Counter
from pathlib import Path

import pandas as pd
import pm4py
import pytest
from pm4py.objects.petri_net.obj import Marking
from pm4py.objects.petri_net.obj import PetriNet as Pm4pyNet
from pm4py.objects.petri_net.utils.petri_utils import add_arc_from_to

from app.api import routes
from app.core.eventlog import build_event_log
from app.core.steps import decimal
from app.core.store import ResultCache
from app.core.validation import load_and_validate
from app.miners.heuristic import (
    HeuristicParameters,
    HeuristicResult,
    dependency,
    mine_heuristic,
)

REAL_DATASET = Path(__file__).parent.parent / "data" / "Insurance_claims_event_log.csv"
needs_real_dataset = pytest.mark.skipif(
    not REAL_DATASET.exists(), reason="dataset asli tidak tersedia"
)

STEP_IDS = [
    "frequency", "dependency", "loop1", "loop2", "arc_selection",
    "dependency_graph", "gateways", "conversion", "petri_net",
]
MAIN_PATH = [
    "First Notification of Loss (FNOL)", "Assign Claim", "Claim Decision",
    "Set Reserve", "Payment Sent", "Close Claim",
]
MAIN_LINKS = set(zip(MAIN_PATH, MAIN_PATH[1:]))


def log(**traces):
    """log(abc=10) -> varian <a,b,c> sebanyak 10 case."""
    return [(tuple(trace), count) for trace, count in traces.items()]


SEQUENTIAL = log(abc=10)
XOR = log(abd=10, acd=10)
AND = log(abcd=10, acbd=10)
SELF_LOOP = log(abbc=10)
SHORT_LOOP = log(abcbcd=10)
RARE_DETOUR = log(abc=1000, axc=3)


def mine(variants, **params) -> HeuristicResult:
    return mine_heuristic(variants, HeuristicParameters(**params))


def step(result, step_id):
    return next(s for s in result.steps if s.id == step_id)


def messages(result) -> list[str]:
    return [warning.message for warning in result.warnings]


def kinds(result) -> dict[str, str]:
    """Judul peringatan, yaitu teks sebelum titik dua, dan jenisnya."""
    return {w.message.split(":")[0]: w.kind for w in result.warnings}


def selection(result) -> dict[tuple[str, str], list]:
    """Baris tabel seleksi arc, dengan kunci nama asli aktivitas."""
    rows = {}
    for arc, *rest in step(result, "arc_selection").blocks[0].rows:
        a, b = arc.split(" → ")
        rows[result.aliases[a], result.aliases[b]] = rest
    return rows


def graph_links(result) -> set[tuple[str, str]]:
    return {
        link for link, (_, _, status, _) in selection(result).items()
        if status != "ditolak"
    }


def gateways(result) -> dict[str, str]:
    """Contoh: {"split a": "b XOR c"}, dalam nama asli (satu huruf)."""
    blocks = step(result, "gateways").blocks
    if len(blocks) == 1:
        return {}

    def original(text):
        return " ".join(result.aliases.get(word, word) for word in text.split())

    return {
        original(point): " XOR ".join(sorted(original(branches).split(" XOR ")))
        if " XOR " in branches and "(" not in branches
        else " AND ".join(sorted(original(branches).split(" AND ")))
        for point, branches in blocks[1].rows
    }


# --- Rumus ---------------------------------------------------------------------

def test_dependency_by_hand():
    follows = Counter({("a", "b"): 10, ("b", "a"): 2, ("c", "c"): 4})
    assert dependency(follows, "a", "b") == pytest.approx(8 / 13)
    assert decimal(dependency(follows, "a", "b")) == "0,615"
    assert dependency(follows, "b", "a") == pytest.approx(-8 / 13)
    assert dependency(follows, "c", "c") == pytest.approx(4 / 5)
    assert dependency(follows, "a", "c") == 0


def test_decimal_never_rounds_up_to_one():
    assert decimal(29807 / 29808) == "≈1,000"
    assert decimal(-29807 / 29808) == "≈-1,000"
    assert decimal(1.0) == "1,000"


def test_min_frequency_conversion():
    def used(num_cases, **params):
        p = HeuristicParameters(**params).resolve(num_cases)
        return p.min_frequency, p.min_frequency_pct

    assert used(30_000, min_frequency_pct=1.0) == (300, 1.0)
    assert used(30_000, min_frequency_pct=0.07) == (21, 0.07)
    assert used(10, min_frequency_pct=1.0) == (1, 1.0)
    assert used(30_000, min_frequency=5) == (5, None)
    assert used(30_000, min_frequency=0) == (0, None)


# --- Log contoh ------------------------------------------------------------------

def test_sequential():
    result = mine(SEQUENTIAL)
    assert [s.id for s in result.steps] == STEP_IDS
    assert graph_links(result) == {("a", "b"), ("b", "c")}
    assert [a.id for a in result.petri_net.arcs] == [
        "source->t_a", "t_a->p1", "p1->t_b", "t_b->p2", "p2->t_c", "t_c->sink",
    ]
    assert not any(t.silent for t in result.petri_net.transitions)
    assert "berurutan tunggal" in step(result, "gateways").blocks[0].content
    assert "Tidak ditemukan" in step(result, "loop1").blocks[0].content
    assert "Tidak ditemukan" in step(result, "loop2").blocks[0].content
    assert step(result, "conversion").blocks[0].rows == [
        ["Place", 8, 4],
        ["Transition aktivitas", 3, 3],
        ["Transition τ", 4, 0],
        ["Arc", 14, 6],
    ]
    assert result.warnings == []


def test_xor():
    result = mine(XOR)
    assert gateways(result) == {"split a": "b XOR c", "join d": "b XOR c"}
    assert result.stats["num_transitions_silent"] == 4


def test_and():
    result = mine(AND)
    assert gateways(result) == {"split a": "b AND c", "join d": "b AND c"}
    assert result.stats["num_transitions_silent"] == 0
    assert result.warnings == []


def test_loop_of_length_one():
    result = mine(SELF_LOOP)
    assert step(result, "loop1").blocks[0].rows == [["b", 10, "0,909", "diterima"]]
    assert ("b", "b") in graph_links(result)
    # Loop tidak boleh dikira cabang AND dengan aktivitas berikutnya.
    assert gateways(result) == {}
    assert ("b", "b") not in graph_links(mine(SELF_LOOP, loop1_threshold=0.95))


def test_loop_of_length_two():
    result = mine(SHORT_LOOP)
    assert step(result, "loop2").blocks[0].rows == [
        ["b, c", 10, 10, "0,952", "diterima"]
    ]
    assert {("b", "c"), ("c", "b")} <= graph_links(result)
    strict = mine(SHORT_LOOP, loop2_threshold=0.96)
    assert ("c", "b") not in graph_links(strict)


def test_mixed_and_xor_groups():
    # Setelah a: b dan c pilihan, sedangkan d selalu paralel dengan keduanya.
    variants = log(abde=10, adbe=10, acde=10, adce=10)
    result = mine(variants, dependency_threshold=0.8)
    split = next(
        branches for point, branches in step(result, "gateways").blocks[1].rows
        if point == "split a"
    )
    to_alias = {name: alias for alias, name in result.aliases.items()}
    b, c, d = (to_alias[x] for x in "bcd")
    groups = {frozenset(g.strip("()").split(" XOR ")) for g in split.split(" AND ")}
    assert groups == {frozenset({b, c}), frozenset({d})}


def test_inconsistent_gateway_gives_warning():
    # b dan c bersebelahan (AND), tetapi keduanya XOR dengan d.
    variants = log(abce=10, acbe=10, ade=10)
    result = mine(variants)
    assert any("tidak konsisten" in w for w in messages(result))


def test_and_between_sequential_activities_gives_warning():
    # b hanya dilompati, tidak paralel dengan c.
    result = mine(log(abcd=20, acd=20))
    assert any("AND padahal berurutan" in w for w in messages(result))


def arc_values(result) -> dict[str, tuple]:
    return {
        a.id: (a.frequency, a.dependency and round(a.dependency, 3))
        for a in result.petri_net.arcs
    }


def test_arcs_carry_frequency_and_dependency():
    assert arc_values(mine(SEQUENTIAL)) == {
        "source->t_a": (10, None),
        "t_a->p1": (10, None),
        "p1->t_b": (10, 0.909),
        "t_b->p2": (10, None),
        "p2->t_c": (10, 0.909),
        "t_c->sink": (10, None),
    }
    # b dijalankan 20 kali: 10 kali lanjut ke c dan 10 kali mengulang dirinya.
    loop = arc_values(mine(SELF_LOOP))
    assert loop["t_b->p3"] == (20, None)
    assert loop["p3->tau_b_b"] == loop["p3->tau_b_c"] == (10, 0.909)


def test_place_names():
    def labels(result):
        return [p.label for p in result.petri_net.places]

    assert labels(mine(SEQUENTIAL)) == ["source", "p(a→b)", "p(b→c)", "sink"]
    assert "p(a→c)" in labels(mine(AND))
    # Alias: a, b, d -> a, b, c dan aktivitas pilihan kedua -> d.
    assert labels(mine(XOR)) == [
        "source", "out(a)", "in(b)", "out(b)", "in(c)", "in(d)", "out(d)", "sink",
    ]


def test_only_the_noisy_branch_of_a_choice_is_marked():
    result = mine(log(abd=1000, acd=20), min_frequency_pct=0)
    (noise,) = [w for w in result.warnings if "noise" in w.message]
    assert "tau_a_b" not in noise.related.transitions
    assert noise.related.transitions == ["tau_a_d", "tau_d_c"]
    assert "t_a->p1" not in noise.related.arcs


# --- Seleksi arc --------------------------------------------------------------------

def test_rejection_reasons():
    rejected = mine(RARE_DETOUR, all_tasks_connected=False)
    frequency, value, status, reason = selection(rejected)["a", "x"]
    assert (frequency, value, status) == (3, "0,750", "ditolak")
    assert "dependency_threshold" in reason and "min_frequency (21)" in reason
    assert any("Aktivitas terputus:" in w and "(x)" in w for w in messages(rejected))
    assert kinds(rejected)["Aktivitas terputus"] == "structural"

    # a → c (dependency 30/31) kalah jauh dari a → b dan b → c.
    variants = log(abc=1000, ac=30)
    loose = dict(dependency_threshold=0.5, min_frequency=1)
    strict = mine(variants, relative_to_best=0.01, **loose)
    assert "relative_to_best" in selection(strict)["a", "c"][3]
    assert ("a", "c") in graph_links(mine(variants, relative_to_best=0.05, **loose))


def test_all_tasks_connected_forces_best_arcs():
    result = mine(RARE_DETOUR)
    rows = selection(result)
    for link in (("a", "x"), ("x", "c")):
        assert rows[link][2] == "dipaksa (all-tasks-connected)"
    assert kinds(result)["Arc dipaksa masuk oleh all-tasks-connected"] == "other"
    assert result.stats["arcs_accepted"] == 2
    assert result.stats["arcs_forced"] == 2


def test_isolated_short_loop_is_connected():
    # b dan c saling terhubung, tetapi jalur dari a dan ke d terlalu jarang.
    result = mine(log(ad=1000, abcbcd=5), min_frequency_pct=0.6)
    assert {("a", "b"), ("c", "d")} <= graph_links(result)
    assert not any("Aktivitas terputus:" in w for w in messages(result))


def test_rare_start_activity_is_connected_to_source():
    result = mine(log(abc=1000, xabc=3))
    title = "Dijadikan aktivitas awal walau di bawah min_frequency"
    assert kinds(result)[title] == "other"
    assert not any("Aktivitas terputus:" in w for w in messages(result))


def test_too_many_activities_stops_with_warning():
    result = mine([(tuple(str(i) for i in range(101)), 1)])
    assert "101 aktivitas" in messages(result)[0]
    assert result.steps[-1].id == "stopped"
    assert result.stats["stopped_early"] is True


# --- Format ----------------------------------------------------------------------------

def check_format(result):
    assert HeuristicResult.model_validate_json(result.model_dump_json()) == result
    net = result.petri_net
    nodes = [*net.places, *net.transitions]
    node_ids = {n.id for n in nodes}
    assert len(node_ids) == len(nodes)
    assert len({a.id for a in net.arcs}) == len(net.arcs)
    assert all({a.source, a.target} <= node_ids for a in net.arcs)
    assert all(a.frequency > 0 for a in net.arcs)
    strengths = [a for a in net.arcs if a.dependency is not None]
    assert len(strengths) == (
        result.stats["arcs_accepted"] + result.stats["arcs_forced"]
    )
    known = {
        "places": {p.id for p in net.places},
        "transitions": {t.id for t in net.transitions},
        "arcs": {a.id for a in net.arcs},
    }
    assert all(s.title and s.explanation for s in result.steps)
    for w in result.warnings:
        assert w.related.places or w.related.transitions or w.related.arcs
    highlights = [s.highlight for s in result.steps]
    for highlight in highlights + [w.related for w in result.warnings]:
        for kind, ids in known.items():
            assert set(getattr(highlight, kind)) <= ids
    labels = [p.label for p in net.places]
    assert len(set(labels)) == len(labels)


@pytest.mark.parametrize(
    "variants", [SEQUENTIAL, XOR, AND, SELF_LOOP, SHORT_LOOP, RARE_DETOUR]
)
def test_steps_are_valid(variants):
    check_format(mine(variants))


@pytest.mark.parametrize("seed", range(60))
def test_random_logs_are_connected_or_warned(seed):
    rng = random.Random(seed)
    variants = [
        (tuple(rng.choices("abcdef", k=rng.randint(1, 7))), rng.randint(1, 50))
        for _ in range(rng.randint(1, 8))
    ]
    result = mine(
        variants,
        dependency_threshold=rng.random(),
        min_frequency_pct=rng.choice([0, 1, 10, 50]),
        relative_to_best=rng.random() / 5,
        loop1_threshold=rng.random(),
        loop2_threshold=rng.random(),
        and_threshold=rng.random(),
        all_tasks_connected=rng.random() < 0.7,
    )
    check_format(result)
    if not any("Aktivitas terputus:" in w for w in messages(result)):
        sources = {a.source for a in result.petri_net.arcs}
        targets = {a.target for a in result.petri_net.arcs}
        for t in result.petri_net.transitions:
            assert t.id in sources and t.id in targets


# --- Verifikasi silang dengan pm4py ------------------------------------------------------

def to_pm4py(petri_net):
    net = Pm4pyNet("ours")
    nodes = {p.id: Pm4pyNet.Place(p.id) for p in petri_net.places}
    net.places.update(nodes.values())
    for t in petri_net.transitions:
        nodes[t.id] = Pm4pyNet.Transition(t.id, None if t.silent else t.label)
        net.transitions.add(nodes[t.id])
    for arc in petri_net.arcs:
        add_arc_from_to(nodes[arc.source], nodes[arc.target], net)
    by_type = {p.type: nodes[p.id] for p in petri_net.places}
    return net, Marking({by_type["source"]: 1}), Marking({by_type["sink"]: 1})


def fitness(result, df, case_col="case", activity_col="activity", time_col="time"):
    return pm4py.fitness_token_based_replay(
        df,
        *to_pm4py(result.petri_net),
        activity_key=activity_col,
        case_id_key=case_col,
        timestamp_key=time_col,
    )


def to_dataframe(variants):
    rows = []
    for trace, count in variants:
        for _ in range(count):
            case_id = f"case{len(rows)}"
            rows += [
                (case_id, activity, pd.Timestamp("2024-01-01") + pd.Timedelta(hours=i))
                for i, activity in enumerate(trace)
            ]
    return pd.DataFrame(rows, columns=["case", "activity", "time"])


@pytest.mark.parametrize("variants", [SEQUENTIAL, XOR, AND, SELF_LOOP, SHORT_LOOP])
def test_small_logs_replay_perfectly(variants):
    """Model dari log tanpa noise harus bisa memutar ulang log itu sendiri."""
    scores = fitness(mine(variants), to_dataframe(variants))
    assert scores["log_fitness"] == pytest.approx(1.0)
    assert scores["percentage_of_fitting_traces"] == pytest.approx(100)


@pytest.fixture(scope="module")
def real_log():
    data = load_and_validate(REAL_DATASET.read_bytes(), REAL_DATASET.name)
    return build_event_log(data.df, data.mapping)


@needs_real_dataset
def test_real_dataset_default_is_the_main_path(real_log):
    result = mine(real_log.variants)
    assert result.parameters.min_frequency == 600
    assert graph_links(result) == MAIN_LINKS
    assert len(result.petri_net.places) == 7
    assert result.stats["num_transitions_silent"] == 0
    assert result.warnings == []


@needs_real_dataset
def test_real_dataset_one_percent_still_admits_noise(real_log):
    """Alasan default-nya 2%: pada 1% (300 case) tiga arc noise masih lolos."""
    result = mine(real_log.variants, min_frequency_pct=1.0)
    assert result.parameters.min_frequency == 300
    assert graph_links(result) - MAIN_LINKS == {
        ("Assign Claim", "Set Reserve"),
        ("Claim Decision", "Payment Sent"),
        ("Set Reserve", "Close Claim"),
    }


@needs_real_dataset
def test_real_dataset_marks_every_noise_arc(real_log):
    result = mine(real_log.variants, min_frequency_pct=0)
    assert kinds(result) == {
        "Kemungkinan noise lolos seleksi": "noise",
        "Dinilai AND padahal berurutan": "split_join",
    }
    (noise,) = [w for w in result.warnings if "noise" in w.message]
    assert (
        "b → d (371 kali), d → f (359 kali), c → e (358 kali), a → c (192 kali)."
        in noise.message
    )
    assert "(a → b, 29.807 kali)" in noise.message

    # Hanya jalur noise yang ditandai, bukan bagian jalur utama.
    labels = {p.id: p.label for p in result.petri_net.places}
    marked = [labels[p] for p in noise.related.places]
    assert {"p(a→c)", "p(b→d)", "p(c→e)"} < set(marked)
    assert not {"p(a→b)", "p(b→c)", "p(c→d)"} & set(marked)
    assert noise.related.transitions == ["tau_d_f"]
    frequencies = {a.id: a.frequency for a in result.petri_net.arcs}
    # 362 = 359 kali d → f ditambah 3 case yang berakhir di d.
    assert {frequencies[a] for a in noise.related.arcs} == {371, 362, 359, 358, 192}


@needs_real_dataset
def test_real_dataset_noise_arc_passes_without_frequency_filter(real_log):
    result = mine(real_log.variants, min_frequency=1, dependency_threshold=0.9)
    noise_arc = ("First Notification of Loss (FNOL)", "Claim Decision")
    frequency, value, status, _ = selection(result)[noise_arc]
    assert (frequency, value, status) == (192, "0,995", "diterima")
    example = step(result, "dependency").blocks[2].content
    assert "(192 − 0) / (192 + 0 + 1)" in example


@needs_real_dataset
@pytest.mark.parametrize("params", [{}, {"min_frequency": 1}])
def test_real_dataset_fitness(real_log, params):
    m = real_log.mapping
    columns = (m.case_col, m.activity_col, m.timestamp_col)
    scores = fitness(mine(real_log.variants, **params), real_log.df, *columns)
    assert scores["log_fitness"] >= 0.95
    assert scores["average_trace_fitness"] >= 0.95


# --- Endpoint dan cache ----------------------------------------------------------------------

CSV = "case_id,activity,timestamp\n1,A,2024-01-01\n1,B,2024-01-02\n"


@pytest.fixture
def url(upload):
    return f"/api/datasets/{upload(CSV).json()['dataset_id']}/mine/heuristic"


def test_endpoint_returns_used_parameters(client, url):
    body = client.get(url, params={"min_frequency_pct": 50}).json()
    assert body["algorithm"] == "heuristic"
    assert body["parameters"] == {
        "dependency_threshold": 0.9,
        "min_frequency_pct": 50,
        "min_frequency": 1,
        "relative_to_best": 0.05,
        "loop1_threshold": 0.9,
        "loop2_threshold": 0.9,
        "and_threshold": 0.1,
        "all_tasks_connected": True,
    }


@pytest.mark.parametrize(
    "name, value, message",
    [
        ("dependency_threshold", "1.5", "maksimal 1"),
        ("dependency_threshold", "-0.1", "minimal 0"),
        ("dependency_threshold", "nan", "harus berupa angka"),
        ("min_frequency_pct", "101", "maksimal 100"),
        ("min_frequency", "-1", "minimal 0"),
        ("min_frequency", "2.5", "bilangan bulat"),
        ("relative_to_best", "abc", "harus berupa angka"),
        ("loop1_threshold", "2", "maksimal 1"),
        ("loop2_threshold", "2", "maksimal 1"),
        ("and_threshold", "2", "maksimal 1"),
        ("all_tasks_connected", "mungkin", "true atau false"),
        ("dependensi", "1", "tidak dikenal"),
    ],
)
def test_invalid_parameters(client, url, name, value, message):
    response = client.get(url, params={name: value})
    assert response.status_code == 422
    (error,) = response.json()["errors"]
    assert name in error and message in error


def test_endpoint_caches_per_parameter_combination(client, url, monkeypatch):
    calls = []

    def counting_miner(variants, parameters):
        calls.append(parameters)
        return mine_heuristic(variants, parameters)

    monkeypatch.setattr(routes, "mine_heuristic", counting_miner)
    first = client.get(url, params={"and_threshold": 0.2})
    again = client.get(url, params={"and_threshold": 0.2})
    assert first.status_code == 200, first.text
    assert again.json() == first.json()
    assert len(calls) == 1
    client.get(url, params={"and_threshold": 0.3})
    assert len(calls) == 2


def test_cache_drops_least_recently_used():
    cache = ResultCache(max_entries=2)
    cache.put("a", "hasil a")
    cache.put("b", "hasil b")
    cache.get("a")
    cache.put("c", "hasil c")
    assert cache.get("b") is None
    assert (cache.get("a"), cache.get("c")) == ("hasil a", "hasil c")


def test_endpoint_unknown_dataset(client):
    response = client.get("/api/datasets/tidak-ada/mine/heuristic")
    assert response.status_code == 404
    assert "tidak ada di memori" in response.json()["detail"]
