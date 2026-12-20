"""Alpha Miner (van der Aalst dkk., 2004), ditulis sendiri langkah demi langkah.

Bagian pertama file ini berisi algoritmanya, bagian kedua mengubah setiap hasil
antara menjadi `Step` yang bisa dibaca pengguna.
"""

from collections import Counter, deque
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from itertools import combinations, product
from time import perf_counter

from app.core.aliases import alias_key, build_aliases
from app.core.eventlog import Trace
from app.core.petri_net import Arc, PetriNet, Place, Transition
from app.core.steps import (
    Highlight,
    MinerResult,
    SetItem,
    SetsBlock,
    Step,
    TableBlock,
    TextBlock,
)

# Batas pengaman: jumlah pasangan X_L bisa tumbuh eksponensial.
MAX_ACTIVITIES = 30
MAX_PAIRS = 5_000

MAX_REJECTED_EXAMPLES = 50
MAX_DISPLAY_ITEMS = 100  # batas baris/anggota yang ditampilkan per blok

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
class LogFacts:
    """Semua yang perlu diketahui Alpha Miner dari event log (dalam alias)."""

    traces: list[tuple[Trace, int]]
    activities: list[str]  # T_L
    frequency: Counter[str]  # jumlah event per aktivitas
    starts: Counter[str]  # T_I beserta jumlah case
    ends: Counter[str]  # T_O beserta jumlah case
    follows: Counter[tuple[str, str]]  # a > b beserta frekuensinya
    short_loops: Counter[tuple[str, str]]  # pola a,b,a


@dataclass(frozen=True)
class PairSearch:
    pairs: list[Pair]  # X_L
    maximal: list[Pair]  # Y_L
    rejected: dict[Pair, str]  # contoh kandidat gagal -> alasannya
    limit_exceeded: bool


def collect_facts(traces: list[tuple[Trace, int]]) -> LogFacts:
    frequency, starts, ends = Counter(), Counter(), Counter()
    follows, short_loops = Counter(), Counter()
    for trace, count in traces:
        starts[trace[0]] += count
        ends[trace[-1]] += count
        for activity in trace:
            frequency[activity] += count
        for a, b in zip(trace, trace[1:]):
            follows[a, b] += count
        for a, b, c in zip(trace, trace[1:], trace[2:]):
            if a == c and a != b:
                short_loops[a, b] += count
    activities = sorted(frequency, key=alias_key)
    return LogFacts(traces, activities, frequency, starts, ends, follows, short_loops)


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
    for member in _ordered(same_side):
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
    arcs = [("i_L", _transition_id(t)) for t in _ordered(facts.starts)]
    for number, (left, right) in enumerate(maximal, start=1):
        place_id = f"p{number}"
        label = f"p_{format_pair((left, right))}"
        places.append(Place(id=place_id, label=label, type="normal"))
        arcs += [(_transition_id(a), place_id) for a in _ordered(left)]
        arcs += [(place_id, _transition_id(b)) for b in _ordered(right)]
    places.append(Place(id="o_L", label="o_L", type="sink"))
    arcs += [(_transition_id(t), "o_L") for t in _ordered(facts.ends)]

    return PetriNet(
        places=places,
        transitions=[
            Transition(
                id=_transition_id(alias),
                alias=alias,
                label=names[alias],
                frequency=facts.frequency[alias],
            )
            for alias in facts.activities
        ],
        arcs=[Arc(id=f"{s}->{t}", source=s, target=t) for s, t in arcs],
    )


def mine_alpha(variants: list[tuple[Trace, int]]) -> MinerResult:
    """Jalankan Alpha Miner pada varian (terurut dari yang paling sering)."""
    started = perf_counter()
    alias_of = build_aliases(variants)
    names = {alias: name for name, alias in alias_of.items()}
    facts = collect_facts(
        [(tuple(alias_of[name] for name in trace), count) for trace, count in variants]
    )

    steps = [_event_log_step(facts), _activity_sets_step(facts, names)]
    steps.append(_directly_follows_step(facts))
    petri_net = PetriNet()
    search = PairSearch([], [], {}, False)
    stop_reason = None

    if len(facts.activities) > MAX_ACTIVITIES:
        stop_reason = (
            f"Event log memiliki {len(facts.activities)} aktivitas, melebihi batas "
            f"pengaman {MAX_ACTIVITIES} aktivitas. Periksa apakah kolom activity "
            "sudah dipilih dengan benar."
        )
    else:
        footprint = build_footprint(facts.activities, facts.follows)
        steps.append(_footprint_step(facts, footprint))
        search = find_pairs(facts.activities, footprint)
        if search.limit_exceeded:
            stop_reason = (
                f"Jumlah pasangan X_L melebihi batas pengaman {MAX_PAIRS} pasangan. "
                "Terlalu banyak aktivitas yang saling # sehingga kombinasinya "
                "meledak."
            )

    if stop_reason:
        warnings = [
            f"Alpha Miner dihentikan sebelum selesai. {stop_reason} "
            "Petri net tidak dibentuk, karena hasil setengah jadi akan menyesatkan."
        ]
        steps.append(
            Step(id="stopped", title="Perhitungan dihentikan", explanation=warnings[0])
        )
    else:
        petri_net = build_petri_net(facts, search.maximal, names)
        # Baru bisa disorot setelah petri net-nya benar-benar ada.
        steps[1].highlight.transitions = [
            _transition_id(t) for t in _ordered({*facts.starts, *facts.ends})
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


# --------------------------------------------------------------------------
# Format tampilan
# --------------------------------------------------------------------------

def _ordered(aliases: Iterable[str]) -> list[str]:
    return sorted(aliases, key=alias_key)


def _pair_key(pair: Pair) -> tuple:
    left, right = pair
    return (
        len(left) + len(right),
        [alias_key(a) for a in _ordered(left)],
        [alias_key(b) for b in _ordered(right)],
    )


def format_pair(pair: Pair) -> str:
    left, right = (",".join(_ordered(side)) for side in pair)
    return f"({{{left}}},{{{right}}})"


def _transition_id(alias: str) -> str:
    return f"t_{alias}"


def _percent(part: int, total: int) -> str:
    percentage = 100 * part / total
    if 0 < percentage < 0.01:
        return "<0,01%"  # "0,00%" akan terbaca seolah tidak pernah terjadi
    return f"{percentage:.2f}%".replace(".", ",")


def _limited(items: Iterable[str]) -> list[str]:
    items = list(items)
    hidden = len(items) - MAX_DISPLAY_ITEMS
    if hidden <= 0:
        return items
    return [*items[:MAX_DISPLAY_ITEMS], f"... dan {hidden} lainnya"]


def _table(caption: str, columns: list[str], rows: list[list]) -> TableBlock:
    if len(rows) > MAX_DISPLAY_ITEMS:
        caption += f" (ditampilkan {MAX_DISPLAY_ITEMS} dari {len(rows)} baris)"
    return TableBlock(caption=caption, columns=columns, rows=rows[:MAX_DISPLAY_ITEMS])


def _sets(**items: Iterable[str]) -> SetsBlock:
    return SetsBlock(
        items=[SetItem(label=k, value=_limited(v)) for k, v in items.items()]
    )


# --------------------------------------------------------------------------
# Langkah perhitungan
# --------------------------------------------------------------------------

def _event_log_step(facts: LogFacts) -> Step:
    total = sum(count for _, count in facts.traces)
    labels = [f"<{','.join(trace)}>" for trace, _ in facts.traces]
    counts = [count for _, count in facts.traces]
    multiset = ", ".join(
        _limited(f"{label}^{count}" for label, count in zip(labels, counts))
    )
    return Step(
        id="event_log",
        title="Event log sebagai kumpulan trace",
        explanation=(
            "Setiap case diringkas menjadi trace, yaitu urutan aktivitasnya menurut "
            "waktu. Supaya ringkas, nama aktivitas diganti alias huruf. Case dengan "
            "urutan yang sama digabung menjadi satu varian; angka setelah tanda ^ "
            "adalah jumlah case yang mengikuti varian itu."
        ),
        formula="L = [σ₁^n₁, σ₂^n₂, ...]",
        blocks=[
            TextBlock(content=f"L = [{multiset}]"),
            _table(
                "Varian dari yang paling sering",
                ["No", "Trace", "Jumlah case", "Persentase"],
                [
                    [number, label, count, _percent(count, total)]
                    for number, (label, count) in enumerate(zip(labels, counts), 1)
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
        blocks=[
            _sets(
                T_L=facts.activities,
                T_I=_ordered(facts.starts),
                T_O=_ordered(facts.ends),
            ),
            _table(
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
        formula="a > b  ⇔  ∃σ = <t₁,...,tₙ> ∈ L, ∃i: tᵢ = a dan tᵢ₊₁ = b",
        blocks=[
            _table(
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
    blocks = [_sets(X_L=map(format_pair, search.pairs))]
    if search.rejected:
        blocks.append(
            _table(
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
        blocks=blocks,
    )


def _y_l_step(search: PairSearch) -> Step:
    maximal = set(search.maximal)
    discarded = [pair for pair in search.pairs if pair not in maximal]
    blocks = [_sets(Y_L=map(format_pair, search.maximal))]
    if discarded:
        blocks.append(
            _table(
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
            "Setiap pasangan (A,B) di Y_L menjadi satu place p_(A,B): terisi token "
            "setelah salah satu aktivitas A selesai, dan tokennya dipakai oleh salah "
            "satu aktivitas B. Ditambah dua place khusus: i_L sebagai titik awal "
            "proses dan o_L sebagai titik akhir."
        ),
        formula="P_L = {p_(A,B) | (A,B)∈Y_L} ∪ {i_L, o_L}",
        blocks=[
            _table(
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
            "Untuk setiap place p_(A,B), tarik panah dari semua aktivitas A ke place "
            "itu, lalu dari place itu ke semua aktivitas B. Terakhir, i_L "
            "dihubungkan ke semua aktivitas awal (T_I) dan semua aktivitas akhir "
            "(T_O) dihubungkan ke o_L."
        ),
        formula=(
            "F_L = {(a,p_(A,B)) | (A,B)∈Y_L, a∈A} ∪ {(p_(A,B),b) | (A,B)∈Y_L, b∈B} "
            "∪ {(i_L,t) | t∈T_I} ∪ {(t,o_L) | t∈T_O}"
        ),
        blocks=[
            _sets(F_L=(f"({labels[a.source]}, {labels[a.target]})" for a in net.arcs))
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
        blocks=[
            TextBlock(
                content=(
                    f"Petri net terdiri dari {len(net.places)} place, "
                    f"{len(net.transitions)} transition, dan {len(net.arcs)} arc."
                )
            ),
            _table(
                "Daftar transition",
                ["Alias", "Aktivitas", "Jumlah event"],
                [[t.alias, t.label, t.frequency] for t in net.transitions],
            ),
        ],
    )


def _diagnostics_step(
    facts: LogFacts, footprint: Footprint, net: PetriNet
) -> tuple[Step, list[str]]:
    """Cari bagian model yang tidak bisa dipercaya beserta penyebabnya."""
    warnings: list[str] = []
    blocks: list = []
    highlighted: set[str] = set()

    sources = {arc.source for arc in net.arcs}
    targets = {arc.target for arc in net.arcs}
    no_input = [t for t in net.transitions if t.id not in targets]
    no_output = [t for t in net.transitions if t.id not in sources]
    if no_input:
        warnings.append(
            f"Transition tanpa place input: {_names(no_input)}. Menurut model, "
            "aktivitas ini boleh terjadi kapan saja dan berapa kali saja, sehingga "
            "urutannya tidak bisa dipercaya."
        )
    if no_output:
        warnings.append(
            f"Transition tanpa place output: {_names(no_output)}. Menurut model, "
            "selesainya aktivitas ini tidak memengaruhi langkah berikutnya."
        )
    if no_input or no_output:
        highlighted |= {t.id for t in [*no_input, *no_output]}
        blocks.append(
            _table(
                "Transition yang tidak terhubung lengkap",
                ["Alias", "Aktivitas", "Masalah"],
                [[t.alias, t.label, "tanpa place input"] for t in no_input]
                + [[t.alias, t.label, "tanpa place output"] for t in no_output],
            )
        )

    self_loops = [a for a in facts.activities if facts.follows[a, a]]
    if self_loops:
        highlighted |= {_transition_id(a) for a in self_loops}
        listing = ", ".join(self_loops)
        warnings.append(
            f"Self-loop terdeteksi pada {listing}: aktivitas ini pernah terjadi dua "
            "kali berturut-turut. Alpha Miner tidak bisa memodelkan self-loop, "
            "sehingga aktivitas ini tidak terhubung ke place mana pun di Y_L."
        )
        blocks.append(
            _table(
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
        listing = ", ".join(_limited(f"<{a},{b},{a}>" for (a, b), _ in loops))
        highlighted |= {_transition_id(x) for pair, _ in loops for x in pair}
        warnings.append(
            f"Loop panjang 2 terdeteksi: {listing}. Alpha Miner keliru menganggap "
            "kedua aktivitas itu paralel (||), padahal sebenarnya berulang "
            "bergantian."
        )
        blocks.append(
            _table(
                "Loop panjang 2 (pola a,b,a)",
                ["Pola", "Frekuensi"],
                [[f"<{a},{b},{a}>", count] for (a, b), count in loops],
            )
        )

    noisy = _noisy_parallel_pairs(facts, footprint)
    if noisy:
        groups = []
        for reason in (LOPSIDED, BOTH_RARE):
            pairs = [f"{p.a} {PARALLEL} {p.b}" for p in noisy if reason in p.reasons]
            if pairs:
                groups.append(f"{', '.join(_limited(pairs))} ({reason})")
        warnings.append(
            f"Kemungkinan noise: {'; '.join(groups)}. Pasangan ini dianggap paralel "
            "karena Alpha Miner tidak melihat frekuensi: segelintir case dengan "
            "urutan tertukar sudah cukup untuk menghapus hubungan → dan place-nya "
            "dari model. Bandingkan dengan Heuristic Miner yang bisa menyaringnya."
        )
        blocks.append(
            _table(
                "Pasangan || yang kemungkinan noise",
                ["Pasangan", "Arah dominan", "Arah jarang", "Rasio", "Alasan"],
                [
                    [
                        f"{p.a} {PARALLEL} {p.b}",
                        f"{p.a} > {p.b}: {p.common}",
                        f"{p.b} > {p.a}: {p.rare}",
                        _percent(p.rare, p.common),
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
    num_cases = sum(facts.starts.values())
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
        if common + rare < RARE_PAIR_RATIO * num_cases:
            reasons.append(BOTH_RARE)
        if reasons:
            result.append(NoisyPair(a, b, common, rare, reasons))
    return result


def _names(transitions: list[Transition]) -> str:
    return ", ".join(f"{t.alias} ({t.label})" for t in transitions)
