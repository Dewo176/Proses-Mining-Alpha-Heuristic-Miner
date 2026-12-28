"""Alpha Miner (van der Aalst dkk., 2004), ditulis sendiri langkah demi langkah.

Bagian pertama file ini berisi algoritmanya, bagian kedua mengubah setiap hasil
antara menjadi `Step` yang bisa dibaca pengguna.
"""

from collections import Counter, deque
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from itertools import combinations, product
from time import perf_counter

from app.core.aliases import alias_key, ordered
from app.core.eventlog import Trace
from app.core.log_facts import LogFacts, encode_log
from app.core.petri_net import PetriNet, Place, Transition, make_arc, transition_id
from app.core.steps import (
    NOT_FORMED,
    FormulaCard,
    FormulaPart,
    formula_card,
    listing,
    set_text,
    Highlight,
    MAX_DISPLAY_ITEMS,
    Reveal,
    full_reveal,
    MinerResult,
    MinerWarning,
    Step,
    TableBlock,
    TextBlock,
    WarningKind,
    integer,
    limited,
    percent,
    sets,
    table,
)

# Batas pengaman: jumlah pasangan X_L bisa tumbuh eksponensial.
MAX_ACTIVITIES = 30
MAX_PAIRS = 5_000

MAX_REJECTED_EXAMPLES = 50

# Pasangan || ditandai kemungkinan noise bila salah satu syarat ini terpenuhi.
NOISE_RATIO = 0.05  # arah jarang dibanding arah sebaliknya
RARE_PAIR_RATIO = 0.01  # total kedua arah dibanding jumlah case
LOPSIDED = f"salah satu arah < {NOISE_RATIO:.0%} dari arah sebaliknya"
BOTH_RARE = f"total kedua arah < {RARE_PAIR_RATIO:.0%} dari jumlah case"

CAUSAL, REVERSE, PARALLEL, UNRELATED = "→", "←", "||", "#"
RELATION_STYLES = {
    CAUSAL: "causal",
    REVERSE: "reverse",
    PARALLEL: "parallel",
    UNRELATED: "unrelated",
}

Pair = tuple[frozenset[str], frozenset[str]]  # (A, B)
Footprint = dict[tuple[str, str], str]


# --------------------------------------------------------------------------
# Algoritma
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class PairSearch:
    pairs: list[Pair]  # X_L
    maximal: list[Pair]  # Y_L
    rejected: dict[Pair, str]  # contoh kandidat gagal -> alasannya
    limit_exceeded: bool


def build_footprint(
    activities: Sequence[str], follows: Iterable[tuple[str, str]]
) -> Footprint:
    observed = set(follows)
    relations = {
        (True, False): CAUSAL,
        (False, True): REVERSE,
        (True, True): PARALLEL,
        (False, False): UNRELATED,
    }
    return {
        (a, b): relations[(a, b) in observed, (b, a) in observed]
        for a, b in product(activities, repeat=2)
    }


def find_pairs(activities: Sequence[str], footprint: Footprint) -> PairSearch:
    """Cari X_L dan Y_L dengan memperbesar pasangan satu anggota demi satu.

    Setiap bagian dari pasangan yang sah juga sah. Akibatnya:
    - semua anggota X_L pasti tercapai dari pasangan singleton, dan
    - pasangan yang tidak bisa ditambah satu anggota pun pasti maksimal (Y_L).
    """
    rejected: dict[Pair, str] = {}

    def reject(pair: Pair, reason: str) -> None:
        if len(rejected) < MAX_REJECTED_EXAMPLES:
            rejected.setdefault(pair, reason)

    pairs: dict[Pair, None] = {}  # dict dipakai sebagai himpunan yang berurutan
    for a, b in product(activities, repeat=2):
        if footprint[a, b] not in (CAUSAL, PARALLEL):
            continue  # a tidak pernah langsung diikuti b: bukan kandidat
        pair = (frozenset([a]), frozenset([b]))
        looping = [x for x in (a, b) if footprint[x, x] != UNRELATED]
        if looping:
            reject(pair, _self_loop_reason(looping[0]))
        elif footprint[a, b] == PARALLEL:
            reject(pair, f"{a} {PARALLEL} {b}, padahal harus {a} {CAUSAL} {b}")
        else:
            pairs[pair] = None

    maximal: list[Pair] = []
    queue = deque(pairs)
    while queue:
        left, right = queue.popleft()
        is_maximal = True
        for x in activities:
            if x in left or x in right:
                continue
            for candidate, same_side, links in (
                ((left | {x}, right), left, [(x, b) for b in right]),
                ((left, right | {x}), right, [(a, x) for a in left]),
            ):
                if not any(footprint[link] == CAUSAL for link in links):
                    continue  # x tidak berhubungan dengan pasangan ini
                problem = _merge_problem(x, same_side, links, footprint)
                if problem:
                    reject(candidate, problem)
                    continue
                is_maximal = False
                if candidate not in pairs:
                    pairs[candidate] = None
                    queue.append(candidate)
                    if len(pairs) > MAX_PAIRS:
                        return PairSearch(list(pairs), [], rejected, True)
        if is_maximal:
            maximal.append((left, right))

    return PairSearch(
        sorted(pairs, key=_pair_key), sorted(maximal, key=_pair_key), rejected, False
    )


def _merge_problem(
    x: str,
    same_side: frozenset[str],
    links: list[tuple[str, str]],
    footprint: Footprint,
) -> str | None:
    """Alasan x tidak boleh bergabung, atau None bila boleh."""
    if footprint[x, x] != UNRELATED:
        return _self_loop_reason(x)
    for member in ordered(same_side):
        relation = footprint[member, x]
        if relation != UNRELATED:
            return (
                f"{member} {relation} {x}, padahal anggota himpunan yang sama "
                f"harus saling {UNRELATED}"
            )
    for a, b in sorted(links, key=lambda link: (alias_key(link[0]), alias_key(link[1]))):
        if footprint[a, b] != CAUSAL:
            return f"{a} {footprint[a, b]} {b}, padahal harus {a} {CAUSAL} {b}"
    return None


def _self_loop_reason(x: str) -> str:
    return (
        f"{x} {PARALLEL} {x} (self-loop), padahal setiap anggota harus "
        f"{UNRELATED} dengan dirinya sendiri"
    )


def build_petri_net(
    facts: LogFacts, maximal: list[Pair], names: dict[str, str]
) -> PetriNet:
    places = [Place(id="i_L", label="i_L", type="source")]
    arcs = [("i_L", transition_id(t)) for t in ordered(facts.starts)]
    for number, (left, right) in enumerate(maximal, start=1):
        place_id = f"p{number}"
        label = f"p{format_pair((left, right))}"
        places.append(Place(id=place_id, label=label, type="normal"))
        arcs += [(transition_id(a), place_id) for a in ordered(left)]
        arcs += [(place_id, transition_id(b)) for b in ordered(right)]
    places.append(Place(id="o_L", label="o_L", type="sink"))
    arcs += [(transition_id(t), "o_L") for t in ordered(facts.ends)]

    return PetriNet(
        places=places,
        transitions=[
            Transition(
                id=transition_id(alias),
                alias=alias,
                label=names[alias],
                frequency=facts.frequency[alias],
            )
            for alias in facts.activities
        ],
        arcs=[make_arc(source, target) for source, target in arcs],
    )


def mine_alpha(variants: list[tuple[Trace, int]]) -> MinerResult:
    """Jalankan Alpha Miner pada varian (terurut dari yang paling sering)."""
    started = perf_counter()
    facts, names = encode_log(variants)

    steps = [_event_log_step(facts), _activity_sets_step(facts, names)]
    steps.append(_directly_follows_step(facts))
    petri_net = PetriNet()
    search = PairSearch([], [], {}, False)
    stop_reason = None

    if len(facts.activities) > MAX_ACTIVITIES:
        stop_reason = (
            f"Event log memiliki {integer(len(facts.activities))} aktivitas, melebihi batas "
            f"pengaman {MAX_ACTIVITIES} aktivitas. Periksa apakah kolom activity "
            "sudah dipilih dengan benar."
        )
    else:
        footprint = build_footprint(facts.activities, facts.follows)
        steps.append(_footprint_step(facts, footprint))
        search = find_pairs(facts.activities, footprint)
        if search.limit_exceeded:
            stop_reason = (
                f"Jumlah pasangan X_L melebihi batas pengaman {integer(MAX_PAIRS)} pasangan. "
                "Terlalu banyak aktivitas yang saling # sehingga kombinasinya "
                "meledak."
            )

    if stop_reason:
        message = (
            f"Alpha Miner dihentikan sebelum selesai. {stop_reason} "
            "Petri net tidak dibentuk, karena hasil setengah jadi akan menyesatkan."
        )
        warnings = [MinerWarning(message=message, kind="other")]
        steps.append(
            Step(id="stopped", title="Perhitungan dihentikan", explanation=message)
        )
    else:
        petri_net = build_petri_net(facts, search.maximal, names)
        # Baru bisa disorot setelah petri net-nya benar-benar ada.
        steps[1].highlight.transitions = [
            transition_id(t) for t in ordered({*facts.starts, *facts.ends})
        ]
        diagnostics, warnings = _diagnostics_step(facts, footprint, petri_net)
        steps += [
            _x_l_step(search),
            _y_l_step(search),
            _places_step(petri_net),
            _arcs_step(petri_net),
            _petri_net_step(petri_net),
            diagnostics,
        ]

    _set_reveal(steps, petri_net)
    return MinerResult(
        algorithm="alpha",
        aliases=names,
        steps=steps,
        petri_net=petri_net,
        warnings=warnings,
        stats={
            "num_places": len(petri_net.places),
            "num_transitions": len(petri_net.transitions),
            "num_arcs": len(petri_net.arcs),
            "size_x_l": len(search.pairs),
            "size_y_l": len(search.maximal),
            "stopped_early": stop_reason is not None,
            "execution_time_ms": round((perf_counter() - started) * 1000, 2),
        },
    )


def _set_reveal(steps: list[Step], net: PetriNet) -> None:
    """Petri net tumbuh mengikuti langkah: T_L, lalu P_L, lalu F_L."""
    transitions = [t.id for t in net.transitions]
    stages = {
        "empty": Reveal(message=NOT_FORMED),
        "activity_sets": Reveal(transitions=transitions),
        "places": Reveal(transitions=transitions, places=[p.id for p in net.places]),
        "arcs": full_reveal(net),
    }
    stage = "empty"
    for step in steps:
        if step.id in stages:
            stage = step.id
        step.reveal = stages[stage].model_copy(deep=True)


# --------------------------------------------------------------------------
# Format tampilan
# --------------------------------------------------------------------------

def _pair_key(pair: Pair) -> tuple:
    left, right = pair
    return (
        len(left) + len(right),
        [alias_key(a) for a in ordered(left)],
        [alias_key(b) for b in ordered(right)],
    )


def format_trace(trace: Trace) -> str:
    return f"⟨{','.join(trace)}⟩"


def format_pair(pair: Pair) -> str:
    left, right = (",".join(ordered(side)) for side in pair)
    return f"({{{left}}},{{{right}}})"


# --------------------------------------------------------------------------
# Langkah perhitungan
# --------------------------------------------------------------------------

def _event_log_step(facts: LogFacts) -> Step:
    total = sum(count for _, count in facts.traces)
    top_trace, top_count = facts.traces[0]
    return Step(
        id="event_log",
        title="Event log sebagai kumpulan trace",
        explanation=(
            "Setiap case diringkas menjadi trace, yaitu urutan aktivitasnya menurut "
            "waktu. Supaya ringkas, nama aktivitas diganti alias huruf. Case dengan "
            "urutan yang sama digabung menjadi satu varian. Misalnya, "
            f"{format_trace(top_trace)} × {integer(top_count)} berarti urutan itu "
            f"diikuti oleh {integer(top_count)} case."
        ),
        formula="L = [σ₁ × n₁, σ₂ × n₂, ...]",
        formula_card=_event_log_card(facts),
        blocks=[
            table(
                "Varian dari yang paling sering",
                ["Varian", "Jumlah case", "Persentase"],
                [
                    [format_trace(trace), count, percent(count, total)]
                    for trace, count in facts.traces
                ],
            ),
        ],
    )


def _activity_sets_step(facts: LogFacts, names: dict[str, str]) -> Step:
    return Step(
        id="activity_sets",
        title="Himpunan aktivitas: T_L, T_I, dan T_O",
        explanation=(
            "T_L berisi semua aktivitas yang muncul di log; masing-masing akan "
            "menjadi satu transition. T_I berisi aktivitas yang pernah menjadi "
            "awal trace, dan T_O berisi aktivitas yang pernah menjadi akhir trace. "
            "Satu case saja sudah cukup untuk memasukkan aktivitas ke T_I atau T_O, "
            "jadi perhatikan jumlah case-nya di tabel: angka yang sangat kecil bisa "
            "jadi hanya noise."
        ),
        formula=(
            "T_L = {t | ∃σ∈L: t∈σ},  T_I = {t | ∃σ∈L: t = first(σ)},  "
            "T_O = {t | ∃σ∈L: t = last(σ)}"
        ),
        formula_card=_activity_sets_card(facts, names),
        blocks=[
            sets(
                T_L=facts.activities,
                T_I=ordered(facts.starts),
                T_O=ordered(facts.ends),
            ),
            table(
                "Alias dan peran setiap aktivitas",
                [
                    "Alias",
                    "Aktivitas",
                    "Jumlah event",
                    "Case yang dimulai di sini",
                    "Case yang berakhir di sini",
                ],
                [
                    [a, names[a], facts.frequency[a], facts.starts[a], facts.ends[a]]
                    for a in facts.activities
                ],
            ),
        ],
    )


def _directly_follows_step(facts: LogFacts) -> Step:
    ranked = sorted(
        facts.follows.items(),
        key=lambda item: (-item[1], alias_key(item[0][0]), alias_key(item[0][1])),
    )
    return Step(
        id="directly_follows",
        title="Relasi directly-follows (a > b)",
        explanation=(
            "a > b berarti ada trace yang di dalamnya b terjadi tepat setelah a. "
            "Frekuensinya ditampilkan sebagai informasi saja: Alpha Miner hanya "
            "melihat apakah relasi itu ADA atau TIDAK. Pasangan yang muncul satu "
            "kali diperlakukan sama dengan pasangan yang muncul ribuan kali. Inilah "
            "sebabnya Alpha Miner peka terhadap noise."
        ),
        formula="a > b  ⇔  ∃σ = ⟨t₁,...,tₙ⟩ ∈ L, ∃i: tᵢ = a dan tᵢ₊₁ = b",
        formula_card=_directly_follows_card(facts),
        blocks=[
            table(
                "Pasangan directly-follows",
                ["Relasi", "Frekuensi"],
                [[f"{a} > {b}", count] for (a, b), count in ranked],
            )
        ],
    )


def _footprint_step(facts: LogFacts, footprint: Footprint) -> Step:
    activities = facts.activities
    return Step(
        id="footprint",
        title="Footprint matrix",
        explanation=(
            "Setiap pasangan aktivitas dibandingkan dari dua arah, lalu diberi tepat "
            "satu relasi. Baca dari baris ke kolom: isi baris a kolom b adalah "
            "hubungan a terhadap b. Diagonal memperlihatkan hubungan aktivitas "
            "dengan dirinya sendiri: # berarti normal, || berarti aktivitas itu "
            "pernah berulang langsung (self-loop)."
        ),
        formula=(
            "a → b ⇔ a > b dan tidak b > a;  a || b ⇔ a > b dan b > a;  "
            "a # b ⇔ tidak a > b dan tidak b > a"
        ),
        formula_card=_footprint_card(facts, footprint),
        blocks=[
            TableBlock(
                caption="Footprint matrix",
                columns=["", *activities],
                rows=[[a, *(footprint[a, b] for b in activities)] for a in activities],
                cell_styles=[
                    [None, *(RELATION_STYLES[footprint[a, b]] for b in activities)]
                    for a in activities
                ],
            ),
            TableBlock(
                caption="Aturan penentuan relasi",
                columns=["Relasi", "a > b ada?", "b > a ada?", "Arti"],
                rows=[
                    [CAUSAL, "ya", "tidak", "a menyebabkan b (berurutan)"],
                    [REVERSE, "tidak", "ya", "b menyebabkan a (kebalikannya)"],
                    [PARALLEL, "ya", "ya", "a dan b dianggap paralel"],
                    [UNRELATED, "tidak", "tidak", "tidak pernah bersebelahan"],
                ],
                cell_styles=[
                    [style, None, None, None] for style in RELATION_STYLES.values()
                ],
            ),
        ],
    )


def _x_l_step(search: PairSearch) -> Step:
    blocks = [sets(X_L=map(format_pair, search.pairs))]
    if search.rejected:
        blocks.append(
            table(
                f"Contoh kandidat yang ditolak (maksimal {MAX_REJECTED_EXAMPLES})",
                ["Kandidat", "Alasan ditolak"],
                [[format_pair(pair), why] for pair, why in search.rejected.items()],
            )
        )
    return Step(
        id="x_l",
        title="Mencari pasangan kandidat place (X_L)",
        explanation=(
            "Place menghubungkan sekelompok aktivitas A dengan sekelompok aktivitas "
            "B. Pasangan (A,B) sah bila setiap anggota A menyebabkan (→) setiap "
            "anggota B, sedangkan sesama anggota A saling # dan sesama anggota B "
            "juga saling #. Pencarian dimulai dari pasangan terkecil ({a},{b}) "
            "dengan a → b, lalu diperbesar satu anggota demi satu selama syaratnya "
            "masih terpenuhi."
        ),
        formula=(
            "X_L = {(A,B) | A,B ≠ ∅, ∀a∈A ∀b∈B: a → b, "
            "∀a₁,a₂∈A: a₁ # a₂, ∀b₁,b₂∈B: b₁ # b₂}"
        ),
        formula_card=_x_l_card(search),
        blocks=blocks,
    )


def _y_l_step(search: PairSearch) -> Step:
    maximal = set(search.maximal)
    discarded = [pair for pair in search.pairs if pair not in maximal]
    blocks = [sets(Y_L=map(format_pair, search.maximal))]
    if discarded:
        blocks.append(
            table(
                "Pasangan X_L yang dibuang",
                ["Dibuang", "Sudah tercakup oleh"],
                [
                    [
                        format_pair((left, right)),
                        ", ".join(
                            format_pair(big)
                            for big in search.maximal
                            if left <= big[0] and right <= big[1]
                        ),
                    ]
                    # Yang tidak ditampilkan tidak perlu dicari pencakupnya.
                    for left, right in discarded[:MAX_DISPLAY_ITEMS]
                ],
            )
        )
        if len(discarded) > MAX_DISPLAY_ITEMS:
            blocks.append(
                TextBlock(
                    content=(
                        f"Total {len(discarded)} pasangan dibuang; tabel hanya "
                        f"menampilkan {MAX_DISPLAY_ITEMS} yang pertama."
                    )
                )
            )
    else:
        blocks.append(
            TextBlock(content="Tidak ada yang dibuang: semua pasangan sudah maksimal.")
        )
    return Step(
        id="y_l",
        title="Menyisakan pasangan maksimal (Y_L)",
        explanation=(
            "Banyak pasangan X_L hanyalah bagian dari pasangan yang lebih besar. "
            "Kalau semuanya dijadikan place, petri net penuh place yang mubazir. "
            "Karena itu hanya pasangan terbesar yang disimpan, yaitu yang tidak "
            "termuat di pasangan lain. Setiap anggota Y_L akan menjadi satu place."
        ),
        formula=(
            "Y_L = {(A,B)∈X_L | ∀(A',B')∈X_L: A⊆A' dan B⊆B' ⇒ (A,B) = (A',B')}"
        ),
        formula_card=_y_l_card(search),
        blocks=blocks,
        highlight=Highlight(
            places=[f"p{number}" for number in range(1, len(search.maximal) + 1)]
        ),
    )


def _places_step(net: PetriNet) -> Step:
    alias_of = {t.id: t.alias for t in net.transitions}
    inputs = {p.id: [] for p in net.places}
    outputs = {p.id: [] for p in net.places}
    for arc in net.arcs:
        if arc.source in outputs:
            outputs[arc.source].append(alias_of[arc.target])
        else:
            inputs[arc.target].append(alias_of[arc.source])
    return Step(
        id="places",
        title="Menentukan place (P_L)",
        explanation=(
            "Setiap pasangan (A,B) di Y_L menjadi satu place p(A,B): terisi token "
            "setelah salah satu aktivitas A selesai, dan tokennya dipakai oleh salah "
            "satu aktivitas B. Ditambah dua place khusus: i_L sebagai titik awal "
            "proses dan o_L sebagai titik akhir. Nama place mengikuti isinya: "
            "p({a},{b,e}) berarti place di antara a dan pilihan b atau e."
        ),
        formula="P_L = {p(A,B) | (A,B)∈Y_L} ∪ {i_L, o_L}",
        formula_card=_places_card(net),
        blocks=[
            table(
                "Daftar place",
                ["Id", "Place", "Diisi oleh", "Dipakai oleh"],
                [
                    [
                        p.id,
                        p.label,
                        ", ".join(inputs[p.id]) or "(awal proses)",
                        ", ".join(outputs[p.id]) or "(akhir proses)",
                    ]
                    for p in net.places
                ],
            )
        ],
        highlight=Highlight(places=[p.id for p in net.places]),
    )


def _arcs_step(net: PetriNet) -> Step:
    labels = {p.id: p.label for p in net.places}
    labels |= {t.id: t.alias for t in net.transitions}
    return Step(
        id="arcs",
        title="Menghubungkan place dan transition (F_L)",
        explanation=(
            "Untuk setiap place p(A,B), tarik panah dari semua aktivitas A ke place "
            "itu, lalu dari place itu ke semua aktivitas B. Terakhir, i_L "
            "dihubungkan ke semua aktivitas awal (T_I) dan semua aktivitas akhir "
            "(T_O) dihubungkan ke o_L."
        ),
        formula=(
            "F_L = {(a,p(A,B)) | (A,B)∈Y_L, a∈A} ∪ {(p(A,B),b) | (A,B)∈Y_L, b∈B} "
            "∪ {(i_L,t) | t∈T_I} ∪ {(t,o_L) | t∈T_O}"
        ),
        formula_card=_arcs_card(net),
        blocks=[
            sets(F_L=(f"({labels[a.source]}, {labels[a.target]})" for a in net.arcs))
        ],
        highlight=Highlight(arcs=[a.id for a in net.arcs]),
    )


def _petri_net_step(net: PetriNet) -> Step:
    return Step(
        id="petri_net",
        title="Petri net akhir",
        explanation=(
            "Hasil akhir adalah gabungan ketiganya: transition (kotak) adalah "
            "aktivitas, place (lingkaran) adalah kondisi di antara aktivitas, dan arc "
            "(panah) menunjukkan aliran token. Sebuah transition hanya bisa berjalan "
            "bila semua place yang masuk ke transition itu berisi token."
        ),
        formula="α(L) = (P_L, T_L, F_L)",
        formula_card=_petri_net_card(net),
        blocks=[
            TextBlock(
                content=(
                    f"Petri net terdiri dari {len(net.places)} place, "
                    f"{len(net.transitions)} transition, dan {len(net.arcs)} arc."
                )
            ),
            table(
                "Daftar transition",
                ["Alias", "Aktivitas", "Jumlah event"],
                [[t.alias, t.label, t.frequency] for t in net.transitions],
            ),
        ],
    )


def _diagnostics_step(
    facts: LogFacts, footprint: Footprint, net: PetriNet
) -> tuple[Step, list[MinerWarning]]:
    """Cari bagian model yang tidak bisa dipercaya beserta penyebabnya."""
    warnings: list[MinerWarning] = []

    def warn(kind: WarningKind, message: str, transitions: Iterable[str]) -> None:
        related = Highlight(transitions=sorted(set(transitions), key=alias_key))
        warnings.append(MinerWarning(message=message, kind=kind, related=related))

    blocks: list = []
    highlighted: set[str] = set()

    sources = {arc.source for arc in net.arcs}
    targets = {arc.target for arc in net.arcs}
    no_input = [t for t in net.transitions if t.id not in targets]
    no_output = [t for t in net.transitions if t.id not in sources]
    if no_input:
        warn(
            "structural",
            f"Transition tanpa place input: {_names(no_input)}. Menurut model, "
            "aktivitas ini boleh terjadi kapan saja dan berapa kali saja, sehingga "
            "urutannya tidak bisa dipercaya.",
            [t.id for t in no_input],
        )
    if no_output:
        warn(
            "structural",
            f"Transition tanpa place output: {_names(no_output)}. Menurut model, "
            "selesainya aktivitas ini tidak memengaruhi langkah berikutnya.",
            [t.id for t in no_output],
        )
    if no_input or no_output:
        highlighted |= {t.id for t in [*no_input, *no_output]}
        blocks.append(
            table(
                "Transition yang tidak terhubung lengkap",
                ["Alias", "Aktivitas", "Masalah"],
                [[t.alias, t.label, "tanpa place input"] for t in no_input]
                + [[t.alias, t.label, "tanpa place output"] for t in no_output],
            )
        )

    self_loops = [a for a in facts.activities if facts.follows[a, a]]
    if self_loops:
        highlighted |= {transition_id(a) for a in self_loops}
        listing = ", ".join(self_loops)
        warn(
            "other",
            f"Self-loop terdeteksi pada {listing}: aktivitas ini pernah terjadi dua "
            "kali berturut-turut. Alpha Miner tidak bisa memodelkan self-loop, "
            "sehingga aktivitas ini tidak terhubung ke place mana pun di Y_L.",
            map(transition_id, self_loops),
        )
        blocks.append(
            table(
                "Self-loop (a > a)",
                ["Aktivitas", "Frekuensi"],
                [[a, facts.follows[a, a]] for a in self_loops],
            )
        )

    if facts.short_loops:
        loops = sorted(
            facts.short_loops.items(),
            key=lambda item: (-item[1], alias_key(item[0][0]), alias_key(item[0][1])),
        )
        listing = ", ".join(limited(format_trace((a, b, a)) for (a, b), _ in loops))
        highlighted |= {transition_id(x) for pair, _ in loops for x in pair}
        warn(
            "other",
            f"Loop panjang 2 terdeteksi: {listing}. Alpha Miner keliru menganggap "
            "kedua aktivitas itu paralel (||), padahal sebenarnya berulang "
            "bergantian.",
            [transition_id(x) for pair, _ in loops for x in pair],
        )
        blocks.append(
            table(
                "Loop panjang 2 (pola a,b,a)",
                ["Pola", "Frekuensi"],
                [[format_trace((a, b, a)), count] for (a, b), count in loops],
            )
        )

    noisy = _noisy_parallel_pairs(facts, footprint)
    if noisy:
        groups = []
        for reason in (LOPSIDED, BOTH_RARE):
            pairs = [f"{p.a} {PARALLEL} {p.b}" for p in noisy if reason in p.reasons]
            if pairs:
                groups.append(f"{', '.join(limited(pairs))} ({reason})")
        warn(
            "noise",
            f"Kemungkinan noise: {'; '.join(groups)}. Pasangan ini dianggap paralel "
            "karena Alpha Miner tidak melihat frekuensi: segelintir case dengan "
            "urutan tertukar sudah cukup untuk menghapus hubungan → dan place-nya "
            "dari model. Bandingkan dengan Heuristic Miner yang bisa menyaringnya.",
            [transition_id(x) for p in noisy for x in (p.a, p.b)],
        )
        blocks.append(
            table(
                "Pasangan || yang kemungkinan noise",
                ["Pasangan", "Arah dominan", "Arah jarang", "Rasio", "Alasan"],
                [
                    [
                        f"{p.a} {PARALLEL} {p.b}",
                        f"{p.a} > {p.b}: {integer(p.common)}",
                        f"{p.b} > {p.a}: {integer(p.rare)}",
                        percent(p.rare, p.common),
                        "; ".join(p.reasons),
                    ]
                    for p in noisy
                ],
            )
        )

    if not warnings:
        blocks.append(
            TextBlock(content="Tidak ditemukan masalah dari pemeriksaan di atas.")
        )
    step = Step(
        id="diagnostics",
        title="Diagnostik: seberapa bisa dipercaya model ini?",
        explanation=(
            "Alpha Miner mengasumsikan event log lengkap dan bebas noise. Langkah "
            "ini memeriksa tanda-tanda bahwa asumsi itu tidak terpenuhi: transition "
            "yang tidak terhubung lengkap, loop pendek yang tidak bisa dimodelkan, "
            "dan pasangan paralel yang sebenarnya hanya noise."
        ),
        blocks=blocks,
        highlight=Highlight(transitions=sorted(highlighted, key=alias_key)),
    )
    return step, warnings


@dataclass(frozen=True)
class NoisyPair:
    a: str
    b: str
    common: int  # frekuensi a > b, arah yang lebih sering
    rare: int  # frekuensi b > a
    reasons: list[str]


def _noisy_parallel_pairs(facts: LogFacts, footprint: Footprint) -> list[NoisyPair]:
    """Pasangan || yang timpang, atau yang kedua arahnya sama-sama jarang."""
    result = []
    # combinations() melewati a || a, yang sudah dilaporkan sebagai self-loop.
    for a, b in combinations(facts.activities, 2):
        if footprint[a, b] != PARALLEL:
            continue
        if facts.follows[b, a] > facts.follows[a, b]:
            a, b = b, a
        common, rare = facts.follows[a, b], facts.follows[b, a]
        reasons = []
        if rare < NOISE_RATIO * common:
            reasons.append(LOPSIDED)
        if common + rare < RARE_PAIR_RATIO * facts.num_cases:
            reasons.append(BOTH_RARE)
        if reasons:
            result.append(NoisyPair(a, b, common, rare, reasons))
    return result


def _names(transitions: list[Transition]) -> str:
    return ", ".join(f"{t.alias} ({t.label})" for t in transitions)


# --------------------------------------------------------------------------
# Kartu rumus: setiap bagian rumus, cara membacanya, dan contoh dari data
# --------------------------------------------------------------------------

def _event_log_card(facts: LogFacts) -> FormulaCard:
    shown = ", ".join(f"{format_trace(t)} × {integer(n)}" for t, n in facts.traces[:2])
    more = ", ..." if len(facts.traces) > 2 else ""
    return formula_card(
        [
            FormulaPart(
                expression="L = [σ₁ × n₁, σ₂ × n₂, ...]",
                reading=(
                    "Event log L ditulis sebagai daftar varian. Setiap varian adalah "
                    "satu trace σ (urutan aktivitas), diikuti n, yaitu jumlah case "
                    "yang menjalani urutan itu."
                ),
                example=(
                    f"L = [{shown}{more}]: {integer(len(facts.traces))} varian dari "
                    f"{integer(facts.num_cases)} case."
                ),
            )
        ],
        ["L", "σ", "⟨ ⟩", "×"],
    )


def _boundary_example(
    counts: Counter, names: dict[str, str], total: int, side: str
) -> str:
    """Contoh T_I (side "dimulai") atau T_O (side "diakhiri")."""
    label = "T_I" if side == "dimulai" else "T_O"
    members = ordered(counts)
    result = f"jadi {label} = {set_text(members)}"
    if len(members) == 1:
        a = members[0]
        return f"semua {integer(total)} case {side} dengan {a} ({names[a]}), {result}"
    ranked = sorted(members, key=lambda a: (-counts[a], alias_key(a)))
    parts = [f"{integer(counts[a])} case dengan {a} ({names[a]})" for a in ranked]
    return f"{listing(parts)}, {result}. Satu case saja sudah cukup untuk masuk {label}."


def _activity_sets_card(facts: LogFacts, names: dict[str, str]) -> FormulaCard:
    total = facts.num_cases
    return formula_card(
        [
            FormulaPart(
                expression="T_L = { t | ∃σ ∈ L : t ∈ σ }",
                reading=(
                    "T_L berisi setiap aktivitas t yang muncul di setidaknya satu "
                    "trace σ dalam log L."
                ),
                example=(
                    f"{integer(len(facts.activities))} aktivitas muncul di log, "
                    f"jadi T_L = {set_text(facts.activities)}"
                ),
            ),
            FormulaPart(
                expression="T_I = { t | ∃σ ∈ L : t = first(σ) }",
                reading=(
                    "T_I berisi setiap aktivitas t yang menjadi aktivitas PERTAMA di "
                    "setidaknya satu trace σ dalam log L."
                ),
                example=_boundary_example(facts.starts, names, total, "dimulai"),
            ),
            FormulaPart(
                expression="T_O = { t | ∃σ ∈ L : t = last(σ) }",
                reading=(
                    "T_O berisi setiap aktivitas t yang menjadi aktivitas TERAKHIR di "
                    "setidaknya satu trace σ dalam log L."
                ),
                example=_boundary_example(facts.ends, names, total, "diakhiri"),
            ),
        ],
        [
            "{ | }", "t", "∃", "σ", "∈", "L", ":",
            ("first(σ), last(σ)", "aktivitas pertama dan terakhir di trace σ"),
        ],
    )


def _directly_follows_card(facts: LogFacts) -> FormulaCard:
    ranked = sorted(
        facts.follows.items(),
        key=lambda item: (-item[1], alias_key(item[0][0]), alias_key(item[0][1])),
    )
    if not ranked:
        example = "Tidak ada trace dengan dua aktivitas atau lebih, jadi tidak ada relasi >."
    else:
        (a, b), count = ranked[0]
        example = f"{a} > {b} terjadi {integer(count)} kali (paling sering)"
        (x, y), rare = ranked[-1]
        if rare < count:
            example += (
                f", sedangkan {x} > {y} hanya {integer(rare)} kali. Bagi Alpha Miner "
                "keduanya sama: relasinya ADA."
            )
        else:
            example += f", jadi {a} > {b} ADA."
    return formula_card(
        [
            FormulaPart(
                expression="a > b  ⇔  ∃σ = ⟨t₁, …, tₙ⟩ ∈ L, ∃i : tᵢ = a dan tᵢ₊₁ = b",
                reading=(
                    "a > b berlaku bila ada setidaknya satu trace σ di L dan satu "
                    "posisi i, dengan aktivitas ke-i adalah a dan aktivitas tepat "
                    "sesudahnya (ke-i+1) adalah b."
                ),
                example=example,
            )
        ],
        [">", "⇔", "∃", "σ", "⟨ ⟩", "∈", "L", ("tᵢ", "aktivitas ke-i di trace σ")],
    )


def _footprint_card(facts: LogFacts, footprint: Footprint) -> FormulaCard:
    pairs = [(a, b) for a in facts.activities for b in facts.activities if a != b]
    follows = facts.follows

    def first(relation: str) -> tuple[str, str] | None:
        return next((p for p in pairs if footprint[p] == relation), None)

    causal, parallel, unrelated = first(CAUSAL), first(PARALLEL), first(UNRELATED)
    if causal:
        a, b = causal
        causal_text = (
            f"{a} > {b} terjadi {integer(follows[a, b])} kali, {b} > {a} tidak pernah, "
            f"jadi {a} → {b}"
        )
    else:
        causal_text = "Tidak ada pasangan → di data ini."
    if parallel:
        a, b = parallel
        forward, backward = follows[a, b], follows[b, a]
        parallel_text = (
            f"{a} > {b} terjadi {integer(forward)} kali dan {b} > {a} terjadi "
            f"{integer(backward)} kali, jadi {a} || {b}"
        )
        common, rare = max(forward, backward), min(forward, backward)
        if rare < NOISE_RATIO * common:
            parallel_text += (
                f". Arah yang jarang hanya {percent(rare, common)} dari arah "
                "sebaliknya, jadi kemungkinan besar ini noise, bukan paralel sungguhan."
            )
    else:
        parallel_text = "Tidak ada pasangan || di data ini."
    if unrelated:
        a, b = unrelated
        unrelated_text = f"{a} dan {b} tidak pernah bersebelahan, jadi {a} # {b}"
    else:
        unrelated_text = "Semua pasangan pernah bersebelahan, jadi tidak ada #."
    return formula_card(
        [
            FormulaPart(
                expression="a → b  ⇔  a > b dan tidak b > a",
                reading=(
                    "a menyebabkan b bila b pernah langsung mengikuti a, tetapi a "
                    "tidak pernah langsung mengikuti b."
                ),
                example=causal_text,
            ),
            FormulaPart(
                expression="a || b  ⇔  a > b dan b > a",
                reading=(
                    "a dan b dianggap paralel bila keduanya pernah saling mengikuti, "
                    "dari dua arah. Satu kejadian di tiap arah sudah cukup."
                ),
                example=parallel_text,
            ),
            FormulaPart(
                expression="a # b  ⇔  tidak a > b dan tidak b > a",
                reading="a dan b tidak berhubungan bila tidak pernah bersebelahan.",
                example=unrelated_text,
            ),
        ],
        ["→", "||", "#", ">", "⇔"],
    )


def _x_l_card(search: PairSearch) -> FormulaCard:
    if search.pairs:
        big = max(search.pairs, key=lambda pair: len(pair[0]) + len(pair[1]))
        left, right = (ordered(side) for side in big)
        name = format_pair(big)
        summary = (
            f"{integer(len(search.pairs))} pasangan memenuhi ketiga syarat, "
            f"misalnya {name}."
        )
        causal = listing([f"{a} → {b}" for a in left for b in right], limit=4)
        condition1 = f"{causal}, jadi syarat (1) terpenuhi untuk {name}"

        def same_side(members: list[str], label: str) -> str:
            if len(members) == 1:
                return (
                    f"di {name}, {label} = {set_text(members)} hanya berisi satu "
                    "aktivitas, jadi syarat ini otomatis terpenuhi"
                )
            relations = listing(
                [f"{x} # {y}" for x, y in combinations(members, 2)], limit=4
            )
            return f"di {name}, {relations}, jadi syarat ini terpenuhi"

        condition2, condition3 = same_side(left, "A"), same_side(right, "B")
    else:
        summary = "Tidak ada pasangan yang memenuhi syarat."
        condition1 = condition2 = condition3 = None
    if search.rejected:
        pair, reason = next(iter(search.rejected.items()))
        summary += f" Contoh yang ditolak: {format_pair(pair)}, karena {reason}."
    return formula_card(
        [
            FormulaPart(
                expression="X_L = { (A,B) | A ≠ ∅, B ≠ ∅, syarat (1), (2), dan (3) }",
                reading=(
                    "X_L berisi semua pasangan kelompok aktivitas (A,B) yang tidak "
                    "kosong dan memenuhi tiga syarat di bawah. Setiap pasangan adalah "
                    "calon place: A adalah aktivitas sebelum place, B sesudahnya."
                ),
                example=summary,
            ),
            FormulaPart(
                expression="(1)  ∀a ∈ A, ∀b ∈ B : a → b",
                reading="Setiap aktivitas di A menyebabkan setiap aktivitas di B.",
                example=condition1,
            ),
            FormulaPart(
                expression="(2)  ∀a₁, a₂ ∈ A : a₁ # a₂",
                reading=(
                    "Sesama anggota A tidak pernah bersebelahan. Artinya, aktivitas "
                    "di A adalah alternatif (hanya salah satu yang terjadi), bukan "
                    "urutan."
                ),
                example=condition2,
            ),
            FormulaPart(
                expression="(3)  ∀b₁, b₂ ∈ B : b₁ # b₂",
                reading="Sesama anggota B juga tidak pernah bersebelahan.",
                example=condition3,
            ),
        ],
        ["{ | }", "A, B", "∅", "≠", "∀", "∈", ":", "→", "#"],
    )


def _y_l_card(search: PairSearch) -> FormulaCard:
    maximal = set(search.maximal)
    discarded = [pair for pair in search.pairs if pair not in maximal]
    sizes = (
        f"dari {integer(len(search.pairs))} pasangan X_L tersisa "
        f"{integer(len(search.maximal))} di Y_L"
    )
    if discarded:
        left, right = discarded[0]
        cover = next(
            big for big in search.maximal if left <= big[0] and right <= big[1]
        )
        example = (
            f"{format_pair(discarded[0])} termuat di {format_pair(cover)}, jadi "
            f"dibuang. Secara keseluruhan, {sizes}."
        )
    else:
        example = f"Tidak ada pasangan yang termuat di pasangan lain, jadi Y_L = X_L: {sizes}."
    return formula_card(
        [
            FormulaPart(
                expression=(
                    "Y_L = { (A,B) ∈ X_L | ∀(A′,B′) ∈ X_L : A ⊆ A′ dan B ⊆ B′  ⇒  "
                    "(A,B) = (A′,B′) }"
                ),
                reading=(
                    "Pasangan (A,B) dari X_L disimpan hanya bila tidak termuat di "
                    "pasangan lain yang lebih besar: kalau ada (A′,B′) yang memuat A "
                    "sekaligus B, pasangan itu harus (A,B) sendiri."
                ),
                example=example,
            )
        ],
        [
            "{ | }", "∈", "∀", ":", "⊆", ("⇒", "maka"),
            ("A′, B′", "pasangan lain di X_L yang dibandingkan"),
        ],
    )


def _places_card(net: PetriNet) -> FormulaCard:
    middle = [p.label for p in net.places if p.type == "normal"]
    count = integer(len(middle))
    sample = f", misalnya {middle[0]}" if middle else ""
    return formula_card(
        [
            FormulaPart(
                expression="P_L = { p(A,B) | (A,B) ∈ Y_L } ∪ { i_L, o_L }",
                reading=(
                    "Setiap pasangan (A,B) di Y_L menjadi satu place p(A,B). Lalu "
                    "ditambah dua place khusus: i_L tempat token pertama berada, dan "
                    "o_L tempat token berakhir."
                ),
                example=(
                    f"{count} pasangan Y_L menjadi {count} place{sample}; ditambah "
                    f"i_L dan o_L, jadi {integer(len(net.places))} place."
                ),
            )
        ],
        ["{ | }", "p(A,B)", "∈", "∪", "i_L, o_L"],
    )


def _arcs_card(net: PetriNet) -> FormulaCard:
    labels = {p.id: p.label for p in net.places}
    labels |= {t.id: t.alias for t in net.transitions}
    middle = {p.id for p in net.places if p.type == "normal"}
    groups: list[list[str]] = [[], [], [], []]
    for arc in net.arcs:
        if arc.source == "i_L":
            group = 2
        elif arc.target == "o_L":
            group = 3
        else:
            group = 0 if arc.target in middle else 1
        groups[group].append(f"({labels[arc.source]}, {labels[arc.target]})")

    def sample(group: list[str]) -> str:
        return f"{integer(len(group))} arc: {listing(group)}" if group else "tidak ada"

    total = " + ".join(integer(len(group)) for group in groups)
    return formula_card(
        [
            FormulaPart(
                expression="F_L = F₁ ∪ F₂ ∪ F₃ ∪ F₄",
                reading="Arc dikumpulkan dari empat aturan di bawah, lalu digabung.",
                example=f"{total} = {integer(len(net.arcs))} arc",
            ),
            FormulaPart(
                expression="F₁ = { (a, p(A,B)) | (A,B) ∈ Y_L, a ∈ A }",
                reading="Dari setiap aktivitas a di A, tarik arc ke place p(A,B).",
                example=sample(groups[0]),
            ),
            FormulaPart(
                expression="F₂ = { (p(A,B), b) | (A,B) ∈ Y_L, b ∈ B }",
                reading="Dari place p(A,B), tarik arc ke setiap aktivitas b di B.",
                example=sample(groups[1]),
            ),
            FormulaPart(
                expression="F₃ = { (i_L, t) | t ∈ T_I }",
                reading="Dari place awal i_L, tarik arc ke setiap aktivitas awal.",
                example=sample(groups[2]),
            ),
            FormulaPart(
                expression="F₄ = { (t, o_L) | t ∈ T_O }",
                reading="Dari setiap aktivitas akhir, tarik arc ke place akhir o_L.",
                example=sample(groups[3]),
            ),
        ],
        ["∪", "{ | }", "∈", "p(A,B)", "i_L, o_L"],
    )


def _petri_net_card(net: PetriNet) -> FormulaCard:
    return formula_card(
        [
            FormulaPart(
                expression="α(L) = (P_L, T_L, F_L)",
                reading=(
                    "Hasil Alpha Miner untuk log L adalah petri net yang dibentuk "
                    "dari tiga himpunan tadi: place (P_L), transition (T_L), dan arc "
                    "(F_L)."
                ),
                example=(
                    f"α(L) = ({integer(len(net.places))} place, "
                    f"{integer(len(net.transitions))} transition, "
                    f"{integer(len(net.arcs))} arc)"
                ),
            )
        ],
        [("α(L)", "hasil Alpha Miner untuk log L"), "L"],
    )
