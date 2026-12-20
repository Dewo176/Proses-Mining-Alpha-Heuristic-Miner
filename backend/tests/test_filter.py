"""Dataset turunan hasil filter."""

import pytest

from app.core.store import store
from tests.test_analysis import REAL_DATASET, make_csv, needs_real_dataset
from tests.test_export import png, read_pdf, squash

# C001–C003 mulai hari ke-0, 10, 20 (2024-01-01, 01-11, 01-21), dan seterusnya.
LOG = make_csv(
    [
        ([("A", day), (middle, day + 1), ("C", day + 2)], [kind, f"nama {day}"])
        for day, middle, kind in [
            (0, "B", "RPA"), (10, "B", "Human"), (20, "X", "RPA"), (30, "B", "Human"),
            (40, "B", "Human"), (50, "B", "RPA"),
        ]
    ],
    ["user_type", "name"],
)


@pytest.fixture
def dataset_id(upload):
    return upload(LOG, "log.csv").json()["dataset_id"]


@pytest.fixture
def apply(client):
    def _apply(dataset_id, **criteria):
        return client.post(f"/api/datasets/{dataset_id}/filter", json=criteria)

    return _apply


def test_filter_by_value(client, apply, dataset_id):
    body = apply(dataset_id, values={"user_type": ["RPA"]}).json()
    assert body["dataset_id"] != dataset_id
    assert body["filename"] == "log.csv"
    assert body["summary"]["num_cases"] == 3
    assert body["filter"]["source_dataset_id"] == dataset_id
    assert body["filter"]["description"] == ["user_type: RPA"]
    assert body["filter"]["criteria"]["values"] == {"user_type": ["RPA"]}

    # Semua fitur bekerja di subset itu.
    url = f"/api/datasets/{body['dataset_id']}"
    assert client.get(f"{url}/summary").json() == body
    for method in ("alpha", "heuristic"):
        net = client.get(f"{url}/mine/{method}").json()["petri_net"]
        events = {
            t["label"]: t["frequency"] for t in net["transitions"] if not t["silent"]
        }
        assert events == {"A": 3, "B": 2, "C": 3, "X": 1}
    report = client.get(f"{url}/analysis").json()
    assert report["kpi"]["num_cases"] == 3
    assert report["variants"]["total"] == 2
    assert client.get(f"{url}/evaluation").status_code == 200

    # Dataset asalnya tidak berubah.
    original = client.get(f"/api/datasets/{dataset_id}/summary").json()
    assert original["summary"]["num_cases"] == 6 and original["filter"] is None


@pytest.mark.parametrize(
    "criteria, cases, text",
    [
        (
            {"start_date": "2024-01-11", "end_date": "2024-01-21"}, 2,
            "case dimulai 11 Januari 2024 – 21 Januari 2024",
        ),
        ({"start_date": "2024-01-12"}, 4, "case dimulai sejak 12 Januari 2024"),
        ({"end_date": "2024-01-10"}, 1, "case dimulai sampai 10 Januari 2024"),
    ],
)
def test_date_range_uses_the_first_event(apply, dataset_id, criteria, cases, text):
    body = apply(dataset_id, **criteria).json()
    assert body["summary"]["num_cases"] == cases
    # Case tidak pernah terpotong: semua event-nya ikut.
    assert body["summary"]["num_events"] == 3 * cases
    assert body["filter"]["description"] == [text]


def test_filters_are_combined(apply, dataset_id):
    criteria = {"start_date": "2024-01-11", "values": {"user_type": ["RPA"]}}
    first = apply(dataset_id, **criteria).json()
    assert first["summary"]["num_cases"] == 2
    assert len(first["filter"]["description"]) == 2

    nested = apply(first["dataset_id"], end_date="2024-01-21").json()
    assert nested["summary"]["num_cases"] == 1
    assert nested["filter"]["source_dataset_id"] == first["dataset_id"]
    assert len(nested["filter"]["description"]) == 3


def test_same_filter_returns_the_same_dataset(apply, dataset_id):
    criteria = {"values": {"user_type": ["RPA"]}}
    first = apply(dataset_id, **criteria).json()
    assert apply(dataset_id, **criteria).json()["dataset_id"] == first["dataset_id"]


@pytest.mark.parametrize(
    "criteria, message",
    [
        ({"start_date": "2030-01-01"}, "Tidak ada case yang cocok dengan filter"),
        (
            {"end_date": "2024-01-05", "values": {"user_type": ["Human"]}},
            "Tidak ada case yang cocok dengan filter",
        ),
        ({"values": {"user_type": ["Alien"]}}, "user_type: Alien"),
        ({"values": {"user_type": []}}, "Pilih minimal satu nilai"),
        ({"values": {"name": ["nama 0"]}}, "Pilihannya: user_type."),
        ({"values": {"tidak_ada": ["x"]}}, "'tidak_ada' tidak bisa dipakai"),
        ({}, "Pilih rentang tanggal"),
        (
            {"start_date": "2024-02-01", "end_date": "2024-01-01"},
            "Tanggal awal tidak boleh setelah",
        ),
        ({"start_date": "kemarin"}, "harus berupa tanggal"),
        ({"warna": "merah"}, "Parameter 'warna' tidak dikenal"),
    ],
)
def test_invalid_filters_are_rejected(apply, dataset_id, criteria, message):
    count = len(store)
    response = apply(dataset_id, **criteria)
    assert response.status_code == 422
    assert message in " ".join(response.json()["errors"])
    assert len(store) == count


def test_filter_options(client, dataset_id):
    options = client.get(f"/api/datasets/{dataset_id}/filter-options").json()
    assert options == {
        "start_date": "2024-01-01",
        "end_date": "2024-02-20",
        "columns": [
            {
                "column": "user_type",
                "values": [
                    {"value": "Human", "cases": 3}, {"value": "RPA", "cases": 3},
                ],
            }
        ],
    }


def test_pdf_mentions_the_filter(client, apply, dataset_id):
    filtered = apply(dataset_id, values={"user_type": ["RPA"]}).json()["dataset_id"]
    body = {"method": "heuristic", "petri_net_image": png()}
    _, text = read_pdf(client.post(f"/api/datasets/{filtered}/export/pdf", json=body))
    assert squash("Filter aktif user_type: RPA") in text
    _, text = read_pdf(client.post(f"/api/datasets/{dataset_id}/export/pdf", json=body))
    assert "Filteraktif" not in text


def test_unknown_dataset(apply):
    assert apply("tidak-ada", start_date="2024-01-01").status_code == 404


@needs_real_dataset
def test_real_dataset(apply, upload):
    dataset_id = upload(REAL_DATASET.read_bytes()).json()["dataset_id"]
    body = apply(
        dataset_id,
        start_date="2021-01-01",
        end_date="2021-12-31",
        values={"user_type": ["RPA"]},
    ).json()
    cases = body["summary"]["num_cases"]
    assert 3000 < cases < 4000
    assert body["summary"]["num_events"] == 6 * cases
