"""Kartu rumus: rumus per bagian, cara membacanya, dan contoh dari data."""

import re

import pytest

from app.core.steps import FormulaCard
from app.export.blocks import _notation_markup
from app.miners.alpha import mine_alpha
from app.miners.heuristic import HeuristicParameters, mine_heuristic
from tests.test_alpha import L1
from tests.test_heuristic import AND, REAL_DATASET, SELF_LOOP, SHORT_LOOP, XOR

LOGS = {"L1": L1, "XOR": XOR, "AND": AND, "self_loop": SELF_LOOP, "short_loop": SHORT_LOOP}
# Langkah tanpa rumus: ringkasan dan diagnostik.
WITHOUT_CARD = {"alpha": {"diagnostics", "stopped"}, "heuristic": {"petri_net", "stopped"}}


def results():
    for name, log in LOGS.items():
        yield f"alpha-{name}", mine_alpha(log)
        yield f"heuristic-{name}", mine_heuristic(log)
        loose = HeuristicParameters(
            dependency_threshold=0, min_frequency=0, all_tasks_connected=False
        )
        yield f"heuristic-longgar-{name}", mine_heuristic(log, loose)


RESULTS = dict(results())


def text_of(card: FormulaCard) -> str:
    return " ".join(
        text
        for part in card.parts
        for text in (part.expression, part.reading, part.example or "")
    )


@pytest.mark.parametrize("name", RESULTS)
def test_every_formula_step_has_a_card(name):
    result = RESULTS[name]
    for step in result.steps:
        if step.id in WITHOUT_CARD[result.algorithm]:
            assert step.formula_card is None, step.id
            continue
        assert step.formula_card is not None, step.id
        assert step.formula_card.parts, step.id
        for part in step.formula_card.parts:
            assert part.expression and part.reading, step.id


def test_selection_and_graph_steps_now_have_formulas():
    steps = {s.id: s for s in RESULTS["heuristic-XOR"].steps}
    selection = steps["arc_selection"].formula_card
    assert [p.expression.split()[0] for p in selection.parts[1:]] == ["(1)", "(2)", "(3)"]
    assert "dependency_threshold" in text_of(selection)
    assert steps["dependency_graph"].formula_card.parts[0].expression.startswith("D = ")


@pytest.mark.parametrize("name", RESULTS)
def test_symbols_appear_in_their_formula(name):
    """Daftar simbol hanya berisi simbol yang benar-benar dipakai di kartu itu."""
    for step in RESULTS[name].steps:
        card = step.formula_card
        if card is None:
            continue
        text = text_of(card)
        assert len({s.symbol for s in card.symbols}) == len(card.symbols), step.id
        for symbol in card.symbols:
            for piece in re.split(r"[ ,]+", symbol.symbol):
                assert piece in text, (step.id, symbol.symbol)


@pytest.mark.parametrize("name", RESULTS)
def test_numbers_use_indonesian_format(name):
    for step in RESULTS[name].steps:
        if step.formula_card:
            examples = " ".join(p.example or "" for p in step.formula_card.parts)
            # Desimal memakai koma; titik hanya pemisah ribuan.
            assert not re.search(r"\b\d\.\d{1,2}\b|\b\d\.\d{4,}", examples), step.id


def test_alpha_examples_use_the_data():
    cards = {s.id: s.formula_card for s in RESULTS["alpha-L1"].steps}
    t_i = cards["activity_sets"].parts[1]
    assert t_i.expression == "T_I = { t | ∃σ ∈ L : t = first(σ) }"
    assert "semua 6 case dimulai dengan a" in t_i.example
    assert t_i.example.endswith("jadi T_I = { a }")
    # ({a},{b}) termuat di ({a},{b,e}), jadi dibuang dari Y_L.
    assert "termuat di ({a},{b,e})" in cards["y_l"].parts[0].example
    assert cards["arcs"].parts[0].example == "6 + 6 + 1 + 1 = 14 arc"
    assert cards["petri_net"].parts[0].example == "α(L) = (6 place, 5 transition, 14 arc)"


def test_alpha_parallel_example_warns_about_noise():
    log = [(("a", "b", "c"), 100), (("a", "c", "b"), 1)]
    card = next(s.formula_card for s in mine_alpha(log).steps if s.id == "footprint")
    assert "b > c terjadi 100 kali dan c > b terjadi 1 kali, jadi b || c" in card.parts[1].example
    assert "kemungkinan besar ini noise" in card.parts[1].example


def test_heuristic_examples_show_the_calculation():
    cards = {s.id: s.formula_card for s in RESULTS["heuristic-self_loop"].steps}
    loop = cards["loop1"]
    assert re.search(r"\|(\w)>\1\| = \d+, jadi (\w)⇒\2 = \d+ / \(\d+ \+ 1\)", loop.parts[0].example)
    assert re.search(r"jadi loop \w (diterima|ditolak)$", loop.parts[1].example)

    empty = {s.id: s.formula_card for s in RESULTS["heuristic-XOR"].steps}
    assert "tidak ada loop panjang 2" in empty["loop2"].parts[0].example
    assert empty["loop2"].parts[1].example is None


def test_gateway_example_names_the_result():
    cards = {s.id: s.formula_card for s in RESULTS["heuristic-AND"].steps}
    assert re.search(r"jadi AND$", cards["gateways"].parts[0].example)
    cards = {s.id: s.formula_card for s in RESULTS["heuristic-XOR"].steps}
    assert re.search(r"jadi XOR$", cards["gateways"].parts[0].example)


@pytest.mark.skipif(not REAL_DATASET.exists(), reason="dataset asli tidak tersedia")
def test_insurance_examples():
    from app.core.eventlog import build_event_log
    from app.core.validation import load_and_validate

    data = load_and_validate(REAL_DATASET.read_bytes(), REAL_DATASET.name)
    variants = build_event_log(data.df, data.mapping).variants
    alpha = {s.id: s.formula_card for s in mine_alpha(variants).steps}
    heuristic = {s.id: s.formula_card for s in mine_heuristic(variants).steps}

    assert alpha["activity_sets"].parts[1].example == (
        "semua 30.000 case dimulai dengan a (First Notification of Loss (FNOL)), "
        "jadi T_I = { a }"
    )
    assert "kemungkinan besar ini noise" in alpha["footprint"].parts[1].example
    assert heuristic["dependency"].parts[0].example == (
        "arc paling sering, a⇒b = (29.807 − 0) / (29.807 + 0 + 1) = "
        "29.807 / 29.808 ≈ 0,99997 ≈ 1,000"
    )
    assert heuristic["frequency"].parts[1].example.startswith("⌈ 2% × 30.000 ⌉ = 600")
    assert "b → d: 371 kali < 600" in heuristic["arc_selection"].parts[2].example


# --- Penulisan rumus di PDF --------------------------------------------------------

@pytest.mark.parametrize(
    "text, variables, expected",
    [
        ("T_I = { a }", False, "T<sub>I</sub> = { a }"),
        ("min_frequency dan loop1_threshold", True, "min_frequency dan loop1_threshold"),
        ("tᵢ₊₁", False, "t<sub>i+1</sub>"),
        (
            "a < b & T_L",
            True,
            '<font name="DejaVuSans-Oblique">a</font> &lt; '
            '<font name="DejaVuSans-Oblique">b</font> &amp; '
            '<font name="DejaVuSans-Oblique">T</font><sub>L</sub>',
        ),
        ("t = first(σ)", True, '<font name="DejaVuSans-Oblique">t</font> = first(σ)'),
    ],
)
def test_notation_markup(text, variables, expected):
    assert _notation_markup(text, variables) == expected
