"""Mengukur mutu petri net buatan aplikasi ini terhadap event log.

Satu-satunya tempat pm4py dipakai di aplikasi. Modelnya tetap ditemukan oleh miner
buatan sendiri; pm4py hanya menghitung fitness, precision, dan soundness.
"""

import warnings
from threading import Lock

from pydantic import BaseModel

from app.analysis.formatting import number, percent_text
from app.core.eventlog import EventLog
from app.core.petri_net import PetriNet

# Pemeriksaan soundness menjelajahi semua keadaan model, yang jumlahnya bisa
# meledak pada model besar.
MAX_SOUNDNESS_TRANSITIONS = 60

# Pengaturan progress bar pm4py berlaku untuk seluruh proses.
_lock = Lock()


class ModelQuality(BaseModel):
    """Ukuran bernilai None bila tidak bisa dihitung; alasannya ada di `note`."""

    name: str
    fitness: float | None = None  # 0–1, token-based replay
    fitting_cases: float | None = None  # persen case yang cocok penuh
    precision: float | None = None  # 0–1
    sound: bool | None = None
    note: str | None = None


class Evaluation(BaseModel):
    models: list[ModelQuality]
    conclusion: str  # Alpha dibandingkan dengan Heuristic default
    # Alpha dibandingkan dengan Heuristic berparameter slider; sama dengan
    # `conclusion` selama slider masih default.
    current_conclusion: str


def evaluate_model(name: str, petri_net: PetriNet, log: EventLog) -> ModelQuality:
    if not petri_net.places:
        return ModelQuality(name=name, note="Petri net tidak dibentuk.")
    with _lock, warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return _evaluate(name, petri_net, log)


def _evaluate(name: str, petri_net: PetriNet, log: EventLog) -> ModelQuality:
    # Diimpor di sini karena memuat pm4py butuh beberapa detik, sedangkan
    # sebagian besar sesi tidak langsung membuka perbandingan ini.
    import pm4py
    from pm4py.algo.analysis.woflan import algorithm as woflan
    from pm4py.util import constants

    constants.SHOW_PROGRESS_BAR = False
    net = _to_pm4py(petri_net)
    events = _event_log(log)
    replay = pm4py.fitness_token_based_replay(events, *net)
    quality = ModelQuality(
        name=name,
        fitness=replay["log_fitness"],
        fitting_cases=replay["percentage_of_fitting_traces"],
        precision=pm4py.precision_token_based_replay(events, *net),
    )
    if len(petri_net.transitions) > MAX_SOUNDNESS_TRANSITIONS:
        quality.note = (
            "Soundness tidak diperiksa karena modelnya lebih dari "
            f"{MAX_SOUNDNESS_TRANSITIONS} transition."
        )
    else:
        # Sama dengan pm4py.check_soundness, yang akan dihapus di pm4py 3.
        quality.sound = bool(
            woflan.apply(
                *net,
                parameters={
                    "return_asap_when_not_sound": True,
                    "return_diagnostics": False,
                    "print_diagnostics": False,
                },
            )
        )
    return quality


def _to_pm4py(petri_net: PetriNet):
    from pm4py.objects.petri_net.obj import Marking
    from pm4py.objects.petri_net.obj import PetriNet as Net
    from pm4py.objects.petri_net.utils.petri_utils import add_arc_from_to

    net = Net("model")
    nodes = {place.id: Net.Place(place.id) for place in petri_net.places}
    net.places.update(nodes.values())
    for transition in petri_net.transitions:
        label = None if transition.silent else transition.label
        nodes[transition.id] = Net.Transition(transition.id, label)
        net.transitions.add(nodes[transition.id])
    for arc in petri_net.arcs:
        add_arc_from_to(nodes[arc.source], nodes[arc.target], net)

    def marking(kind: str) -> Marking:
        return Marking({nodes[p.id]: 1 for p in petri_net.places if p.type == kind})

    return net, marking("source"), marking("sink")


def _event_log(log: EventLog):
    """Hanya urutan aktivitas yang dibutuhkan, jadi atribut lain tidak disalin."""
    from pm4py.objects.log.obj import Event
    from pm4py.objects.log.obj import EventLog as Log
    from pm4py.objects.log.obj import Trace as CaseTrace

    cases = []
    for activities, count in log.variants:
        events = [Event({"concept:name": activity}) for activity in activities]
        for _ in range(count):
            attributes = {"concept:name": str(len(cases))}
            cases.append(CaseTrace(events, attributes=attributes))
    return Log(cases)


def conclude(alpha: ModelQuality, heuristic: ModelQuality) -> str:
    """Satu kalimat kesimpulan; `heuristic` memakai parameter default."""
    if alpha.fitness is None or heuristic.fitness is None:
        return (
            "Kedua model belum bisa dibandingkan karena salah satu petri net tidak "
            "dibentuk."
        )
    better, other = heuristic, alpha
    if _score(alpha) > _score(heuristic):
        better, other = alpha, heuristic
    elif _score(alpha) == _score(heuristic):
        return (
            f"Keduanya sama baik untuk data ini: {_facts(heuristic)}. Pilih Alpha Miner "
            "bila ingin model yang paling mudah dijelaskan."
        )
    return (
        f"{better.name} lebih layak dipakai: {_facts(better)}, sedangkan {other.name} "
        f"{_facts(other)}."
    )


def _score(model: ModelQuality) -> tuple:
    """Model yang bisa macet kalah dari yang sound, baru kemudian ketepatannya."""
    total = model.fitness + model.precision
    balance = 2 * model.fitness * model.precision / total if total else 0.0
    return (model.sound is True, round(balance, 3))


def _facts(model: ModelQuality) -> str:
    sound = {True: "sound", False: "tidak sound", None: "belum diperiksa soundness-nya"}
    return (
        f"{percent_text(model.fitting_cases)} case cocok penuh, precision "
        f"{number(model.precision, 3)}, dan {sound[model.sound]}"
    )
