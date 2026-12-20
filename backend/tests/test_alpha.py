import random
from itertools import chain, combinations
from pathlib import Path

import pandas as pd
import pm4py
import pytest
from pydantic import ValidationError

from app.api import routes
from app.core.aliases import build_aliases
from app.core.eventlog import build_event_log
from app.core.log_facts import collect_facts
from app.core.steps import Highlight, MinerResult, Step, TableBlock
from app.core.validation import load_and_validate
from app.miners import alpha
from app.miners.alpha import build_footprint, find_pairs, mine_alpha

REAL_DATASET = Path(__file__).parent.parent / "data" / "Insurance_claims_event_log.csv"
needs_real_dataset = pytest.mark.skipif(
    not REAL_DATASET.exists(), reason="dataset asli tidak tersedia"
)

STEP_IDS = [
    "event_log", "activity_sets", "directly_follows", "footprint", "x_l",
    "y_l", "places", "arcs", "petri_net", "diagnostics",
]

L1 = [(tuple("abcd"), 3), (tuple("acbd"), 2), (tuple("aed"), 1)]
SEQUENTIAL = [(tuple("abc"), 5)]
SELF_LOOP = [(tuple("abbc"), 5)]
SHORT_LOOP = [(tuple("abcbd"), 5)]
NOISY = [(tuple("abcd"), 100), (tuple("acbd"), 1)]
TOO_MANY_PAIRS = [(("mulai", f"tugas{i}"), 1) for i in range(14)]
TOO_MANY_ACTIVITIES = [(tuple(f"tugas{i}" for i in range(31)), 1)]


def messages(result: MinerResult) -> list[str]:
    return [warning.message for warning in result.warnings]


def kinds(result: MinerResult) -> list[str]:
    return [warning.kind for warning in result.warnings]


def related_to(result: MinerResult, text: str) -> Highlight:
    return next(w.related for w in result.warnings if text in w.message)


def step(result: MinerResult, step_id: str) -> Step:
    return next(s for s in result.steps if s.id == step_id)


def set_value(result: MinerResult, step_id: str, label: str) -> list[str]:
    sets = next(b for b in step(result, step_id).blocks if b.type == "sets")
    return next(item.value for item in sets.items if item.label == label)


def footprint_of(result: MinerResult) -> dict[tuple[str, str], str]:
    table = step(result, "footprint").blocks[0]
    return {
        (row[0], column): cell
        for row in table.rows
        for column, cell in zip(table.columns[1:], row[1:])
    }


def place_pairs(result: MinerResult) -> set:
    """Place sebagai pasangan (nama transition input, nama transition output)."""
    net = result.petri_net
    names = {t.id: t.label for t in net.transitions}
    return {
        (
            frozenset(names[a.source] for a in net.arcs if a.target == p.id),
            frozenset(names[a.target] for a in net.arcs if a.source == p.id),
        )
        for p in net.places
    }


# --- Alias -------------------------------------------------------------------

def test_aliases_follow_most_frequent_variant():
    variants = [(("Z", "Y"), 5), (("A", "Z"), 1)]
    assert build_aliases(variants) == {"Z": "a", "Y": "b", "A": "c"}


def test_aliases_beyond_26_activities():
    names = tuple(str(i) for i in range(26 + 26 * 26 + 1))
    aliases = list(build_aliases([(names, 1)]).values())
    assert aliases[25:28] == ["z", "aa", "ab"]
    assert aliases[26 + 26 * 26 - 1 :] == ["zz", "aaa"]


# --- Log contoh ----------------------------------------------------------------

def test_l1():
    result = mine_alpha(L1)
    # Pada L1, e baru muncul di varian ketiga, sehingga aliasnya tetap "e".
    assert result.aliases == {x: x for x in "abcde"}
    assert [s.id for s in result.steps] == STEP_IDS
    assert "⟨a,b,c,d⟩ × 3 " in result.steps[0].explanation
    assert result.steps[0].blocks[0].rows == [
        ["⟨a,b,c,d⟩", 3, "50,00%"],
        ["⟨a,c,b,d⟩", 2, "33,33%"],
        ["⟨a,e,d⟩", 1, "16,67%"],
    ]
    assert [p.label for p in result.petri_net.places] == [
        "i_L", "p({a},{b,e})", "p({a},{c,e})", "p({b,e},{d})", "p({c,e},{d})", "o_L",
    ]
    assert set_value(result, "activity_sets", "T_I") == ["a"]
    assert set_value(result, "activity_sets", "T_O") == ["d"]

    footprint = footprint_of(result)
    assert footprint["b", "c"] == footprint["c", "b"] == "||"
    assert footprint["a", "b"] == "→"
    assert footprint["b", "a"] == "←"
    assert footprint["b", "e"] == footprint["a", "a"] == "#"

    assert set(set_value(result, "y_l", "Y_L")) == {
        "({a},{b,e})", "({a},{c,e})", "({b,e},{d})", "({c,e},{d})",
    }
    assert len(set_value(result, "x_l", "X_L")) == 10
    assert len(result.petri_net.places) == 6
    assert len(result.petri_net.arcs) == 14
    assert result.warnings == []


def test_l1_rejected_candidates_and_coverage():
    result = mine_alpha(L1)
    rejected = dict(step(result, "x_l").blocks[1].rows)
    assert rejected["({b},{c})"].startswith("b || c")
    assert rejected["({a},{b,c})"].startswith("b || c")

    covered_by = dict(step(result, "y_l").blocks[1].rows)
    assert covered_by["({a},{b})"] == "({a},{b,e})"
    assert covered_by["({a},{e})"] == "({a},{b,e}), ({a},{c,e})"


def test_rare_variant_is_not_shown_as_zero_percent():
    result = mine_alpha([(tuple("ab"), 29_999), (tuple("ba"), 1)])
    rows = step(result, "event_log").blocks[0].rows
    assert [row[-1] for row in rows] == ["100,00%", "<0,01%"]


def test_sequential_log():
    result = mine_alpha(SEQUENTIAL)
    assert set_value(result, "y_l", "Y_L") == ["({a},{b})", "({b},{c})"]
    assert [p.type for p in result.petri_net.places] == [
        "source", "normal", "normal", "sink",
    ]
    assert result.warnings == []


def test_self_loop_warning():
    result = mine_alpha(SELF_LOOP)
    assert any("Self-loop" in w and "b" in w for w in messages(result))
    assert any("tanpa place input: b" in w for w in messages(result))
    assert footprint_of(result)["b", "b"] == "||"
    assert result.petri_net.places[1:-1] == []


def test_short_loop_warning():
    warnings = messages(mine_alpha(SHORT_LOOP))
    assert any("Loop panjang 2" in w and "⟨b,c,b⟩" in w for w in warnings)


def test_noise_warning_only_for_lopsided_parallel_pairs():
    noisy = [w for w in messages(mine_alpha(NOISY)) if "noise" in w]
    assert len(noisy) == 1
    assert "b || c" in noisy[0] and "c || b" not in noisy[0]
    assert alpha.LOPSIDED in noisy[0] and alpha.BOTH_RARE not in noisy[0]

    balanced = mine_alpha([(tuple("abcd"), 100), (tuple("acbd"), 50)])
    assert balanced.warnings == []


def test_noise_threshold_is_exclusive():
    at_threshold = mine_alpha([(tuple("abcd"), 100), (tuple("acbd"), 5)])
    assert at_threshold.warnings == []


def noise_rows(result: MinerResult) -> list[list]:
    return [
        row
        for block in step(result, "diagnostics").blocks
        if block.type == "table" and "noise" in block.caption
        for row in block.rows
    ]


def test_noise_when_both_directions_are_rare():
    # b > c 3 kali dan c > b 2 kali: seimbang, tetapi hanya 5 dari 1.000 case.
    result = mine_alpha([(tuple("ad"), 995), (tuple("abcd"), 3), (tuple("acbd"), 2)])
    b, c = (
        next(t.alias for t in result.petri_net.transitions if t.label == name)
        for name in "bc"
    )
    assert noise_rows(result) == [
        [f"{b} || {c}", f"{b} > {c}: 3", f"{c} > {b}: 2", "66,67%", alpha.BOTH_RARE]
    ]
    warning = next(w for w in messages(result) if "noise" in w)
    assert f"{b} || {c} ({alpha.BOTH_RARE})" in warning
    assert alpha.LOPSIDED not in warning


def test_both_rare_threshold_is_exclusive():
    # Total kedua arah 10 dari 1.000 case = tepat 1%.
    result = mine_alpha([(tuple("ad"), 990), (tuple("abcd"), 5), (tuple("acbd"), 5)])
    assert noise_rows(result) == []


def test_noise_can_have_both_reasons():
    result = mine_alpha(
        [(tuple("ad"), 9_960), (tuple("abcd"), 39), (tuple("acbd"), 1)]
    )
    assert noise_rows(result)[0][-1] == f"{alpha.LOPSIDED}; {alpha.BOTH_RARE}"


def test_loops_are_not_structural_by_themselves():
    by_title = {
        w.message.split(" terdeteksi")[0]: w.kind
        for variants in (SELF_LOOP, SHORT_LOOP)
        for w in mine_alpha(variants).warnings
    }
    assert by_title["Self-loop"] == by_title["Loop panjang 2"] == "other"


def test_rare_self_loop_is_not_reported_as_noise_pair():
    result = mine_alpha([(tuple("abc"), 999), (tuple("abbc"), 1)])
    assert noise_rows(result) == []
    assert any("Self-loop" in w for w in messages(result))


# --- Batas pengaman ----------------------------------------------------------------

@pytest.mark.parametrize(
    "variants, message",
    [(TOO_MANY_PAIRS, "5.000 pasangan"), (TOO_MANY_ACTIVITIES, "31 aktivitas")],
)
def test_safety_limits_stop_with_warning(variants, message):
    result = mine_alpha(variants)
    assert len(result.warnings) == 1
    (text,) = messages(result)
    assert "dihentikan" in text and message in text
    assert kinds(result) == ["other"]
    assert result.steps[-1].id == "stopped"
    assert result.petri_net.places == []
    assert result.stats["stopped_early"] is True
    assert result.stats["execution_time_ms"] < 10_000


def test_rejected_examples_are_capped():
    # Semua urutan dua aktivitas pernah terjadi, jadi semua pasangan ||.
    variants = [((x, y), 1) for x in "abcdefghij" for y in "abcdefghij" if x != y]
    table = step(mine_alpha(variants), "x_l").blocks[1]
    assert len(table.rows) == alpha.MAX_REJECTED_EXAMPLES


# --- Kebenaran X_L dan Y_L ----------------------------------------------------------

def nonempty_subsets(items):
    return [
        frozenset(c)
        for c in chain.from_iterable(
            combinations(items, size) for size in range(1, len(items) + 1)
        )
    ]


@pytest.mark.parametrize("seed", range(40))
def test_pairs_match_brute_force(seed):
    """Bandingkan pencarian bertahap dengan definisi X_L dan Y_L apa adanya."""
    rng = random.Random(seed)
    traces = [
        (tuple(rng.choices("abcdef", k=rng.randint(1, 5))), 1)
        for _ in range(rng.randint(1, 6))
    ]
    facts = collect_facts(traces)
    fp = build_footprint(facts.activities, facts.follows)
    independent = [
        s for s in nonempty_subsets(facts.activities)
        if all(fp[x, y] == "#" for x in s for y in s)
    ]
    x_l = {
        (left, right)
        for left in independent
        for right in independent
        if all(fp[a, b] == "→" for a in left for b in right)
    }
    y_l = {
        p for p in x_l
        if not any(p != q and p[0] <= q[0] and p[1] <= q[1] for q in x_l)
    }
    search = find_pairs(facts.activities, fp)
    assert set(search.pairs) == x_l
    assert set(search.maximal) == y_l
    assert not set(search.rejected) & x_l


# --- Format step -------------------------------------------------------------------

@pytest.mark.parametrize(
    "variants",
    [L1, SEQUENTIAL, SELF_LOOP, SHORT_LOOP, NOISY, TOO_MANY_PAIRS, TOO_MANY_ACTIVITIES],
)
def test_steps_are_valid(variants):
    result = mine_alpha(variants)
    # Bolak-balik lewat JSON memastikan bentuknya persis seperti di steps.py.
    assert MinerResult.model_validate_json(result.model_dump_json()) == result

    net = result.petri_net
    ids = {
        "places": {p.id for p in net.places},
        "transitions": {t.id for t in net.transitions},
        "arcs": {a.id for a in net.arcs},
    }
    assert all(s.title and s.explanation for s in result.steps)
    highlights = [s.highlight for s in result.steps]
    for highlight in highlights + [w.related for w in result.warnings]:
        for kind, known in ids.items():
            assert set(getattr(highlight, kind)) <= known
    if not result.stats["stopped_early"]:
        assert set(step(result, "places").highlight.places) == ids["places"]
        assert set(step(result, "arcs").highlight.arcs) == ids["arcs"]


def test_malformed_tables_are_refused():
    with pytest.raises(ValidationError):
        TableBlock(caption="x", columns=["a", "b"], rows=[["hanya satu"]])
    with pytest.raises(ValidationError):
        TableBlock(caption="x", columns=["a"], rows=[["1"]], cell_styles=[])


# --- Verifikasi silang dengan pm4py ---------------------------------------------------

def pm4py_place_pairs(df, case_col, activity_col, timestamp_col) -> set:
    net, _, _ = pm4py.discover_petri_net_alpha(
        df,
        activity_key=activity_col,
        timestamp_key=timestamp_col,
        case_id_key=case_col,
    )
    return {
        (
            frozenset(arc.source.label for arc in place.in_arcs),
            frozenset(arc.target.label for arc in place.out_arcs),
        )
        for place in net.places
    }


def test_l1_matches_pm4py():
    rows = []
    for trace, count in L1:
        for _ in range(count):
            case_id = f"case{len(rows)}"
            rows += [
                (case_id, activity, pd.Timestamp("2024-01-01") + pd.Timedelta(hours=i))
                for i, activity in enumerate(trace)
            ]
    df = pd.DataFrame(rows, columns=["case", "activity", "time"])
    expected = pm4py_place_pairs(df, "case", "activity", "time")
    assert place_pairs(mine_alpha(L1)) == expected


@pytest.fixture(scope="module")
def real_log():
    data = load_and_validate(REAL_DATASET.read_bytes(), REAL_DATASET.name)
    return build_event_log(data.df, data.mapping)


@needs_real_dataset
def test_real_dataset_matches_pm4py(real_log):
    m = real_log.mapping
    expected = pm4py_place_pairs(
        real_log.df, m.case_col, m.activity_col, m.timestamp_col
    )
    assert place_pairs(mine_alpha(real_log.variants)) == expected


@needs_real_dataset
def test_real_dataset_reports_noise(real_log):
    result = mine_alpha(real_log.variants)
    assert result.aliases["a"] == "First Notification of Loss (FNOL)"
    assert kinds(result) == ["structural", "structural", "noise"]
    assert related_to(result, "tanpa place input") == Highlight(transitions=["t_e"])
    assert related_to(result, "tanpa place output") == Highlight(transitions=["t_b"])
    assert related_to(result, "noise").transitions == ["t_b", "t_c", "t_d", "t_e", "t_f"]
    reasons = {row[0]: row[-1] for row in noise_rows(result)}
    assert reasons.pop("b || e") == alpha.BOTH_RARE
    assert set(reasons) == {
        "b || c", "b || d", "c || d", "c || e", "d || e", "d || f", "e || f",
    }
    assert set(reasons.values()) == {alpha.LOPSIDED}


# --- Endpoint ------------------------------------------------------------------------

CSV = "case_id,activity,timestamp\n1,A,2024-01-01\n1,B,2024-01-02\n"


def test_endpoint_result_is_cached(client, upload, monkeypatch):
    calls = []

    def counting_miner(variants):
        calls.append(variants)
        return mine_alpha(variants)

    monkeypatch.setattr(routes, "mine_alpha", counting_miner)
    first_id, second_id = (upload(CSV).json()["dataset_id"] for _ in range(2))

    first = client.get(f"/api/datasets/{first_id}/mine/alpha")
    again = client.get(f"/api/datasets/{first_id}/mine/alpha")
    assert first.status_code == 200, first.text
    assert first.json()["algorithm"] == "alpha"
    assert again.json() == first.json()
    assert len(calls) == 1

    client.get(f"/api/datasets/{second_id}/mine/alpha")
    assert len(calls) == 2


def test_endpoint_unknown_dataset(client):
    response = client.get("/api/datasets/tidak-ada/mine/alpha")
    assert response.status_code == 404
    assert "tidak ada di memori" in response.json()["detail"]
