"""Analisis bisnis pada log kecil yang jawabannya bisa dihitung dengan tangan."""

import csv
from datetime import datetime, timedelta
from io import StringIO
from pathlib import Path

import pytest

from app.analysis.deviations import find_deviations
from app.analysis.formatting import duration_text

REAL_DATASET = Path(__file__).parent.parent / "data" / "Insurance_claims_event_log.csv"
needs_real_dataset = pytest.mark.skipif(
    not REAL_DATASET.exists(), reason="dataset asli tidak tersedia"
)
DAY = 86400
START = datetime(2024, 1, 1)


def make_csv(cases, attributes=(), start=START) -> str:
    """`cases`: daftar (urutan [(aktivitas, hari ke-)], nilai atribut)."""
    buffer = StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["case_id", "activity", "timestamp", *attributes])
    for number, (events, values) in enumerate(cases, start=1):
        for activity, day in events:
            time = start + timedelta(days=day)
            writer.writerow([f"C{number:03}", activity, time.isoformat(), *values])
    return buffer.getvalue()


@pytest.fixture
def analyze(client, upload):
    def _analyze(content) -> dict:
        dataset = upload(content).json()
        response = client.get(f"/api/datasets/{dataset['dataset_id']}/analysis")
        assert response.status_code == 200, response.text
        return {**response.json(), "dataset_id": dataset["dataset_id"]}

    return _analyze


# Tunggu A→B: 1, 2, 3, 10 hari. Tunggu B→C: selalu 1 hari.
FOUR_CASES = make_csv(
    [([("A", 0), ("B", wait), ("C", wait + 1)], []) for wait in (1, 2, 3, 10)]
)


# --- Durasi dan waktu tunggu ---------------------------------------------------------

@pytest.mark.parametrize(
    "seconds, text",
    [
        (0, "0 detik"), (59, "59 detik"), (90, "1,5 menit"), (3600, "1,0 jam"),
        (47 * 3600, "47,0 jam"), (2 * DAY, "2,0 hari"), (1234.5 * DAY, "1.234,5 hari"),
    ],
)
def test_duration_uses_a_readable_unit(seconds, text):
    assert duration_text(seconds) == text


def test_case_durations(analyze):
    kpi = analyze(FOUR_CASES)["kpi"]
    assert kpi["num_cases"] == 4
    # Durasi: 2, 3, 4, 11 hari. P90 = 4 + 0,7 × 7 (interpolasi linear).
    assert kpi["median_duration"] == {"seconds": 3.5 * DAY, "text": "3,5 hari"}
    assert kpi["p90_duration"] == {"seconds": pytest.approx(8.9 * DAY), "text": "8,9 hari"}
    assert kpi["main_variant_percentage"] == 100
    assert kpi["deviating_cases"] == 0
    assert kpi["value"] is None and kpi["note"] is None


def test_waiting_times(analyze):
    waiting = analyze(FOUR_CASES)["waiting"]
    slow, fast = waiting["transitions"]
    assert (slow["source"], slow["target"], slow["count"]) == ("A", "B", 4)
    assert slow["median"]["text"] == "2,5 hari"
    assert slow["mean"]["seconds"] == 4 * DAY
    assert slow["p90"]["seconds"] == pytest.approx(7.9 * DAY)
    assert slow["share_of_time"] == 80  # 16 dari 20 hari
    assert (fast["source"], fast["target"]) == ("B", "C")
    assert fast["median"]["seconds"] == fast["p90"]["seconds"] == DAY
    assert (slow["heat"], fast["heat"]) == (1, 0)
    (bottleneck,) = waiting["bottlenecks"]
    assert (bottleneck["source"], bottleneck["target"]) == ("A", "B")
    assert "Dari A ke B butuh median 2,5 hari, terlama" in bottleneck["explanation"]


def test_waiting_time_never_crosses_cases(analyze):
    log = "case_id,activity,timestamp\nC1,A,2024-01-01\nC2,A,2024-03-01\n"
    result = analyze(log)
    assert result["waiting"]["transitions"] == []
    assert result["waiting"]["bottlenecks"] == []
    assert result["kpi"]["median_duration"]["text"] == "0 detik"


def test_events_are_ordered_by_time_before_measuring(analyze):
    log = "case_id,activity,timestamp\nC1,B,2024-01-03\nC1,A,2024-01-01\n"
    (transition,) = analyze(log)["waiting"]["transitions"]
    assert (transition["source"], transition["median"]["seconds"]) == ("A", 2 * DAY)


def test_rare_transition_is_not_a_bottleneck(analyze):
    cases = [([("A", 0), ("B", 2), ("C", 3)], [])] * 99
    cases.append(([("A", 0), ("C", 50), ("B", 51)], []))
    waiting = analyze(make_csv(cases))["waiting"]
    slowest = waiting["transitions"][0]
    assert (slowest["source"], slowest["target"], slowest["frequent"]) == ("A", "C", False)
    assert [(b["source"], b["target"]) for b in waiting["bottlenecks"]] == [
        ("A", "B"), ("B", "C"),
    ]


def test_similar_waiting_times_are_not_painted_fast_and_slow(analyze):
    log = make_csv([([("A", 0), ("B", 10), ("C", 21)], [])] * 5)
    transitions = analyze(log)["waiting"]["transitions"]
    assert [t["heat"] for t in transitions] == [0.5, 0.5]


# --- Varian dan tren -----------------------------------------------------------------

def test_variants_are_cumulative(analyze):
    cases = [([("A", 0), ("B", 4)], [])] * 3 + [([("A", 0), ("C", 1)], [])]
    variants = analyze(make_csv(cases))["variants"]
    first, second = variants["items"]
    assert (first["activities"], first["cases"], first["percentage"]) == (
        ["A", "B"], 3, 75,
    )
    assert first["median_duration"]["text"] == "4,0 hari"
    assert second["cumulative_percentage"] == 100
    assert variants["total"] == 2


def test_weak_main_variant_is_admitted(analyze):
    cases = [([(a, 0), (b, 1)], []) for a, b in ("AB", "AB", "AC", "AD", "AE")]
    assert "belum tentu salah" in analyze(make_csv(cases))["kpi"]["note"]


def test_trend_keeps_empty_months(analyze):
    cases = [([("A", day), ("B", day + 2)], []) for day in (0, 1, 70)]
    months = analyze(make_csv(cases))["trend"]["months"]
    assert [(m["month"], m["cases"]) for m in months] == [
        ("2024-01", 2), ("2024-02", 0), ("2024-03", 1),
    ]
    assert months[1]["median_duration"] is None


# --- Atribut -------------------------------------------------------------------------

def attribute_log(num_cases=100) -> str:
    def values(i):
        robot = i % 4 == 0
        return [
            f"Agen {i}", "RPA" if robot else "Human", 1000 + i, 2010 + i % 3, "tetap",
        ]

    cases = [
        ([("A", 0), ("B", 5 if i % 4 == 0 else 10)], values(i)) for i in range(num_cases)
    ]
    return make_csv(
        cases, ["agent_name", "handled_by", "claim_amount", "car_year", "country"]
    )


def test_column_kinds_are_detected(analyze):
    segmentation = analyze(attribute_log())["segmentation"]
    assert [(c["column"], c["automation"]) for c in segmentation["columns"]] == [
        ("handled_by", True), ("car_year", False),
    ]
    assert segmentation["value_column"] == "claim_amount"
    skipped = {c["name"]: c for c in segmentation["skipped"]}
    assert skipped["agent_name"]["kind"] == "high_cardinality"
    assert skipped["agent_name"]["num_values"] == 100
    assert "sekitar 1 case" in skipped["agent_name"]["note"]
    assert "tidak bermakna" in skipped["agent_name"]["note"]
    assert skipped["country"]["kind"] == "constant"


def test_segments(analyze):
    result = analyze(attribute_log())
    column = result["segmentation"]["columns"][0]
    human, robot = column["segments"]
    assert (human["value"], human["cases"]) == ("Human", 75)
    assert (robot["value"], robot["cases"], robot["percentage"]) == ("RPA", 25, 25)
    assert robot["median_duration"]["text"] == "5,0 hari"
    assert robot["mean_value"] == 1048  # 1000 + rata-rata 0, 4, ..., 96
    assert result["kpi"]["value"]["total"] == sum(1000 + i for i in range(100))
    # RPA hanya 25 case, di bawah batas untuk menarik kesimpulan.
    assert "belum bisa disimpulkan" in column["insight"]


def test_auto_policy_is_not_automation(analyze):
    cases = [([("A", 0), ("B", 1)], [kind]) for kind in ["Auto", "Home"] * 5]
    (column,) = analyze(make_csv(cases, ["policy"]))["segmentation"]["columns"]
    assert not column["automation"]


def test_automation_gain_is_reported(analyze):
    column = analyze(attribute_log(200))["segmentation"]["columns"][0]
    assert "RPA selesai 50% lebih cepat" in column["insight"]


def test_column_with_many_values_is_not_charted(analyze):
    cases = [([("A", 0), ("B", 1)], [f"Kota {i % 40}"]) for i in range(400)]
    segmentation = analyze(make_csv(cases, ["city"]))["segmentation"]
    assert segmentation["columns"] == []
    assert "rata-rata 10 case per nilai" in segmentation["skipped"][0]["note"]


def test_attribute_that_changes_within_a_case(analyze):
    log = "case_id,activity,timestamp,resource\n" + "".join(
        f"C{i},A,2024-01-01,Ani\nC{i},B,2024-01-02,Budi\n" for i in range(10)
    )
    (column,) = analyze(log)["segmentation"]["skipped"]
    assert column["kind"] == "varying"


def test_empty_attribute_values_form_their_own_group(analyze):
    cases = [([("A", 0), ("B", 1)], [year]) for year in [2020] * 5 + [2021] * 4 + [""]]
    (column,) = analyze(make_csv(cases, ["year"]))["segmentation"]["columns"]
    assert {s["value"]: s["cases"] for s in column["segments"]} == {
        "2020": 5, "2021": 4, "(kosong)": 1,
    }


def test_attribute_names_may_clash_with_internal_names(client, analyze):
    cases = [([("A", 0), ("B", 1)], ["x", "p"])] * 5
    cases += [([("B", 0), ("A", 1)], ["y", "q"])] * 4
    result = analyze(make_csv(cases, ["duration", "varian"]))
    assert len(result["segmentation"]["columns"]) == 2
    page = client.get(f"/api/datasets/{result['dataset_id']}/analysis/cases").json()
    assert page["columns"][4:] == ["duration", "varian (atribut)"]


# --- Penyimpangan --------------------------------------------------------------------

INSURANCE = ["FNOL", "Assign Claim", "Claim Decision", "Set Reserve", "Payment Sent",
             "Close Claim"]


def insurance_case(*order, amount=100, kind="Auto"):
    return [(INSURANCE[i], day) for day, i in enumerate(order)], [amount, kind]


DEVIATING = make_csv(
    [insurance_case(0, 1, 2, 3, 4, 5)] * 10
    + [
        insurance_case(0, 1, 4, 2, 3, 5, amount=1000),  # bayar sebelum putusan
        insurance_case(0, 1, 2, 3, 5, 4, amount=200, kind="Home"),  # tutup lalu bayar
        insurance_case(0, 1, 2, 5, 4, 3, amount=30),
        insurance_case(0, 2, 1, 3, 4, 5),
        insurance_case(0, 1, 2, 3, 5, amount=7),  # pembayaran dilewati
    ],
    ["claim_amount", "policy"],
)


def test_business_categories(analyze):
    deviations = analyze(DEVIATING)["deviations"]
    found = {
        c["label"]: (c["risk"], c["cases"], c["affected_value"])
        for c in deviations["categories"]
    }
    assert found == {
        "Pembayaran sebelum keputusan klaim": ("high", 1, 1000),
        "Klaim ditutup sebelum pembayaran": ("high", 2, 230),
        "Keputusan sebelum klaim ditugaskan": ("medium", 1, 100),
        "Cadangan dana diatur terlambat": ("medium", 2, 1030),
        "Close Claim terjadi sebelum Set Reserve": ("unrated", 1, 30),
        "Payment Sent dilewati": ("unrated", 1, 7),
    }
    assert deviations["cases"] == 5
    assert deviations["affected_value"] == 1337
    # Case ketiga dan keempat dihitung sekali walau masuk beberapa kategori.
    assert (deviations["high_risk_cases"], deviations["high_risk_value"]) == (3, 1230)
    assert [c["risk"] for c in deviations["categories"]][:2] == ["high", "high"]


def test_normal_order_has_no_deviation(analyze):
    """Set Reserve setelah Claim Decision adalah alur utama, bukan penyimpangan."""
    log = make_csv([insurance_case(0, 1, 2, 3, 4, 5)] * 3, ["claim_amount", "policy"])
    deviations = analyze(log)["deviations"]
    assert deviations["cases"] == 0 and deviations["categories"] == []


@pytest.mark.parametrize(
    "trace, labels",
    [
        ("ACB", ["C terjadi sebelum B"]),
        ("CBA", ["B terjadi sebelum A", "C terjadi sebelum A", "C terjadi sebelum B"]),
        ("AC", ["B dilewati"]),
        ("ABBC", ["Jumlah B tidak biasa"]),
        ("ABCX", ["X di luar alur utama"]),
        ("XA", ["B dilewati", "C dilewati", "X di luar alur utama"]),
    ],
)
def test_generic_deviations(trace, labels):
    found = find_deviations(tuple(trace), ("A", "B", "C"))
    assert [finding.label for finding in found] == labels
    assert {finding.risk for finding in found} == {"unrated"}


def test_every_deviating_trace_gets_a_category():
    (finding,) = find_deviations(tuple("AABC"), tuple("ABAC"))
    assert finding.kind == "other"


def test_deviating_case_table(client, analyze):
    dataset_id = analyze(DEVIATING)["dataset_id"]
    url = f"/api/datasets/{dataset_id}/analysis/cases"
    page = client.get(url, params={"limit": 2}).json()
    assert page["columns"] == [
        "Case", "Penyimpangan", "Varian", "Durasi", "claim_amount", "policy",
    ]
    assert page["total"] == 5
    assert page["rows"][0][0] == "C011"  # nilai klaim terbesar
    assert page["rows"][0][3:] == ["5,0 hari", "1.000,00", "Auto"]
    last = client.get(url, params={"limit": 2, "offset": 4}).json()
    assert [row[0] for row in last["rows"]] == ["C015"]

    category = "order:Close Claim>Payment Sent"
    page = client.get(url, params={"category": category}).json()
    assert [row[0] for row in page["rows"]] == ["C012", "C013"]
    page = client.get(url, params={"category": category, "search": " home "}).json()
    assert [row[0] for row in page["rows"]] == ["C012"]
    assert client.get(url, params={"search": "tidak ada"}).json()["total"] == 0
    assert client.get(url, params={"category": "ngawur"}).json()["total"] == 0
    assert client.get(url, params={"limit": 0}).status_code == 422


def test_deviating_cases_csv_contains_every_page(client, analyze):
    dataset_id = analyze(DEVIATING)["dataset_id"]
    response = client.get(f"/api/datasets/{dataset_id}/analysis/cases.csv")
    assert "case-menyimpang.csv" in response.headers["content-disposition"]
    rows = list(csv.DictReader(StringIO(response.content.decode("utf-8-sig"))))
    assert len(rows) == 5
    assert rows[0]["case_id"] == "C011"
    assert (rows[0]["durasi_jam"], rows[0]["claim_amount"]) == ("120.0", "1000")


# --- Cache dan dataset asli ----------------------------------------------------------

def test_analysis_is_computed_once(client, upload, monkeypatch):
    from app.core import store

    calls = []
    original = store.analyze
    monkeypatch.setattr(store, "analyze", lambda log: calls.append(1) or original(log))
    dataset_id = upload(FOUR_CASES).json()["dataset_id"]
    for path in ("analysis", "analysis", "analysis/cases"):
        assert client.get(f"/api/datasets/{dataset_id}/{path}").status_code == 200
    assert len(calls) == 1


def test_unknown_dataset(client):
    assert client.get("/api/datasets/tidak-ada/analysis").status_code == 404


@needs_real_dataset
def test_real_dataset(analyze):
    result = analyze(REAL_DATASET.read_bytes())
    kpi = result["kpi"]
    assert kpi["num_cases"] == 30000 and kpi["deviating_cases"] == 735
    assert kpi["median_duration"]["text"] == "35,0 hari"
    assert kpi["value"]["column"] == "claim_amount"

    (bottleneck,) = result["waiting"]["bottlenecks"]
    assert bottleneck["source"].startswith("First Notification")
    assert bottleneck["target"] == "Assign Claim"
    assert "15,0 hari" in bottleneck["explanation"]

    columns = [c["column"] for c in result["segmentation"]["columns"]]
    assert columns[0] == "user_type"
    assert set(columns) == {
        "user_type", "type_of_policy", "car_make", "car_model", "car_year",
        "type_of_accident",
    }
    skipped = {c["name"]: c["kind"] for c in result["segmentation"]["skipped"]}
    assert skipped == {
        "claimant_name": "high_cardinality", "agent_name": "high_cardinality",
        "adjuster_name": "high_cardinality", "claimant_age": "numeric",
    }
    cases = {c["label"]: c["cases"] for c in result["deviations"]["categories"]}
    assert cases["Klaim ditutup sebelum pembayaran"] == 178
    assert cases["Pembayaran sebelum keputusan klaim"] == 8
    assert cases["Keputusan sebelum klaim ditugaskan"] == 193
    assert cases["Cadangan dana diatur terlambat"] == 189
