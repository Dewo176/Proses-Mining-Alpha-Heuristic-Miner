"""Token-based replay buatan sendiri, untuk animasi asal-usul angka fitness.

Satu varian diputar pada petri net hasil miner aplikasi ini. Setiap kejadian
dicatat supaya frontend bisa menggerakkan token langkah demi langkah:

- token yang diambil (consumed) dan ditaruh (produced) per place;
- transition τ yang dijalankan supaya aktivitas berikutnya bisa jalan, dicari
  dengan BFS berbatas kedalaman;
- token "missing": dipaksa muncul karena place input kosong;
- token "remaining": tertinggal di akhir.

fitness = ½(1 − m/c) + ½(1 − r/p), sama dengan token-based replay pm4py:
token awal dihitung sebagai produced, dan token yang diambil dari place akhir
di ujung replay dihitung sebagai consumed.
"""

from collections import Counter, deque
from collections.abc import Iterable, Sequence
from typing import Literal

from pydantic import BaseModel

from app.analysis.formatting import number, share
from app.core.petri_net import PetriNet

# Batas pencarian rangkaian τ. Model Heuristic biasanya hanya butuh 1–3 τ
# berturut-turut; batas ini mencegah pencarian meledak pada model besar.
MAX_TAU_DEPTH = 8
MAX_TAU_STATES = 5_000
# Dropdown varian di frontend tidak perlu memuat ribuan varian.
MAX_VARIANT_OPTIONS = 100

Marking = Counter[str]


class Totals(BaseModel):
    produced: int = 0
    consumed: int = 0
    missing: int = 0
    remaining: int = 0

    @property
    def fitness(self) -> float:
        return trace_fitness(self.produced, self.consumed, self.missing, self.remaining)


class ReplayEvent(BaseModel):
    """Satu kejadian. Place boleh muncul berulang bila tokennya lebih dari satu."""

    kind: Literal["start", "fire", "skip", "end"]
    transition: str | None = None  # id transition untuk "fire"
    silent: bool = False
    activity: str | None = None  # nama aktivitas untuk "fire" dan "skip"
    consumed: list[str] = []
    produced: list[str] = []
    missing: list[str] = []  # dipaksa muncul sebelum transition dijalankan
    remaining: list[str] = []  # hanya pada "end"
    totals: Totals  # p, c, m, r setelah kejadian ini
    explanation: str


class VariantOption(BaseModel):
    index: int  # 0 = varian tersering
    activities: list[str]
    cases: int
    percentage: float


class ReplayResult(BaseModel):
    algorithm: Literal["alpha", "heuristic"]
    variant: VariantOption
    variants: list[VariantOption]  # pilihan dropdown, paling banyak 100
    total_variants: int
    events: list[ReplayEvent]
    totals: Totals
    fitness: float
    fits: bool  # tidak ada token dipaksa maupun tertinggal
    conclusion: str


class ReplayError(ValueError):
    pass


def trace_fitness(produced: int, consumed: int, missing: int, remaining: int) -> float:
    if consumed == 0 or produced == 0:
        return 1.0
    return 0.5 * (1 - missing / consumed) + 0.5 * (1 - remaining / produced)


class _Net:
    """Petri net dalam bentuk yang cepat untuk dijalankan."""

    def __init__(self, petri_net: PetriNet) -> None:
        self.labels = {p.id: p.label for p in petri_net.places}
        self.sources = [p.id for p in petri_net.places if p.type == "source"]
        self.sinks = [p.id for p in petri_net.places if p.type == "sink"]
        self.transitions = {t.id: t for t in petri_net.transitions}
        self.inputs: dict[str, list[str]] = {t.id: [] for t in petri_net.transitions}
        self.outputs: dict[str, list[str]] = {t.id: [] for t in petri_net.transitions}
        for arc in petri_net.arcs:
            if arc.source in self.outputs:  # transition → place
                self.outputs[arc.source].append(arc.target)
            else:  # place → transition
                self.inputs[arc.target].append(arc.source)
        self.silent = sorted(t.id for t in petri_net.transitions if t.silent)
        self.by_activity = {
            t.label: t.id for t in petri_net.transitions if not t.silent
        }

    def enabled(self, transition: str, marking: Marking) -> bool:
        need = Counter(self.inputs[transition])
        return all(marking[place] >= count for place, count in need.items())

    def fire(self, transition: str, marking: Marking) -> Marking:
        after = marking.copy()
        after.subtract(self.inputs[transition])
        after.update(self.outputs[transition])
        return +after  # buang place yang tokennya nol

    def name(self, transition: str) -> str:
        t = self.transitions[transition]
        if t.silent:
            return "τ"
        return t.alias if t.alias == t.label else f"{t.alias} ({t.label})"

    def places_text(self, places: Iterable[str]) -> str:
        counts = Counter(places)
        parts = [
            self.labels[place] + (f" ({count} token)" if count > 1 else "")
            for place, count in counts.items()
        ]
        return _join(parts)

    def moves_text(self, transition: str) -> str:
        """Token yang diambil dan ditaruh; transition tanpa place input atau
        output (bagian model yang terputus) dijelaskan apa adanya."""
        inputs, outputs = self.inputs[transition], self.outputs[transition]
        taken = (
            f"token diambil dari {self.places_text(inputs)}"
            if inputs
            else "tidak ada token yang diambil karena tidak punya place input"
        )
        put = (
            f"token ditaruh di {self.places_text(outputs)}"
            if outputs
            else "tidak ada token yang ditaruh karena tidak punya place output"
        )
        return f"{taken}, lalu {put}" if inputs else f"{taken}; {put}"

    def tau_path(self, marking: Marking, shortage) -> list[str]:
        """Rangkaian τ terpendek (BFS berbatas kedalaman) yang membuat
        `shortage(marking)`, yaitu jumlah token yang masih kurang, menjadi nol.

        Bila nol tidak tercapai, dipilih rangkaian terpendek yang paling
        mengurangi kekurangan itu, supaya token yang dipaksa sesedikit mungkin.
        Hasilnya [] bila τ tidak membantu.
        """
        best_shortage, best_path = shortage(marking), []
        if best_shortage == 0 or not self.silent:
            return best_path
        queue = deque([(marking, [])])
        seen = {_key(marking)}
        while queue and len(seen) < MAX_TAU_STATES:
            current, path = queue.popleft()
            if len(path) >= MAX_TAU_DEPTH:
                continue
            for tau in self.silent:
                if not self.enabled(tau, current):
                    continue
                after = self.fire(tau, current)
                key = _key(after)
                if key in seen:
                    continue
                seen.add(key)
                left = shortage(after)
                if left < best_shortage:
                    best_shortage, best_path = left, [*path, tau]
                    if left == 0:
                        return best_path
                queue.append((after, [*path, tau]))
        return best_path


def replay_variant(petri_net: PetriNet, activities: Sequence[str]) -> list[ReplayEvent]:
    """Putar satu varian. Melempar ReplayError bila petri net tidak dibentuk."""
    if not petri_net.places:
        raise ReplayError("Petri net tidak dibentuk, jadi tidak ada yang bisa diputar.")
    net = _Net(petri_net)
    totals = Totals()
    marking: Marking = Counter(net.sources)
    totals.produced += len(net.sources)
    events = [
        ReplayEvent(
            kind="start",
            produced=list(net.sources),
            totals=totals.model_copy(),
            explanation=(
                f"Replay dimulai: satu token ditaruh di place awal "
                f"{net.places_text(net.sources)}."
            ),
        )
    ]

    def fire(transition: str, missing: list[str], explanation: str) -> None:
        marking.update(missing)
        totals.missing += len(missing)
        totals.consumed += len(net.inputs[transition])
        totals.produced += len(net.outputs[transition])
        after = net.fire(transition, marking)
        marking.clear()
        marking.update(after)
        t = net.transitions[transition]
        events.append(
            ReplayEvent(
                kind="fire",
                transition=transition,
                silent=t.silent,
                activity=None if t.silent else t.label,
                consumed=list(net.inputs[transition]),
                produced=list(net.outputs[transition]),
                missing=missing,
                totals=totals.model_copy(),
                explanation=explanation,
            )
        )

    for activity in activities:
        transition = net.by_activity.get(activity)
        if transition is None:
            events.append(
                ReplayEvent(
                    kind="skip",
                    activity=activity,
                    totals=totals.model_copy(),
                    explanation=(
                        f"{activity} tidak ada di model, jadi dilewati tanpa "
                        "mengubah token."
                    ),
                )
            )
            continue
        name = net.name(transition)
        if not net.enabled(transition, marking):
            path = net.tau_path(
                marking, lambda m: len(_missing_tokens(net.inputs[transition], m))
            )
            for tau in path:
                fire(
                    tau,
                    [],
                    f"τ dijalankan tanpa aktivitas nyata, supaya {name} bisa jalan. "
                    f"Token pindah dari {net.places_text(net.inputs[tau])} ke "
                    f"{net.places_text(net.outputs[tau])}.",
                )
        missing = _missing_tokens(net.inputs[transition], marking)
        if missing:
            explanation = (
                f"{name} belum siap karena {net.places_text(missing)} kosong. "
                f"{_tokens(len(missing))} dipaksa muncul (missing), lalu {name} "
                "dijalankan."
            )
        else:
            explanation = f"{name} siap dan dijalankan: {net.moves_text(transition)}."
        fire(transition, missing, explanation)

    # Seperti pm4py: bila place akhir belum bertoken, coba capai lewat τ.
    def sink_shortage(m: Marking) -> int:
        return sum(1 for sink in net.sinks if m[sink] < 1)

    if sink_shortage(marking):
        for tau in net.tau_path(marking, sink_shortage):
            fire(
                tau,
                [],
                f"τ dijalankan supaya token sampai ke place akhir. Token pindah dari "
                f"{net.places_text(net.inputs[tau])} ke "
                f"{net.places_text(net.outputs[tau])}.",
            )
    events.append(_finish(net, marking, totals))
    return events


def _finish(net: _Net, marking: Marking, totals: Totals) -> ReplayEvent:
    consumed = [sink for sink in net.sinks if marking[sink] >= 1]
    missing = [sink for sink in net.sinks if marking[sink] < 1]
    left = marking.copy()
    left.subtract(consumed)
    remaining = sorted((+left).elements())
    totals.consumed += len(net.sinks)
    totals.missing += len(missing)
    totals.remaining += len(remaining)
    parts = []
    if consumed:
        parts.append(f"token di {net.places_text(consumed)} diambil sebagai akhir case")
    else:
        parts.append(
            f"place akhir {net.places_text(missing)} kosong, jadi 1 token dipaksa "
            "muncul (missing)"
        )
    if remaining:
        parts.append(
            f"{_tokens(len(remaining))} tertinggal (remaining) di "
            f"{net.places_text(remaining)}"
        )
    else:
        parts.append("tidak ada token yang tertinggal")
    return ReplayEvent(
        kind="end",
        consumed=consumed,
        missing=missing,
        remaining=remaining,
        totals=totals.model_copy(),
        explanation=f"Varian selesai: {parts[0]}, dan {parts[1]}.",
    )


def replay(
    algorithm: Literal["alpha", "heuristic"],
    petri_net: PetriNet,
    variants: Sequence[tuple[Sequence[str], int]],
    index: int,
) -> ReplayResult:
    if not 0 <= index < len(variants):
        raise ReplayError(f"Varian nomor {index + 1} tidak ada.")
    options = _options(variants)
    activities, _ = variants[index]
    events = replay_variant(petri_net, activities)
    totals = events[-1].totals
    model = "Alpha" if algorithm == "alpha" else "Heuristic"
    return ReplayResult(
        algorithm=algorithm,
        variant=options[index] if index < len(options) else _option(variants, index),
        variants=options,
        total_variants=len(variants),
        events=events,
        totals=totals,
        fitness=totals.fitness,
        fits=totals.missing == 0 and totals.remaining == 0,
        conclusion=conclude(model, totals, events),
    )


def replay_log(
    petri_net: PetriNet, variants: Sequence[tuple[Sequence[str], int]]
) -> tuple[Totals, float]:
    """Jumlah p, c, m, r seluruh log (bobot = jumlah case) dan rata-rata
    fitness per case. Dipakai test untuk dibandingkan dengan pm4py."""
    total = Totals()
    weighted = 0.0
    cases = 0
    for activities, count in variants:
        totals = replay_variant(petri_net, activities)[-1].totals
        total.produced += totals.produced * count
        total.consumed += totals.consumed * count
        total.missing += totals.missing * count
        total.remaining += totals.remaining * count
        weighted += totals.fitness * count
        cases += count
    return total, weighted / cases


def conclude(model: str, totals: Totals, events: list[ReplayEvent]) -> str:
    skipped = [event.activity for event in events if event.kind == "skip"]
    fitness = number(totals.fitness, 3)
    if totals.missing == 0 and totals.remaining == 0:
        sentence = (
            f"Varian ini cocok penuh dengan model {model}: setiap aktivitas bisa "
            f"dijalankan tanpa token dipaksa, dan tidak ada token tertinggal "
            f"(fitness {fitness})."
        )
    else:
        problems = []
        if totals.missing:
            problems.append(f"{_tokens(totals.missing)} dipaksa")
        if totals.remaining:
            problems.append(f"{_tokens(totals.remaining)} tertinggal")
        sentence = (
            f"Model {model} tidak bisa memutar varian ini: {_join(problems)} "
            f"(fitness {fitness})."
        )
    if skipped:
        sentence += f" Aktivitas {_join(skipped)} tidak ada di model dan dilewati."
    return sentence


def _options(variants: Sequence[tuple[Sequence[str], int]]) -> list[VariantOption]:
    return [_option(variants, i) for i in range(min(len(variants), MAX_VARIANT_OPTIONS))]


def _option(variants: Sequence[tuple[Sequence[str], int]], index: int) -> VariantOption:
    cases = sum(count for _, count in variants)
    activities, count = variants[index]
    return VariantOption(
        index=index,
        activities=list(activities),
        cases=count,
        percentage=round(share(count, cases), 4),
    )


def _missing_tokens(inputs: list[str], marking: Marking) -> list[str]:
    need = Counter(inputs)
    return [
        place
        for place, count in need.items()
        for _ in range(max(0, count - marking[place]))
    ]


def _key(marking: Marking) -> tuple:
    return tuple(sorted((+marking).items()))


def _tokens(count: int) -> str:
    return f"{number(count)} token"


def _join(parts: Sequence[str]) -> str:
    parts = list(parts)
    if len(parts) <= 1:
        return "".join(parts)
    return ", ".join(parts[:-1]) + " dan " + parts[-1]


__all__ = [
    "ReplayError",
    "ReplayEvent",
    "ReplayResult",
    "Totals",
    "replay",
    "replay_log",
    "replay_variant",
    "trace_fitness",
]
