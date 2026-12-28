"""Heuristic Miner (Weijters dkk., 2006), ditulis sendiri langkah demi langkah.

Bagian pertama file ini berisi algoritmanya, bagian kedua mengubah setiap hasil
antara menjadi `Step` yang bisa dibaca pengguna.
"""

import math
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field, replace
from itertools import combinations
from time import perf_counter

from pydantic import BaseModel, ConfigDict, Field

from app.core.aliases import alias_key, ordered
from app.core.eventlog import Trace
from app.core.log_facts import LogFacts, encode_log
from app.core.petri_net import (
    Arc,
    PetriNet,
    Place,
    Transition,
    make_arc,
    transition_id,
)
from app.core.steps import (
    DependencyArc,
    FormulaCard,
    FormulaPart,
    approx,
    formula_card,
    listing,
    set_text,
    Highlight,
    MinerResult,
    MinerWarning,
    RemovedSilent,
    Reveal,
    Step,
    full_reveal,
    TextBlock,
    WarningKind,
    decimal,
    integer,
    limited,
    percent,
    sets,
    table,
)

# Batas pengaman: matriks dan analisis split/join tumbuh kuadratik ke atas.
MAX_ACTIVITIES = 100

# Arc yang diterima tetapi lebih jarang dari ini, dibanding arc terkuat,
# dilaporkan sebagai kemungkinan noise.
RARE_ARC_RATIO = 0.05

Link = tuple[str, str]  # arc a → b pada dependency graph


class HeuristicParameters(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)

    dependency_threshold: float = Field(0.9, ge=0, le=1)
    # Persen dari jumlah case. None bila ditimpa oleh min_frequency.
    min_frequency_pct: float | None = Field(2.0, ge=0, le=100)
    min_frequency: int | None = Field(None, ge=0)
    relative_to_best: float = Field(0.05, ge=0, le=1)
    loop1_threshold: float = Field(0.9, ge=0, le=1)
    loop2_threshold: float = Field(0.9, ge=0, le=1)
    and_threshold: float = Field(0.1, ge=0, le=1)
    all_tasks_connected: bool = True

    def resolve(self, num_cases: int) -> "HeuristicParameters":
        """Isi min_frequency absolut, sehingga semua nilai siap dipakai."""
        if self.min_frequency is not None:
            return self.model_copy(update={"min_frequency_pct": None})
        # round() menahan galat float supaya 300,0000001 tidak naik menjadi 301.
        absolute = math.ceil(round(self.min_frequency_pct / 100 * num_cases, 6))
        return self.model_copy(update={"min_frequency": absolute})


class HeuristicResult(MinerResult):
    parameters: HeuristicParameters


# --------------------------------------------------------------------------
# Algoritma: dependency graph
# --------------------------------------------------------------------------

def dependency(follows: Counter[Link], a: str, b: str) -> float:
    """a⇒b; untuk a = b memakai rumus loop panjang 1."""
    forward, backward = follows[a, b], follows[b, a]
    if a == b:
        return forward / (forward + 1)
    return (forward - backward) / (forward + backward + 1)


def loop2_dependency(short_loops: Counter[Link], a: str, b: str) -> float:
    total = short_loops[a, b] + short_loops[b, a]
    return total / (total + 1)


ACCEPTED, REJECTED, FORCED = "accepted", "rejected", "forced"


@dataclass(frozen=True)
class ArcDecision:
    link: Link
    frequency: int
    dependency: float
    status: str  # ACCEPTED, REJECTED, atau FORCED
    note: str = ""  # alasan ditolak, atau jenis loop bila diterima karena loop


@dataclass(frozen=True)
class Notice:
    """Peringatan yang ditulis sebelum petri net, dan id elemennya, terbentuk."""

    kind: WarningKind
    message: str
    activities: list[str] = field(default_factory=list)
    links: list[Link] = field(default_factory=list)


@dataclass(frozen=True)
class DependencyGraph:
    starts: set[str]
    ends: set[str]
    decisions: list[ArcDecision]  # terurut dari frekuensi tertinggi
    links: list[Link]  # arc yang diterima atau dipaksa
    notices: list[Notice]


def build_dependency_graph(
    facts: LogFacts, params: HeuristicParameters, names: dict[str, str]
) -> DependencyGraph:
    notices: list[Notice] = []
    starts = _boundary(facts.starts, params, "awal", names, notices)
    ends = _boundary(facts.ends, params, "akhir", names, notices)

    decisions = _apply_thresholds(facts, params)
    if params.all_tasks_connected:
        forced = _force_connections(facts, decisions, starts, ends)
        for link in forced:
            old = decisions[link]
            decisions[link] = ArcDecision(
                link, old.frequency, old.dependency, FORCED, old.note
            )
        if forced:
            message = (
                "Arc dipaksa masuk oleh all-tasks-connected: "
                f"{', '.join(limited(f'{a} → {b}' for a, b in forced))}. Arc ini "
                "tidak lolos threshold dan ditambahkan hanya supaya semua aktivitas "
                "terhubung, jadi buktinya di event log lemah."
            )
            notices.append(Notice("other", message, links=forced))

    links = [link for link, d in decisions.items() if d.status != REJECTED]
    connected = _reachable(starts, links) & _reachable(ends, _reverse(links))
    if params.all_tasks_connected:
        _add_missing_boundaries(facts, links, starts, ends, names, notices)
        connected = _reachable(starts, links) & _reachable(ends, _reverse(links))
    lost = [a for a in facts.activities if a not in connected]
    if lost:
        hint = (
            ""
            if params.all_tasks_connected
            else " Aktifkan all_tasks_connected untuk menghubungkannya."
        )
        message = (
            f"Aktivitas terputus: {_named(lost, names)}. Aktivitas ini tidak berada "
            "di jalur dari awal sampai akhir proses, sehingga perilakunya di petri "
            f"net tidak bisa dipercaya.{hint}"
        )
        notices.append(Notice("structural", message, activities=lost))

    strongest = max(links, key=lambda link: decisions[link].frequency, default=None)
    rare = [
        d for d in decisions.values()
        if d.status == ACCEPTED
        and d.frequency < RARE_ARC_RATIO * decisions[strongest].frequency
    ]
    if rare:
        rare.sort(key=lambda d: (-d.frequency, _link_key(d.link)))
        listing = ", ".join(
            limited(f"{d.link[0]} → {d.link[1]} ({integer(d.frequency)} kali)" for d in rare)
        )
        a, b = strongest
        message = (
            f"Kemungkinan noise lolos seleksi: {listing}. Frekuensinya kurang dari "
            f"{RARE_ARC_RATIO:.0%} arc terkuat ({a} → {b}, "
            f"{integer(decisions[strongest].frequency)} kali), tetapi dependency-nya "
            "tetap tinggi karena arah sebaliknya jauh lebih jarang lagi. Naikkan "
            "frekuensi minimal untuk menyaringnya."
        )
        notices.append(Notice("noise", message, links=[d.link for d in rare]))

    ranked = sorted(decisions.values(), key=lambda d: (-d.frequency, _link_key(d.link)))
    return DependencyGraph(
        starts, ends, ranked, sorted(links, key=_link_key), notices
    )


def _boundary(
    counts: Counter[str],
    params: HeuristicParameters,
    side: str,
    names: dict[str, str],
    notices: list[Notice],
) -> set[str]:
    """Aktivitas awal/akhir yang cukup sering untuk dipercaya."""
    chosen = {a for a, count in counts.items() if count >= params.min_frequency}
    if chosen:
        return chosen
    best = min(counts, key=lambda a: (-counts[a], alias_key(a)))
    message = (
        f"Tidak ada aktivitas {side} yang mencapai min_frequency "
        f"({integer(params.min_frequency)}). Dipakai yang paling sering: {best} "
        f"({names[best]}), {integer(counts[best])} case."
    )
    notices.append(Notice("other", message, activities=[best]))
    return {best}


def _apply_thresholds(
    facts: LogFacts, params: HeuristicParameters
) -> dict[Link, ArcDecision]:
    follows, min_frequency = facts.follows, params.min_frequency
    values = {link: dependency(follows, *link) for link in follows}

    # Pembanding hanya arc yang cukup sering; kalau tidak, arc noise dengan
    # dependency tinggi bisa menyingkirkan arc utama.
    best_from: dict[str, float] = {}
    best_into: dict[str, float] = {}
    for (a, b), value in values.items():
        if a != b and follows[a, b] >= min_frequency:
            best_from[a] = max(value, best_from.get(a, value))
            best_into[b] = max(value, best_into.get(b, value))

    decisions: dict[Link, ArcDecision] = {}
    for (a, b), value in values.items():
        if value <= 0:
            continue  # bukan kandidat
        frequency = follows[a, b]
        name = "loop1_threshold" if a == b else "dependency_threshold"
        limit = getattr(params, name)
        reasons = []
        if value < limit:
            reasons.append(f"di bawah {name} ({_short(limit)})")
        if frequency < min_frequency:
            reasons.append(f"di bawah min_frequency ({integer(min_frequency)})")
        elif a != b:
            gap = min(best_from[a], best_into[b])
            # Cukup dekat dengan arc terbaik dari a ATAU arc terbaik menuju b.
            if gap - value > params.relative_to_best:
                reasons.append(
                    f"di luar relative_to_best ({_short(params.relative_to_best)})"
                )
        status = REJECTED if reasons else ACCEPTED
        note = "; ".join(reasons) or ("loop panjang 1" if a == b else "")
        decisions[a, b] = ArcDecision((a, b), frequency, value, status, note)

    for a, b in find_loop2_pairs(facts, params):
        for link in ((a, b), (b, a)):
            if link not in decisions or decisions[link].status == REJECTED:
                decisions[link] = ArcDecision(
                    link, follows[link], values[link], ACCEPTED, "loop panjang 2"
                )
    return decisions


def find_loop2_pairs(facts: LogFacts, params: HeuristicParameters) -> list[Link]:
    return [
        (a, b)
        for a, b in _loop2_candidates(facts)
        if loop2_dependency(facts.short_loops, a, b) >= params.loop2_threshold
        and _loop2_count(facts, a, b) >= params.min_frequency
    ]


def _loop2_candidates(facts: LogFacts) -> list[Link]:
    pairs = {tuple(ordered(pair)) for pair in facts.short_loops}
    return sorted(pairs, key=_link_key)


def _loop2_count(facts: LogFacts, a: str, b: str) -> int:
    return facts.short_loops[a, b] + facts.short_loops[b, a]


def _force_connections(
    facts: LogFacts,
    decisions: dict[Link, ArcDecision],
    starts: set[str],
    ends: set[str],
) -> list[Link]:
    """Arc terbaik untuk aktivitas yang belum terhubung ke awal atau akhir."""
    candidates = {link: d for link, d in decisions.items() if link[0] != link[1]}
    accepted = [link for link, d in candidates.items() if d.status == ACCEPTED]

    def rank(link: Link) -> tuple[float, int]:
        decision = candidates[link]
        return decision.dependency, decision.frequency

    incoming = _best_links(facts.activities, starts, accepted, list(candidates), rank)
    accepted += incoming
    outgoing = _best_links(
        facts.activities,
        ends,
        _reverse(accepted),
        _reverse(candidates),
        lambda link: rank((link[1], link[0])),
    )
    return sorted({*incoming, *_reverse(outgoing)}, key=_link_key)


def _best_links(
    activities: list[str],
    roots: set[str],
    accepted: list[Link],
    candidates: list[Link],
    rank: Callable[[Link], tuple],
) -> list[Link]:
    """Arc tambahan supaya setiap aktivitas terjangkau dari `roots`."""
    has_input = {b for _, b in accepted}
    added = []
    for activity in activities:
        options = [link for link in candidates if link[1] == activity]
        if activity not in roots and activity not in has_input and options:
            added.append(max(options, key=rank))
    # Yang masih terisolasi, misalnya sepasang aktivitas yang hanya saling
    # terhubung, disambungkan lewat arc terbaik dari bagian yang terjangkau.
    while True:
        reached = _reachable(roots, [*accepted, *added])
        frontier = [(a, b) for a, b in candidates if a in reached and b not in reached]
        if not frontier:
            return added
        added.append(max(frontier, key=rank))


def _add_missing_boundaries(
    facts: LogFacts,
    links: list[Link],
    starts: set[str],
    ends: set[str],
    names: dict[str, str],
    notices: list[Notice],
) -> None:
    """Hubungkan ke source/sink aktivitas yang tidak punya arc untuk dipaksa."""
    for side, boundary, counts, direction in (
        ("awal", starts, facts.starts, links),
        ("akhir", ends, facts.ends, _reverse(links)),
    ):
        added = []
        for activity in facts.activities:
            if counts[activity] and activity not in _reachable(boundary, direction):
                boundary.add(activity)
                added.append(activity)
        if added:
            message = (
                f"Dijadikan aktivitas {side} walau di bawah min_frequency: "
                f"{_named(added, names)}. Tanpa ini aktivitasnya terputus dari model."
            )
            notices.append(Notice("other", message, activities=added))


def _reachable(roots: Iterable[str], links: Iterable[Link]) -> set[str]:
    neighbours: dict[str, list[str]] = {}
    for a, b in links:
        neighbours.setdefault(a, []).append(b)
    reached, stack = set(roots), list(roots)
    while stack:
        for b in neighbours.get(stack.pop(), []):
            if b not in reached:
                reached.add(b)
                stack.append(b)
    return reached


def _reverse(links: Iterable[Link]) -> list[Link]:
    return [(b, a) for a, b in links]


# --------------------------------------------------------------------------
# Algoritma: split dan join
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class Measure:
    first: str
    second: str
    between: tuple[int, int]  # |b>c|, |c>b|
    beside: tuple[int, int]  # split: |a>b|, |a>c|; join: |b>a|, |c>a|
    value: float
    is_and: bool


@dataclass(frozen=True)
class Side:
    """Semua tetangga satu aktivitas pada satu sisi (keluar atau masuk)."""

    activity: str
    kind: str  # "split" atau "join"
    measures: list[Measure]
    groups: list[frozenset[str]]  # anggota satu grup XOR, antar grup AND
    conflicts: list[Measure]  # pasangan AND yang terpaksa satu grup XOR


def analyse_side(
    facts: LogFacts, activity: str, neighbours: list[str], kind: str, threshold: float
) -> Side:
    follows = facts.follows
    measures = []
    for b, c in combinations(ordered(neighbours), 2):
        between = (follows[b, c], follows[c, b])
        if kind == "split":
            beside = (follows[activity, b], follows[activity, c])
        else:
            beside = (follows[b, activity], follows[c, activity])
        value = sum(between) / (sum(beside) + 1)
        measures.append(Measure(b, c, between, beside, value, value >= threshold))

    xor_links = [(m.first, m.second) for m in measures if not m.is_and]
    groups: list[frozenset[str]] = []
    for neighbour in ordered(neighbours):
        if not any(neighbour in group for group in groups):
            both_ways = xor_links + _reverse(xor_links)
            groups.append(frozenset(_reachable([neighbour], both_ways)))
    conflicts = [
        m for m in measures
        if m.is_and and any(m.first in g and m.second in g for g in groups)
    ]
    return Side(activity, kind, measures, groups, conflicts)


def _gateway_notices(sides: list[Side], links: list[Link]) -> list[Notice]:
    conflicts = [(side, m) for side in sides for m in side.conflicts]
    sequential = [
        (side, m)
        for side in sides
        for m in side.measures
        if m.is_and
        and ((m.first, m.second) in links or (m.second, m.first) in links)
    ]
    notices = []
    for found, title, explanation in (
        (
            conflicts,
            "Relasi AND/XOR tidak konsisten",
            "Pasangan ini dinilai AND, tetapi keduanya sama-sama XOR dengan "
            "aktivitas lain sehingga terpaksa masuk satu grup XOR. Model tidak "
            "mengizinkan keduanya terjadi bersamaan di titik itu, padahal log "
            "menunjukkan sebaliknya.",
        ),
        (
            sequential,
            "Dinilai AND padahal berurutan",
            "Rumus split/join hanya melihat seberapa sering dua aktivitas "
            "bersebelahan, jadi tidak bisa membedakan aktivitas paralel dari "
            "aktivitas berurutan yang kadang dilompati.",
        ),
    ):
        if found:
            listing = ", ".join(
                limited(
                    f"{m.first} dan {m.second} pada {side.kind} {side.activity}"
                    for side, m in found
                )
            )
            mentioned = {
                x for side, m in found for x in (side.activity, m.first, m.second)
            }
            notices.append(
                Notice(
                    "split_join",
                    f"{title}: {listing}. {explanation}",
                    activities=ordered(mentioned),
                )
            )
    return notices


# --------------------------------------------------------------------------
# Algoritma: konversi ke petri net
# --------------------------------------------------------------------------

SUBSCRIPTS = str.maketrans("0123456789", "₀₁₂₃₄₅₆₇₈₉")


@dataclass(frozen=True)
class Silent:
    id: str
    label: str
    frequency: int
    inputs: list[str]  # id place
    outputs: list[str]
    producer: str | None  # aktivitas asal; None bila dari source
    consumer: str | None  # aktivitas tujuan; None bila ke sink


@dataclass
class DraftNet:
    """Petri net sebelum disederhanakan. Place disimpan sebagai id -> label."""

    places: dict[str, str] = field(default_factory=dict)
    inputs: dict[str, list[str]] = field(default_factory=dict)  # aktivitas -> place
    outputs: dict[str, list[str]] = field(default_factory=dict)
    silents: list[Silent] = field(default_factory=list)

    def size(self) -> list[int]:
        arcs = sum(map(len, [*self.inputs.values(), *self.outputs.values()]))
        arcs += sum(len(s.inputs) + len(s.outputs) for s in self.silents)
        return [len(self.places), len(self.inputs), len(self.silents), arcs]


def draft_petri_net(
    facts: LogFacts, graph: DependencyGraph, sides: dict[tuple[str, str], Side]
) -> DraftNet:
    net = DraftNet(places={"source": "source"})
    place_of: dict[tuple[str, str, str], str] = {}  # (sisi, aktivitas, tetangga)

    def add_places(activity: str, kind: str, needed: bool) -> list[str]:
        groups = sides[activity, kind].groups
        if not groups and needed:
            groups = [frozenset()]  # hanya terhubung ke source, sink, atau loop
        direction = "out" if kind == "split" else "in"
        label = f"{direction}({activity})"
        ids = []
        for number, group in enumerate(groups, start=1):
            place_id = f"{direction}_{activity}_{number}"
            # Nomor hanya dipakai bila satu aktivitas punya beberapa grup AND.
            suffix = str(number).translate(SUBSCRIPTS) if len(groups) > 1 else ""
            net.places[place_id] = label + suffix
            for neighbour in group:
                place_of[kind, activity, neighbour] = place_id
            ids.append(place_id)
        return ids

    for a in facts.activities:
        looping = (a, a) in graph.links
        net.inputs[a] = add_places(a, "join", a in graph.starts or looping)
        net.outputs[a] = add_places(a, "split", a in graph.ends or looping)
    net.places["sink"] = "sink"

    def add_silent(key, label, frequency, inputs, outputs, producer, consumer) -> None:
        net.silents.append(
            Silent(
                f"tau_{key}",
                f"τ({label})",
                frequency,
                inputs,
                outputs,
                producer,
                consumer,
            )
        )

    for a in ordered(graph.starts):
        label, count = f"source,{a}", facts.starts[a]
        add_silent(f"start_{a}", label, count, ["source"], net.inputs[a], None, a)
    for a, b in graph.links:
        if a == b:
            # Mengulang a: ambil kembali semua token keluar, isi semua token masuk.
            inputs, outputs = net.outputs[a], net.inputs[a]
        else:
            inputs = [place_of["split", a, b]]
            outputs = [place_of["join", b, a]]
        count = facts.follows[a, b]
        add_silent(f"{a}_{b}", f"{a},{b}", count, inputs, outputs, a, b)
    for a in ordered(graph.ends):
        label, count = f"{a},sink", facts.ends[a]
        add_silent(f"{a}_end", label, count, net.outputs[a], ["sink"], a, None)
    return net


def simplify(net: DraftNet) -> tuple[DraftNet, dict[str, str]]:
    """Hapus τ yang hanya meneruskan token. Juga mengembalikan place pengganti.

    τ boleh dihapus bila ia satu-satunya konsumen place asal dan satu-satunya
    produsen place tujuan. Satu kali jalan cukup: place asal hanya dikonsumsi τ
    dan place tujuan hanya diisi τ, jadi penghapusan tidak saling memengaruhi.
    """
    consumers = Counter(p for s in net.silents for p in s.inputs)
    producers = Counter(p for s in net.silents for p in s.outputs)
    replaced: dict[str, str] = {}
    labels = dict(net.places)
    kept = []
    for silent in net.silents:
        if len(silent.inputs) == len(silent.outputs) == 1:
            origin, target = silent.inputs[0], silent.outputs[0]
            if consumers[origin] == producers[target] == 1:
                if target == "sink":
                    replaced[origin] = target
                else:
                    replaced[target] = origin
                    if origin != "source":
                        labels[origin] = f"p({silent.producer}→{silent.consumer})"
                continue
        kept.append(silent)

    def current(places: list[str]) -> list[str]:
        return [replaced.get(p, p) for p in places]

    simplified = DraftNet(
        places={p: label for p, label in labels.items() if p not in replaced},
        inputs={a: current(places) for a, places in net.inputs.items()},
        outputs={a: current(places) for a, places in net.outputs.items()},
        silents=[
            replace(s, inputs=current(s.inputs), outputs=current(s.outputs))
            for s in kept
        ],
    )
    return simplified, replaced


def finish_petri_net(
    net: DraftNet, facts: LogFacts, names: dict[str, str]
) -> tuple[PetriNet, dict[str, str]]:
    """Ubah ke format keluaran. Juga mengembalikan peta id draft -> id akhir."""
    inner = [p for p in net.places if p not in ("source", "sink")]
    final_id = {"source": "source", "sink": "sink"}
    final_id |= {p: f"p{number}" for number, p in enumerate(inner, start=1)}

    arcs: list[Arc] = []
    for a in facts.activities:
        arcs += [make_arc(final_id[p], transition_id(a)) for p in net.inputs[a]]
        arcs += [make_arc(transition_id(a), final_id[p]) for p in net.outputs[a]]
    for s in net.silents:
        arcs += [make_arc(final_id[p], s.id) for p in s.inputs]
        arcs += [make_arc(s.id, final_id[p]) for p in s.outputs]

    return (
        PetriNet(
            places=[
                Place(
                    id=final_id[p],
                    label=net.places[p],
                    type=p if p in ("source", "sink") else "normal",
                )
                for p in ["source", *inner, "sink"]
            ],
            transitions=[
                Transition(
                    id=transition_id(a),
                    alias=a,
                    label=names[a],
                    frequency=facts.frequency[a],
                )
                for a in facts.activities
            ]
            + [
                Transition(
                    id=s.id, alias="τ", label=s.label, frequency=s.frequency, silent=True
                )
                for s in net.silents
            ],
            arcs=arcs,
        ),
        final_id,
    )


def _annotate_arcs(
    net: PetriNet,
    draft: DraftNet,
    replaced: dict[str, str],
    final_id: dict[str, str],
    facts: LogFacts,
) -> None:
    """Isi frekuensi dan dependency arc dari setiap τ, termasuk yang dihapus."""
    frequency: Counter[Link] = Counter()
    strength: dict[Link, float] = {}
    for silent in draft.silents:
        origins = [final_id[replaced.get(p, p)] for p in silent.inputs]
        targets = [final_id[replaced.get(p, p)] for p in silent.outputs]
        a, b = silent.producer, silent.consumer
        pairs = [(p, silent.id) for p in origins] + [(silent.id, p) for p in targets]
        if a is not None:
            pairs += [(transition_id(a), p) for p in origins]
        if b is not None:
            pairs += [(p, transition_id(b)) for p in targets]
        for pair in pairs:
            frequency[pair] += silent.frequency
        if a is not None and b is not None:
            kept = origins != targets
            pair = (origins[0], silent.id if kept else transition_id(b))
            strength[pair] = dependency(facts.follows, a, b)

    for arc in net.arcs:
        arc.frequency = frequency[arc.source, arc.target]
        arc.dependency = strength.get((arc.source, arc.target))


# --------------------------------------------------------------------------
# Alur utama
# --------------------------------------------------------------------------

def mine_heuristic(
    variants: list[tuple[Trace, int]], params: HeuristicParameters | None = None
) -> HeuristicResult:
    """Jalankan Heuristic Miner pada varian (terurut dari yang paling sering)."""
    started = perf_counter()
    facts, names = encode_log(variants)
    params = (params or HeuristicParameters()).resolve(facts.num_cases)

    def result(steps, net, warnings, **stats) -> HeuristicResult:
        visible = sum(not t.silent for t in net.transitions)
        return HeuristicResult(
            algorithm="heuristic",
            aliases=names,
            parameters=params,
            steps=steps,
            petri_net=net,
            warnings=warnings,
            stats={
                "arcs_accepted": stats.get(ACCEPTED, 0),
                "arcs_rejected": stats.get(REJECTED, 0),
                "arcs_forced": stats.get(FORCED, 0),
                "num_places": len(net.places),
                "num_transitions": len(net.transitions),
                "num_transitions_visible": visible,
                "num_transitions_silent": len(net.transitions) - visible,
                "num_arcs": len(net.arcs),
                "stopped_early": not net.places,
                "execution_time_ms": round((perf_counter() - started) * 1000, 2),
            },
        )

    if len(facts.activities) > MAX_ACTIVITIES:
        message = (
            "Heuristic Miner dihentikan sebelum mulai. Event log memiliki "
            f"{integer(len(facts.activities))} aktivitas, melebihi batas pengaman "
            f"{MAX_ACTIVITIES} aktivitas. Periksa apakah kolom activity sudah "
            "dipilih dengan benar."
        )
        step = Step(id="stopped", title="Perhitungan dihentikan", explanation=message)
        return result([step], PetriNet(), [MinerWarning(message=message, kind="other")])

    graph = build_dependency_graph(facts, params, names)
    sides = {}
    for a in facts.activities:
        for kind, neighbours in (
            ("split", [y for x, y in graph.links if x == a and y != a]),
            ("join", [x for x, y in graph.links if y == a and x != a]),
        ):
            sides[a, kind] = analyse_side(
                facts, a, neighbours, kind, params.and_threshold
            )
    draft = draft_petri_net(facts, graph, sides)
    simplified, replaced = simplify(draft)
    net, final_id = finish_petri_net(simplified, facts, names)
    _annotate_arcs(net, draft, replaced, final_id, facts)
    elements = _link_elements(draft, replaced, final_id)
    graph_highlight = _to_highlight(
        {item: None for found in elements.values() for item in found}, net
    )

    steps = [
        _frequency_step(facts, params, graph),
        _dependency_step(facts, params, names),
        _loop1_step(facts, params),
        _loop2_step(facts, params),
        _selection_step(facts, params, graph, graph_highlight),
        _graph_step(facts, params, graph, names, graph_highlight),
        _gateway_step(params, [s for s in sides.values() if s.measures]),
        _conversion_step(draft, simplified, net),
        _petri_net_step(net),
    ]
    _set_reveal(steps, net, graph, facts, draft, simplified, replaced, final_id)
    return result(
        steps,
        net,
        [
            _resolve(notice, elements, net)
            for notice in graph.notices
            + _gateway_notices(list(sides.values()), graph.links)
        ],
        **Counter(d.status for d in graph.decisions),
    )


def _set_reveal(
    steps: list[Step],
    net: PetriNet,
    graph: DependencyGraph,
    facts: LogFacts,
    draft: DraftNet,
    simplified: DraftNet,
    replaced: dict[str, str],
    final_id: dict[str, str],
) -> None:
    """Gambar tumbuh mengikuti langkah: aktivitas, lalu dependency graph sebagai
    graf biasa, lalu petri net lengkap beserta τ yang dihapus saat penyederhanaan."""
    activities = Reveal(transitions=[transition_id(a) for a in facts.activities])
    strength = {d.link: d.dependency for d in graph.decisions}
    dependency_graph = activities.model_copy(
        update={
            "dependency_arcs": [
                DependencyArc(
                    id=f"dep_{a}_{b}",
                    source=transition_id(a),
                    target=transition_id(b),
                    dependency=strength.get((a, b), dependency(facts.follows, a, b)),
                )
                for a, b in sorted(graph.links, key=_link_key)
            ]
        }
    )
    kept = {silent.id for silent in simplified.silents}
    conversion = full_reveal(net).model_copy(
        update={
            "removed_silents": [
                RemovedSilent(
                    id=f"removed_{s.id}",
                    label=s.label,
                    place=final_id[replaced.get(s.inputs[0], s.inputs[0])],
                )
                for s in draft.silents
                if s.id not in kept
            ]
        }
    )
    stages = {
        "frequency": activities,
        "arc_selection": dependency_graph,
        "conversion": conversion,
        "petri_net": full_reveal(net),
    }
    stage = "frequency"
    for step in steps:
        if step.id in stages:
            stage = step.id
        step.reveal = stages[stage].model_copy(deep=True)


# --------------------------------------------------------------------------
# Format tampilan
# --------------------------------------------------------------------------

def _link_key(link: Link) -> tuple:
    return alias_key(link[0]), alias_key(link[1])


def _short(value: float) -> str:
    return f"{value:g}".replace(".", ",")


def _named(aliases: Iterable[str], names: dict[str, str]) -> str:
    return ", ".join(limited(f"{a} ({names[a]})" for a in ordered(aliases)))


def _link_elements(
    draft: DraftNet, replaced: dict[str, str], final_id: dict[str, str]
) -> dict[Link, list[str]]:
    """Id place, τ, dan arc yang mewakili setiap arc dependency graph."""
    elements: dict[Link, list[str]] = {}
    for silent in draft.silents:
        a, b = silent.producer, silent.consumer
        if a is None or b is None:
            continue  # penghubung source atau sink
        origins = [final_id[replaced.get(p, p)] for p in silent.inputs]
        targets = [final_id[replaced.get(p, p)] for p in silent.outputs]
        chain = [(transition_id(a), p) for p in origins]
        chain += [(p, transition_id(b)) for p in targets]
        found = origins + targets
        if origins != targets:  # τ tidak dihapus saat penyederhanaan
            found.append(silent.id)
            chain += [(p, silent.id) for p in origins]
            chain += [(silent.id, p) for p in targets]
        elements[a, b] = found + [make_arc(*pair).id for pair in chain]
    return elements


def _to_highlight(ids: Iterable[str], net: PetriNet) -> Highlight:
    wanted = set(ids)
    return Highlight(
        places=[p.id for p in net.places if p.id in wanted],
        transitions=[t.id for t in net.transitions if t.id in wanted],
        arcs=[a.id for a in net.arcs if a.id in wanted],
    )


def _resolve(
    notice: Notice, elements: dict[Link, list[str]], net: PetriNet
) -> MinerWarning:
    """Cari elemen petri net untuk sebuah peringatan.

    Elemen yang juga dipakai arc lain, misalnya place output bersama pada XOR,
    tidak diikutkan supaya jalur utama tidak ikut ditandai bermasalah.
    """
    shared = {
        item for link, ids in elements.items() if link not in notice.links for item in ids
    }
    related = {item for link in notice.links for item in elements[link]} - shared
    related |= {transition_id(a) for a in notice.activities}
    return MinerWarning(
        message=notice.message,
        kind=notice.kind,
        related=_to_highlight(related, net),
    )


# --------------------------------------------------------------------------
# Langkah perhitungan
# --------------------------------------------------------------------------

def _frequency_step(
    facts: LogFacts, params: HeuristicParameters, graph: DependencyGraph
) -> Step:
    activities = facts.activities

    def status(count: int, used: bool) -> str:
        if not count:
            return "-"
        return "dipakai" if used else "disaring"

    if params.min_frequency_pct is None:
        origin = "diisi langsung oleh pengguna"
    else:
        origin = (
            f"{_short(params.min_frequency_pct)}% dari {integer(facts.num_cases)} case, "
            "dibulatkan ke atas"
        )
    return Step(
        id="frequency",
        title="Frekuensi directly-follows |a>b|",
        explanation=(
            "Langkah pertama adalah menghitung berapa kali aktivitas b terjadi tepat "
            "setelah a. Baca dari baris ke kolom. Berbeda dengan Alpha Miner yang "
            "hanya mencatat ada atau tidak, Heuristic Miner memakai angkanya, "
            "sehingga urutan yang jarang bisa dikenali sebagai noise. Aktivitas awal "
            "dan akhir yang frekuensinya di bawah min_frequency juga disaring."
        ),
        formula="|a>b| = jumlah kemunculan a yang langsung diikuti b di seluruh log",
        formula_card=_frequency_card(facts, params),
        blocks=[
            TextBlock(
                content=(
                    "min_frequency yang dipakai: "
                    f"{integer(params.min_frequency)} ({origin})."
                )
            ),
            table(
                "Matriks frekuensi |baris > kolom|",
                ["", *activities],
                [[a, *(facts.follows[a, b] for b in activities)] for a in activities],
            ),
            table(
                "Aktivitas awal dan akhir",
                ["Aktivitas", "Case dimulai", "Awal", "Case berakhir", "Akhir"],
                [
                    [
                        a,
                        facts.starts[a],
                        status(facts.starts[a], a in graph.starts),
                        facts.ends[a],
                        status(facts.ends[a], a in graph.ends),
                    ]
                    for a in activities
                ],
            ),
        ],
    )


def _dependency_step(
    facts: LogFacts, params: HeuristicParameters, names: dict[str, str]
) -> Step:
    activities, follows = facts.activities, facts.follows
    rows, styles = [], []
    for a in activities:
        row, style = [a], [None]
        for b in activities:
            value = dependency(follows, a, b)
            row.append("-" if a == b else decimal(value))
            if a == b or value == 0:
                style.append(None)
            elif value < 0:
                style.append("reverse")
            else:
                style.append(
                    "causal" if value >= params.dependency_threshold else None
                )
        rows.append(row)
        styles.append(style)
    return Step(
        id="dependency",
        title="Matriks dependency a⇒b",
        explanation=(
            "Dependency mengukur seberapa yakin kita bahwa a menyebabkan b, dari -1 "
            "sampai 1. Mendekati 1: b hampir selalu setelah a dan jarang sebaliknya. "
            "Mendekati 0: kedua arah sama sering, jadi tidak ada urutan yang jelas. "
            "Negatif: yang terjadi justru kebalikannya. Angka +1 pada penyebut "
            "membuat pasangan yang jarang muncul mendapat nilai lebih rendah, tetapi "
            "pengaruhnya kecil. Karena itu dependency tinggi saja belum cukup dan "
            "frekuensi tetap diperiksa di langkah seleksi. Diagonal dibahas terpisah "
            "sebagai loop panjang 1."
        ),
        formula="a⇒b = (|a>b| − |b>a|) / (|a>b| + |b>a| + 1),  untuk a ≠ b",
        formula_card=_dependency_card(facts),
        blocks=[
            table("Matriks dependency", ["", *activities], rows, styles),
            *(
                TextBlock(content=text)
                for text in _worked_examples(facts, names)
            ),
        ],
    )


def _worked_examples(facts: LogFacts, names: dict[str, str]) -> list[str]:
    """Tiga contoh hitungan: arc utama, arc noise, dan arc negatif."""
    follows = facts.follows
    values = {
        (a, b): dependency(follows, a, b) for a, b in follows if a != b
    }
    if not values:
        return ["Tidak ada pasangan aktivitas berbeda untuk dijadikan contoh."]

    def calculate(link: Link) -> str:
        a, b = link
        forward, backward = follows[a, b], follows[b, a]
        return (
            f"{a} ({names[a]}) ⇒ {b} ({names[b]}): |{a}>{b}| = {integer(forward)} "
            f"dan |{b}>{a}| = {integer(backward)}, jadi "
            f"({integer(forward)} − {integer(backward)}) / "
            f"({integer(forward)} + {integer(backward)} + 1) = "
            f"{integer(forward - backward)} / {integer(forward + backward + 1)} "
            f"≈ {decimal(dependency(follows, a, b), 5).lstrip('≈')}."
        )

    ranked = sorted(values, key=lambda link: (-follows[link], _link_key(link)))
    main = ranked[0]
    texts = [f"Contoh 1, arc utama (paling sering). {calculate(main)}"]

    rare = [
        link for link in ranked
        if values[link] > 0 and follows[link] < 0.05 * follows[main]
    ]
    if rare:
        noise = max(rare, key=lambda link: values[link])
        texts.append(
            "Contoh 2, dependency tinggi tetapi jarang terjadi (calon noise). "
            f"{calculate(noise)} Arc ini hanya muncul {integer(follows[noise])} kali, atau "
            f"{percent(follows[noise], follows[main])} dari arc utama. Nilainya tinggi "
            "karena arah sebaliknya jarang atau tidak pernah terjadi, bukan karena "
            "arc ini penting."
        )
    else:
        texts.append("Contoh 2: tidak ada arc jarang yang dependency-nya positif.")

    negative = [link for link in ranked if values[link] < 0]
    link = negative[0] if negative else (main[1], main[0])
    texts.append(
        f"Contoh 3, dependency negatif. {calculate(link)} Artinya urutan yang "
        f"sebenarnya adalah {link[1]} lalu {link[0]}."
    )
    return texts


def _loop1_step(facts: LogFacts, params: HeuristicParameters) -> Step:
    rows, styles, accepted = [], [], []
    for a in facts.activities:
        frequency = facts.follows[a, a]
        if not frequency:
            continue
        value = dependency(facts.follows, a, a)
        ok = value >= params.loop1_threshold and frequency >= params.min_frequency
        if ok:
            accepted.append(a)
        rows.append([a, frequency, decimal(value), "diterima" if ok else "ditolak"])
        styles.append([None, None, None, ACCEPTED if ok else REJECTED])
    if rows:
        block = table(
            "Aktivitas yang pernah berulang langsung",
            ["Aktivitas", "|a>a|", "a⇒a", "Status"],
            rows,
            styles,
        )
    else:
        block = TextBlock(
            content=(
                "Tidak ditemukan: tidak ada aktivitas yang terjadi dua kali "
                "berturut-turut."
            )
        )
    return Step(
        id="loop1",
        title="Loop panjang 1 (a langsung diikuti a)",
        explanation=(
            "Aktivitas bisa berulang langsung, misalnya dokumen yang diperiksa dua "
            "kali berturut-turut. Rumus dependency biasa selalu menghasilkan 0 untuk "
            "kasus ini, jadi dipakai rumus khusus. Loop diterima bila nilainya "
            f"minimal loop1_threshold ({_short(params.loop1_threshold)}) dan "
            f"frekuensinya minimal min_frequency ({integer(params.min_frequency)}). Alpha "
            "Miner tidak bisa memodelkan loop seperti ini."
        ),
        formula="a⇒a = |a>a| / (|a>a| + 1)",
        formula_card=_loop1_card(facts, params),
        blocks=[block],
        highlight=Highlight(transitions=[transition_id(a) for a in accepted]),
    )


def _loop2_step(facts: LogFacts, params: HeuristicParameters) -> Step:
    accepted = find_loop2_pairs(facts, params)
    rows, styles = [], []
    for a, b in _loop2_candidates(facts):
        ok = (a, b) in accepted
        rows.append(
            [
                f"{a}, {b}",
                facts.short_loops[a, b],
                facts.short_loops[b, a],
                decimal(loop2_dependency(facts.short_loops, a, b)),
                "diterima" if ok else "ditolak",
            ]
        )
        styles.append([None, None, None, None, ACCEPTED if ok else REJECTED])
    if rows:
        block = table(
            "Pasangan yang pernah berulang bergantian",
            ["a, b", "|a>>b|", "|b>>a|", "a⇒₂b", "Status"],
            rows,
            styles,
        )
    else:
        block = TextBlock(
            content="Tidak ditemukan: tidak ada pola a,b,a di event log."
        )
    looping = ordered({a for pair in accepted for a in pair})
    return Step(
        id="loop2",
        title="Loop panjang 2 (pola a,b,a)",
        explanation=(
            "Dua aktivitas bisa berulang bergantian, misalnya revisi lalu periksa "
            "lalu revisi lagi. Karena kedua arah sama-sama sering, dependency biasa "
            "mendekati 0 dan loop ini akan terlewat. Maka pola a,b,a dihitung secara "
            "khusus. Bila nilainya minimal loop2_threshold "
            f"({_short(params.loop2_threshold)}) dan jumlah polanya minimal "
            f"min_frequency ({integer(params.min_frequency)}), arc a → b dan b → a "
            "dua-duanya diterima."
        ),
        formula=(
            "a⇒₂b = (|a>>b| + |b>>a|) / (|a>>b| + |b>>a| + 1),  "
            "dengan |a>>b| = jumlah pola a,b,a"
        ),
        formula_card=_loop2_card(facts, params),
        blocks=[block],
        highlight=Highlight(transitions=[transition_id(a) for a in looping]),
    )


def _status_text(decision: ArcDecision) -> str:
    if decision.status == REJECTED:
        return "ditolak"
    if decision.status == FORCED:
        return "dipaksa (all-tasks-connected)"
    return f"diterima ({decision.note})" if decision.note else "diterima"


def _selection_step(
    facts: LogFacts,
    params: HeuristicParameters,
    graph: DependencyGraph,
    highlight: Highlight,
) -> Step:
    return Step(
        id="arc_selection",
        title="Seleksi arc",
        explanation=(
            "Setiap pasangan dengan dependency positif adalah kandidat arc. Kandidat "
            "diterima bila lolos tiga saringan: (1) dependency minimal "
            f"dependency_threshold ({_short(params.dependency_threshold)}); "
            f"(2) frekuensi minimal min_frequency ({integer(params.min_frequency)}); "
            "(3) selisih dependency-nya tidak lebih dari relative_to_best "
            f"({_short(params.relative_to_best)}) terhadap arc terbaik yang keluar "
            "dari a atau arc terbaik yang masuk ke b. Pembandingnya hanya arc yang "
            "lolos saringan frekuensi. Bila all_tasks_connected aktif, aktivitas yang "
            "terputus dihubungkan lewat arc terbaiknya walaupun tidak lolos."
        ),
        formula_card=_selection_card(facts, params, graph),
        blocks=[
            table(
                "Kandidat arc dari yang paling sering",
                ["Arc", "Frekuensi", "Dependency", "Status", "Alasan ditolak"],
                [
                    [
                        f"{d.link[0]} → {d.link[1]}",
                        d.frequency,
                        decimal(d.dependency),
                        _status_text(d),
                        "-" if d.status == ACCEPTED else d.note,
                    ]
                    for d in graph.decisions
                ],
                [[None, None, None, d.status, None] for d in graph.decisions],
            )
            if graph.decisions
            else TextBlock(content="Tidak ada kandidat arc.")
        ],
        highlight=Highlight(arcs=highlight.arcs),
    )


def _graph_step(
    facts: LogFacts,
    params: HeuristicParameters,
    graph: DependencyGraph,
    names: dict[str, str],
    highlight: Highlight,
) -> Step:
    chosen = [d for d in graph.decisions if d.status != REJECTED]
    chosen.sort(key=lambda d: _link_key(d.link))
    return Step(
        id="dependency_graph",
        title="Dependency graph",
        explanation=(
            "Arc yang lolos membentuk dependency graph: peta aktivitas mana yang "
            "memicu aktivitas mana. Graph ini belum menjelaskan apakah percabangan "
            "berarti memilih salah satu (XOR) atau menjalankan semuanya (AND). Itu "
            "ditentukan di langkah berikutnya."
        ),
        formula_card=_graph_card(facts, params, graph),
        blocks=[
            sets(
                Aktivitas=ordered(names),
                Awal=ordered(graph.starts),
                Akhir=ordered(graph.ends),
            ),
            table(
                "Arc pada dependency graph",
                ["Dari", "Ke", "Frekuensi", "Dependency"],
                [
                    [
                        f"{d.link[0]} ({names[d.link[0]]})",
                        f"{d.link[1]} ({names[d.link[1]]})",
                        d.frequency,
                        decimal(d.dependency),
                    ]
                    for d in chosen
                ],
            ),
        ],
        highlight=Highlight(
            places=highlight.places,
            transitions=[transition_id(a) for a in ordered(names)]
            + highlight.transitions,
            arcs=highlight.arcs,
        ),
    )


def _gateway_step(params: HeuristicParameters, sides: list[Side]) -> Step:
    """`sides` hanya berisi sisi dengan lebih dari satu tetangga."""
    if sides:
        rows, styles = [], []
        for side in sides:
            a = side.activity
            for m in side.measures:
                b, c = m.first, m.second
                measure = (
                    f"{a}⇒({b}∧{c})" if side.kind == "split" else f"({b}∧{c})⇒{a}"
                )
                rows.append(
                    [
                        f"{side.kind} {a}",
                        measure,
                        f"({integer(m.between[0])} + {integer(m.between[1])}) / "
                        f"({integer(m.beside[0])} + {integer(m.beside[1])} + 1)",
                        decimal(m.value),
                        "AND" if m.is_and else "XOR",
                    ]
                )
                styles.append(
                    [None] * 4 + ["parallel" if m.is_and else "unrelated"]
                )
        blocks = [
            table(
                "Perhitungan setiap pasangan cabang",
                ["Titik", "Ukuran", "Perhitungan", "Nilai", "Jenis"],
                rows,
                styles,
            ),
            table(
                "Hasil pengelompokan",
                ["Titik", "Cabang"],
                [[f"{s.kind} {s.activity}", _format_groups(s.groups)] for s in sides],
            ),
        ]
    else:
        blocks = [
            TextBlock(
                content=(
                    "Semua aktivitas berurutan tunggal: tidak ada aktivitas yang "
                    "punya lebih dari satu cabang masuk atau keluar."
                )
            )
        ]
    return Step(
        id="gateways",
        title="Analisis split dan join (AND atau XOR)",
        explanation=(
            "Split adalah aktivitas dengan beberapa cabang keluar, join adalah "
            "aktivitas dengan beberapa cabang masuk. Kalau b dan c sering "
            "bersebelahan, keduanya dijalankan dalam kasus yang sama, jadi cabangnya "
            "AND. Kalau tidak pernah bersebelahan, biasanya hanya salah satu yang "
            "dipilih, jadi cabangnya XOR. Batasnya adalah and_threshold "
            f"({_short(params.and_threshold)}): nilai yang sama atau lebih besar "
            "berarti AND. Cabang yang saling XOR dikumpulkan dalam satu grup, dan "
            "antar grup bersifat AND. Loop panjang 1 tidak ikut dihitung."
        ),
        formula=(
            "split: a⇒(b∧c) = (|b>c| + |c>b|) / (|a>b| + |a>c| + 1);  "
            "join: (b∧c)⇒a = (|b>c| + |c>b|) / (|b>a| + |c>a| + 1)"
        ),
        formula_card=_gateway_card(params, sides),
        blocks=blocks,
        highlight=Highlight(
            transitions=[
                transition_id(a) for a in ordered({side.activity for side in sides})
            ]
        ),
    )


def _format_groups(groups: list[frozenset[str]]) -> str:
    texts = [" XOR ".join(ordered(group)) for group in groups]
    if len(texts) == 1:
        return texts[0]
    return " AND ".join(f"({t})" if " " in t else t for t in texts)


def _conversion_step(before: DraftNet, after: DraftNet, net: PetriNet) -> Step:
    kept = {silent.id for silent in after.silents}
    names = ("Place", "Transition aktivitas", "Transition τ", "Arc")
    return Step(
        id="conversion",
        title="Konversi ke petri net",
        explanation=(
            "Setiap aktivitas menjadi transition. Setiap grup cabang keluar mendapat "
            "satu place output dan setiap grup cabang masuk mendapat satu place "
            "input. Untuk setiap arc a → b dibuat silent transition τ(a,b), yaitu "
            "langkah bantu yang memindahkan token dari place output a ke place input "
            "b tanpa mewakili aktivitas nyata. Place source dan sink dihubungkan ke "
            "aktivitas awal dan akhir dengan cara yang sama. Setelah itu τ yang "
            "hanya meneruskan token dihapus dan kedua place-nya digabung. τ yang "
            "tersisa memang diperlukan, misalnya untuk menyatakan pilihan (XOR). Nama "
            "place: p(a→b) adalah hasil penggabungan di antara a dan b, out(a) place "
            "output grup cabang a, dan in(f) place input grup cabang f; "
            "angka kecil seperti out(d)₂ membedakan beberapa grup pada aktivitas yang sama."
        ),
        formula=(
            "τ dihapus ⇔ τ satu-satunya konsumen place asal dan satu-satunya "
            "produsen place tujuan"
        ),
        formula_card=_conversion_card(before, after),
        blocks=[
            table(
                "Ukuran petri net",
                ["Elemen", "Sebelum", "Sesudah"],
                [list(row) for row in zip(names, before.size(), after.size())],
            ),
            table(
                "Silent transition",
                ["τ", "Dari place", "Ke place", "Penyederhanaan"],
                [
                    [
                        s.label,
                        ", ".join(before.places[p] for p in s.inputs),
                        ", ".join(before.places[p] for p in s.outputs),
                        "dipertahankan" if s.id in kept else "dihapus",
                    ]
                    for s in before.silents
                ],
            ),
        ],
        highlight=Highlight(
            places=[p.id for p in net.places],
            transitions=[t.id for t in net.transitions if t.silent],
        ),
    )


def _petri_net_step(net: PetriNet) -> Step:
    visible = [t for t in net.transitions if not t.silent]
    silent = len(net.transitions) - len(visible)
    return Step(
        id="petri_net",
        title="Petri net akhir",
        explanation=(
            "Transition (kotak) adalah aktivitas, place (lingkaran) adalah kondisi di "
            "antara aktivitas, dan arc (panah) menunjukkan aliran token. Kotak τ "
            "hanya langkah bantu dan tidak ada di event log. Model ini "
            "menggambarkan perilaku yang umum: case yang urutannya disaring "
            "sebagai noise memang tidak diikuti oleh model. Heuristic Miner juga "
            "tidak menjamin model selalu selesai dengan bersih (sound), terutama bila "
            "percabangannya rumit."
        ),
        blocks=[
            TextBlock(
                content=(
                    f"Petri net terdiri dari {len(net.places)} place, {len(visible)} "
                    f"transition aktivitas, {silent} transition τ, dan "
                    f"{len(net.arcs)} arc."
                )
            ),
            table(
                "Daftar transition aktivitas",
                ["Alias", "Aktivitas", "Jumlah event"],
                [[t.alias, t.label, t.frequency] for t in visible],
            ),
        ],
    )


# --------------------------------------------------------------------------
# Kartu rumus: setiap bagian rumus, cara membacanya, dan contoh dari data
# --------------------------------------------------------------------------

DEPENDENCY_SYMBOL = ("a⇒b", "dependency: seberapa yakin a menyebabkan b, dari −1 sampai 1")
AT_LEAST = ("≥", "lebih besar atau sama dengan")


def _ranked_follows(facts: LogFacts) -> list[tuple[Link, int]]:
    return sorted(
        ((link, n) for link, n in facts.follows.items() if link[0] != link[1]),
        key=lambda item: (-item[1], _link_key(item[0])),
    )


def _frequency_card(facts: LogFacts, params: HeuristicParameters) -> FormulaCard:
    ranked = _ranked_follows(facts)
    minimum = integer(params.min_frequency)
    if ranked:
        (a, b), count = ranked[0]
        counted = f"|{a}>{b}| = {integer(count)}: sebanyak itu {b} terjadi tepat setelah {a}"
        (x, y), rare = ranked[-1]
        if rare < count:
            counted += f". Paling jarang |{x}>{y}| = {integer(rare)}."
    else:
        counted = "Tidak ada dua aktivitas berbeda yang pernah bersebelahan."
    if params.min_frequency_pct is None:
        threshold = FormulaPart(
            expression="min_frequency = nilai yang diisi pengguna",
            reading=(
                "Arc yang terjadi kurang dari min_frequency kali dianggap terlalu "
                "jarang dan nanti disaring."
            ),
            example=f"min_frequency = {minimum}",
        )
    else:
        threshold = FormulaPart(
            expression="min_frequency = ⌈ persen × jumlah case ⌉",
            reading=(
                "Batas frekuensi dihitung dari persentase jumlah case, lalu dibulatkan "
                "ke atas. Arc yang terjadi kurang dari min_frequency kali dianggap "
                "terlalu jarang dan nanti disaring."
            ),
            example=(
                f"⌈ {_short(params.min_frequency_pct)}% × {integer(facts.num_cases)} ⌉ "
                f"= {minimum}"
            ),
        )
        below = [(link, n) for link, n in ranked if n < params.min_frequency]
        if below:
            (x, y), n = below[0]
            threshold.example += (
                f". Misalnya |{x}>{y}| = {integer(n)} < {minimum}, jadi arc {x} → {y} "
                "akan disaring."
            )
    return formula_card(
        [
            FormulaPart(
                expression="|a>b| = banyaknya posisi i, di semua trace σ ∈ L, dengan σᵢ = a dan σᵢ₊₁ = b",
                reading=(
                    "Hitung berapa kali b terjadi tepat setelah a, dijumlahkan dari "
                    "semua case. Berbeda dengan Alpha Miner, angkanya dipakai, bukan "
                    "hanya ada atau tidak."
                ),
                example=counted,
            ),
            threshold,
        ],
        [
            "|a>b|", "σ", "∈", "L", ("σᵢ", "aktivitas ke-i di trace σ"),
            *([] if params.min_frequency_pct is None else [("⌈ ⌉", "dibulatkan ke atas")]),
        ],
    )


def _dependency_card(facts: LogFacts) -> FormulaCard:
    follows = facts.follows
    ranked = _ranked_follows(facts)

    def calculation(a: str, b: str) -> str:
        forward, backward = follows[a, b], follows[b, a]
        return (
            f"{a}⇒{b} = ({integer(forward)} − {integer(backward)}) / "
            f"({integer(forward)} + {integer(backward)} + 1) = "
            f"{integer(forward - backward)} / {integer(forward + backward + 1)} "
            f"{approx(dependency(follows, a, b), 5)}"
        )

    if ranked:
        a, b = ranked[0][0]
        value = dependency(follows, a, b)
        main = f"arc paling sering, {calculation(a, b)}"
        if decimal(value).startswith("≈"):
            main += " ≈ 1,000"
        reverse = f"{calculation(b, a)}, angka yang sama dengan tanda negatif."
    else:
        main = reverse = "Tidak ada pasangan aktivitas berbeda untuk dihitung."
    return formula_card(
        [
            FormulaPart(
                expression="a⇒b = (|a>b| − |b>a|) / (|a>b| + |b>a| + 1),  untuk a ≠ b",
                reading=(
                    "Selisih kedua arah dibagi jumlah keduanya ditambah 1. Mendekati "
                    "1: a hampir selalu sebelum b. Mendekati 0: kedua arah sama "
                    "sering. Negatif: urutannya terbalik."
                ),
                example=main,
            ),
            FormulaPart(
                expression="b⇒a = −(a⇒b)",
                reading=(
                    "Rumus yang sama dari arah sebaliknya menghasilkan angka yang sama "
                    "dengan tanda negatif."
                ),
                example=reverse,
            ),
        ],
        [DEPENDENCY_SYMBOL, "|a>b|", ("≠", "tidak sama dengan")],
    )


def _loop1_card(facts: LogFacts, params: HeuristicParameters) -> FormulaCard:
    looping = [a for a in facts.activities if facts.follows[a, a]]
    threshold, minimum = _short(params.loop1_threshold), integer(params.min_frequency)
    if looping:
        a = max(looping, key=lambda x: facts.follows[x, x])  # seri: alias pertama
        count = facts.follows[a, a]
        value = dependency(facts.follows, a, a)
        computed = (
            f"|{a}>{a}| = {integer(count)}, jadi {a}⇒{a} = {integer(count)} / "
            f"({integer(count)} + 1) {approx(value)}"
        )
        ok = value >= params.loop1_threshold and count >= params.min_frequency
        decision = (
            f"{a}⇒{a} = {decimal(value)} "
            f"{'≥' if value >= params.loop1_threshold else '<'} {threshold} dan "
            f"|{a}>{a}| = {integer(count)} "
            f"{'≥' if count >= params.min_frequency else '<'} {minimum}, jadi loop "
            f"{a} {'diterima' if ok else 'ditolak'}"
        )
    else:
        computed = (
            "Tidak ada aktivitas yang terjadi dua kali berturut-turut, jadi |a>a| = 0 "
            "untuk semua a dan tidak ada loop panjang 1."
        )
        decision = None
    return formula_card(
        [
            FormulaPart(
                expression="a⇒a = |a>a| / (|a>a| + 1)",
                reading=(
                    "Pengulangan langsung hanya punya satu arah, jadi yang dipakai "
                    "hanya jumlah pengulangannya. Makin sering berulang, makin dekat "
                    "ke 1."
                ),
                example=computed,
            ),
            FormulaPart(
                expression=(
                    "loop diterima  ⇔  a⇒a ≥ loop1_threshold dan |a>a| ≥ min_frequency"
                ),
                reading="Loop dipakai hanya bila nilainya cukup tinggi dan cukup sering.",
                example=decision,
            ),
        ],
        [
            ("a⇒a", "dependency loop panjang 1"),
            ("|a>a|", "berapa kali a langsung diikuti a lagi"),
            "⇔", AT_LEAST,
        ],
    )


def _loop2_card(facts: LogFacts, params: HeuristicParameters) -> FormulaCard:
    candidates = _loop2_candidates(facts)
    loops = facts.short_loops
    if candidates:
        a, b = max(candidates, key=lambda pair: _loop2_count(facts, *pair))
        ab, ba = loops[a, b], loops[b, a]
        total = ab + ba
        value = loop2_dependency(loops, a, b)
        counted = (
            f"pola {a},{b},{a} terjadi {integer(ab)} kali dan {b},{a},{b} {integer(ba)} "
            "kali"
        )
        computed = (
            f"{a}⇒₂{b} = ({integer(ab)} + {integer(ba)}) / ({integer(ab)} + "
            f"{integer(ba)} + 1) = {integer(total)} / {integer(total + 1)} {approx(value)}"
        )
        ok = (a, b) in find_loop2_pairs(facts, params)
        decision = (
            f"{a}⇒₂{b} {'≥' if value >= params.loop2_threshold else '<'} "
            f"{_short(params.loop2_threshold)} dan {integer(total)} "
            f"{'≥' if total >= params.min_frequency else '<'} "
            f"{integer(params.min_frequency)}, jadi arc {a} → {b} dan {b} → {a} "
            f"{'diterima' if ok else 'ditolak'}"
        )
    else:
        counted = "Tidak ada pola a,b,a di event log, jadi tidak ada loop panjang 2."
        computed = decision = None
    return formula_card(
        [
            FormulaPart(
                expression="|a>>b| = banyaknya pola a, b, a berturut-turut di seluruh log",
                reading="Hitung berapa kali a, lalu b, lalu a lagi terjadi berturut-turut.",
                example=counted,
            ),
            FormulaPart(
                expression="a⇒₂b = (|a>>b| + |b>>a|) / (|a>>b| + |b>>a| + 1)",
                reading=(
                    "Kedua arah dijumlahkan, bukan dikurangi, karena pada loop "
                    "bergantian keduanya memang sama-sama terjadi. Makin sering "
                    "polanya, makin dekat ke 1."
                ),
                example=computed,
            ),
            FormulaPart(
                expression=(
                    "loop diterima  ⇔  a⇒₂b ≥ loop2_threshold dan "
                    "|a>>b| + |b>>a| ≥ min_frequency"
                ),
                reading="Loop dipakai hanya bila nilainya cukup tinggi dan cukup sering.",
                example=decision,
            ),
        ],
        [
            ("|a>>b|", "berapa kali pola a, b, a terjadi"),
            ("a⇒₂b", "dependency loop panjang 2"),
            "⇔", AT_LEAST,
        ],
    )


def _selection_card(
    facts: LogFacts, params: HeuristicParameters, graph: DependencyGraph
) -> FormulaCard:
    decisions = graph.decisions
    counts = Counter(d.status for d in decisions)
    summary = (
        f"{integer(len(decisions))} kandidat: {integer(counts[ACCEPTED])} diterima, "
        f"{integer(counts[REJECTED])} ditolak"
    )
    if counts[FORCED]:
        summary += f", {integer(counts[FORCED])} dipaksa oleh all_tasks_connected"

    def rejected_by(name: str, describe: Callable[[ArcDecision], str]) -> str:
        found = [
            d for d in decisions if d.status == REJECTED and name in d.note
        ]
        if not found:
            return "tidak ada kandidat yang ditolak karena syarat ini"
        d = found[0]  # yang paling sering
        return (
            f"{integer(len(found))} kandidat ditolak karena syarat ini, misalnya "
            f"{d.link[0]} → {d.link[1]}: {describe(d)}"
        )

    def gap(d: ArcDecision) -> str:
        a, b = d.link
        # Sama dengan _apply_thresholds: pembanding hanya arc yang cukup sering.
        frequent = [
            (link, dependency(facts.follows, *link))
            for link, count in facts.follows.items()
            if link[0] != link[1] and count >= params.min_frequency
        ]
        best_out = max(v for (x, _), v in frequent if x == a)
        best_in = max(v for (_, y), v in frequent if y == b)
        return (
            f"terbaik_keluar({a}) = {decimal(best_out)}, terbaik_masuk({b}) = "
            f"{decimal(best_in)}, jadi {decimal(min(best_out, best_in))} − "
            f"{decimal(d.dependency)} = {decimal(min(best_out, best_in) - d.dependency)} "
            f"> {_short(params.relative_to_best)}"
        )

    threshold = _short(params.dependency_threshold)
    minimum = integer(params.min_frequency)
    return formula_card(
        [
            FormulaPart(
                expression="a → b diterima  ⇔  a⇒b > 0 dan lolos (1), (2), dan (3)",
                reading=(
                    "Setiap pasangan dengan dependency positif adalah kandidat. Arc "
                    "hanya dipakai bila lolos ketiga saringan di bawah."
                ),
                example=summary,
            ),
            FormulaPart(
                expression="(1)  a⇒b ≥ dependency_threshold",
                reading="Dependency harus cukup tinggi: urutan a lalu b harus jelas.",
                example=f"dependency_threshold = {threshold}; " + rejected_by(
                    "dependency_threshold",
                    lambda d: f"{decimal(d.dependency)} < {threshold}",
                ),
            ),
            FormulaPart(
                expression="(2)  |a>b| ≥ min_frequency",
                reading=(
                    "Arc harus cukup sering terjadi. Inilah yang menyaring noise: "
                    "urutan yang jarang tidak masuk model, walaupun dependency-nya tinggi."
                ),
                example=f"min_frequency = {minimum}; " + rejected_by(
                    "min_frequency",
                    lambda d: f"{integer(d.frequency)} kali < {minimum}",
                ),
            ),
            FormulaPart(
                expression=(
                    "(3)  min(terbaik_keluar(a), terbaik_masuk(b)) − a⇒b ≤ relative_to_best"
                ),
                reading=(
                    "Arc tidak boleh jauh lebih lemah daripada arc terbaik yang keluar "
                    "dari a, atau arc terbaik yang masuk ke b; cukup dekat dengan salah "
                    "satunya. Pembandingnya hanya arc yang lolos syarat (2)."
                ),
                example=f"relative_to_best = {_short(params.relative_to_best)}; "
                + rejected_by("relative_to_best", gap),
            ),
        ],
        [
            ("→", "arc: b dipicu oleh a"), DEPENDENCY_SYMBOL, "|a>b|", "⇔", AT_LEAST,
            ("≤", "lebih kecil atau sama dengan"),
            ("terbaik_keluar(a)", "dependency tertinggi dari a ke aktivitas mana pun"),
            ("terbaik_masuk(b)", "dependency tertinggi dari aktivitas mana pun ke b"),
        ],
    )


def _graph_card(
    facts: LogFacts, params: HeuristicParameters, graph: DependencyGraph
) -> FormulaCard:
    chosen = [d for d in graph.decisions if d.status != REJECTED]
    if chosen:
        d = chosen[0]
        arcs = (
            f"{integer(len(chosen))} arc, misalnya {d.link[0]} → {d.link[1]} "
            f"(dependency {decimal(d.dependency)}, {integer(d.frequency)} kali)"
        )
    else:
        arcs = "Tidak ada arc yang lolos seleksi."
    minimum = integer(params.min_frequency)

    def boundary(counts: Counter, chosen: set[str], label: str) -> str:
        members = ordered(chosen)
        text = f"{label} = {set_text(members)}"
        dropped = [a for a in ordered(counts) if a not in chosen]
        if all(counts[a] < params.min_frequency for a in members):
            return (
                f"tidak ada yang mencapai {minimum} case, jadi dipakai yang paling "
                f"sering: {text}"
            )
        if dropped:
            listed = listing([f"{a} ({integer(counts[a])} case)" for a in dropped])
            text += f"; {listed} di bawah {minimum} case, jadi tidak dipakai"
        return text

    return formula_card(
        [
            FormulaPart(
                expression="D = { a → b | a → b diterima atau dipaksa di langkah seleksi }",
                reading=(
                    "Dependency graph D berisi semua arc yang lolos seleksi: peta "
                    "aktivitas mana yang memicu aktivitas mana."
                ),
                example=arcs,
            ),
            FormulaPart(
                expression="Awal = { a | jumlah case yang dimulai dengan a ≥ min_frequency }",
                reading=(
                    "Aktivitas awal juga disaring, supaya awal yang hanya terjadi di "
                    "sedikit case tidak dianggap pintu masuk proses."
                ),
                example=boundary(facts.starts, graph.starts, "Awal"),
            ),
            FormulaPart(
                expression="Akhir = { a | jumlah case yang diakhiri dengan a ≥ min_frequency }",
                reading="Aktivitas akhir disaring dengan cara yang sama.",
                example=boundary(facts.ends, graph.ends, "Akhir"),
            ),
        ],
        [("→", "arc: b dipicu oleh a"), "{ | }", AT_LEAST],
    )


def _gateway_card(params: HeuristicParameters, sides: list[Side]) -> FormulaCard:
    threshold = _short(params.and_threshold)

    def example(kind: str) -> str:
        side = next((s for s in sides if s.kind == kind), None)
        if side is None:
            direction = "keluar" if kind == "split" else "masuk"
            return f"Tidak ada aktivitas dengan lebih dari satu cabang {direction}."
        m = side.measures[0]
        a, b, c = side.activity, m.first, m.second
        name = f"{a}⇒({b}∧{c})" if kind == "split" else f"({b}∧{c})⇒{a}"
        return (
            f"{kind} {a}, cabang {b} dan {c}: {name} = ({integer(m.between[0])} + "
            f"{integer(m.between[1])}) / ({integer(m.beside[0])} + "
            f"{integer(m.beside[1])} + 1) {approx(m.value)} "
            f"{'≥' if m.is_and else '<'} {threshold}, jadi {'AND' if m.is_and else 'XOR'}"
        )

    return formula_card(
        [
            FormulaPart(
                expression="split:  a⇒(b∧c) = (|b>c| + |c>b|) / (|a>b| + |a>c| + 1)",
                reading=(
                    "Untuk dua cabang b dan c yang keluar dari a: seberapa sering b dan "
                    "c bersebelahan, dibandingkan dengan seberapa sering a diikuti b "
                    "atau c. Nilai ≥ and_threshold berarti b dan c sama-sama dijalankan "
                    "(AND); di bawahnya, hanya salah satu (XOR)."
                ),
                example=example("split"),
            ),
            FormulaPart(
                expression="join:  (b∧c)⇒a = (|b>c| + |c>b|) / (|b>a| + |c>a| + 1)",
                reading="Sama, untuk dua cabang b dan c yang masuk ke a.",
                example=example("join"),
            ),
        ],
        [
            ("∧", "dan: kedua cabang dijalankan dalam case yang sama"), "|a>b|",
            AT_LEAST,
        ],
    )


def _conversion_card(before: DraftNet, after: DraftNet) -> FormulaCard:
    kept = {silent.id for silent in after.silents}
    removed = [s for s in before.silents if s.id not in kept]
    total = integer(len(before.silents))
    created = (
        f"sebelum penyederhanaan ada {total} τ: satu untuk setiap arc dependency, "
        "ditambah τ dari source dan ke sink"
    )
    result = f"{integer(len(removed))} dari {total} τ dihapus, {integer(len(kept))} dipertahankan"
    if removed:
        s = removed[0]
        result += (
            f". Misalnya {s.label}: place {before.places[s.inputs[0]]} dan "
            f"{before.places[s.outputs[0]]} digabung menjadi satu"
        )
    return formula_card(
        [
            FormulaPart(
                expression="τ(a,b) :  out(a) → in(b)",
                reading=(
                    "Untuk setiap arc a → b dibuat satu silent transition τ(a,b) yang "
                    "memindahkan token dari place output a ke place input b."
                ),
                example=created,
            ),
            FormulaPart(
                expression="τ dihapus  ⇔  •τ = { p }, τ• = { q }, p• = { τ }, dan •q = { τ }",
                reading=(
                    "τ dihapus bila ia hanya punya satu place asal p dan satu place "
                    "tujuan q, satu-satunya yang mengambil token dari p, dan "
                    "satu-satunya yang menaruh token ke q. Lalu p dan q digabung tanpa "
                    "mengubah perilaku model."
                ),
                example=result,
            ),
        ],
        [
            "τ", ("out(a), in(b)", "place output a dan place input b"),
            ("•τ, τ•", "place asal dan place tujuan τ"),
            ("p•", "semua transition yang mengambil token dari place p"),
            ("•q", "semua transition yang menaruh token ke place q"),
            "⇔",
        ],
    )
