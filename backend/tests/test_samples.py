"""Dataset contoh untuk demo, pemanasan, dan error tak terduga."""

from collections import Counter

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.api import routes
from app.core import samples
from app.core.samples import SAMPLES, Sample
from app.core.store import store
from app.main import app
from tests.test_analysis import needs_real_dataset


@pytest.fixture
def load(client):
    def _load(name, **mapping):
        return client.post(f"/api/samples/{name}", data=mapping)

    return _load


@pytest.fixture
def dataset_url(load):
    return lambda name: f"/api/datasets/{load(name).json()['dataset_id']}"


def sets_of(result, step_id) -> dict[str, list[str]]:
    step = next(step for step in result["steps"] if step["id"] == step_id)
    return {
        item["label"]: item["value"]
        for block in step["blocks"] if block["type"] == "sets"
        for item in block["items"]
    }


# --- alpha_bersih.csv ----------------------------------------------------------------

def test_alpha_bersih_is_l1(client, load):
    body = load("alpha_bersih").json()
    assert body["filename"] == "alpha_bersih.csv" and body["warnings"] == []
    log = store.get(body["dataset_id"]).log
    short = {
        "Terima pesanan": "a", "Cek stok": "b", "Cek pembayaran": "c",
        "Kirim barang": "d", "Verifikasi otomatis": "e",
    }
    variants = Counter({"".join(short[a] for a in t): n for t, n in log.variants})
    assert variants == {"abcd": 3, "acbd": 2, "aed": 1}


def test_alpha_bersih_gives_the_textbook_model(client, dataset_url):
    url = dataset_url("alpha_bersih")
    result = client.get(f"{url}/mine/alpha").json()
    assert sets_of(result, "y_l")["Y_L"] == [
        "({a},{b,e})", "({a},{c,e})", "({b,e},{d})", "({c,e},{d})",
    ]
    assert len(result["petri_net"]["places"]) == 6
    assert result["warnings"] == []
    alpha = client.get(f"{url}/evaluation").json()["models"][0]
    assert (alpha["fitness"], alpha["fitting_cases"]) == (1, 100)
    assert (alpha["precision"], alpha["sound"]) == (1, True)


# --- heuristic_cabang.csv ------------------------------------------------------------

def test_heuristic_cabang_shows_every_construct(client, dataset_url):
    url = dataset_url("heuristic_cabang")
    result = client.get(f"{url}/mine/heuristic").json()
    names = result["aliases"]
    net = result["petri_net"]

    gateways = next(s for s in result["steps"] if s["id"] == "gateways")["blocks"]
    groups = {
        " ".join(names.get(word, word) for word in row[1].split()): row[0].split()[0]
        for row in gateways[1]["rows"]
    }
    assert groups["Servis ringan XOR Bongkar mesin"] == "split"
    assert groups["Servis ringan XOR Rakit kembali"] == "join"
    assert "Pesan suku cadang AND Perbaiki bodi" in groups

    silent = {t["label"] for t in net["transitions"] if t["silent"]}
    test_drive = next(alias for alias, name in names.items() if name == "Uji jalan")
    assert f"τ({test_drive},{test_drive})" in silent  # self-loop
    assert len(silent) == 6

    # Arc noise tersaring, sehingga modelnya tetap sound dan tanpa peringatan.
    assert result["warnings"] == []
    heuristic = client.get(f"{url}/evaluation").json()["models"][1]
    assert heuristic["sound"] is True
    assert heuristic["fitting_cases"] == 98  # 4 dari 200 case adalah noise


# --- File bermasalah -----------------------------------------------------------------

@pytest.mark.parametrize("through_upload", [True, False])
def test_tidak_valid_is_rejected(load, upload, through_upload):
    path = SAMPLES["tidak_valid"].path
    count = len(store)
    response = (
        upload(path.read_bytes(), path.name) if through_upload else load("tidak_valid")
    )
    assert response.status_code == 422
    assert "timestamp tidak ditemukan" in response.json()["errors"][0]
    assert len(store) == count


@pytest.mark.parametrize("through_upload", [True, False])
def test_kolom_berbeda_needs_the_mapping_form(load, upload, through_upload):
    path = SAMPLES["kolom_berbeda"].path

    def send(**mapping):
        if through_upload:
            return upload(path.read_bytes(), path.name, **mapping)
        return load("kolom_berbeda", **mapping)

    rejected = send()
    assert rejected.status_code == 422
    body = rejected.json()
    assert len(body["errors"]) == 3
    assert body["available_columns"] == [
        "No Klaim", "Kegiatan", "Waktu Kejadian", "Nilai Klaim",
    ]
    assert set(body["detected_mapping"].values()) == {None}

    accepted = send(
        case_col="No Klaim", activity_col="Kegiatan", timestamp_col="Waktu Kejadian"
    ).json()
    assert accepted["summary"]["num_cases"] == 30
    assert accepted["summary"]["start_date"].startswith("2024-05-16")
    assert accepted["warnings"] == []


# --- Endpoint ------------------------------------------------------------------------

def test_sample_list(client):
    body = client.get("/api/samples").json()
    assert [sample["name"] for sample in body] == [
        "asuransi", "alpha_bersih", "heuristic_cabang", "tidak_valid", "kolom_berbeda",
    ]
    assert all(sample["available"] for sample in body[1:])
    assert "path" not in body[0]
    assert body[2]["cases"] == 200


def test_case_counts_match_the_files():
    for name, sample in SAMPLES.items():
        if not sample.path.is_file():
            continue
        separator = ";" if name == "kolom_berbeda" else ","
        frame = pd.read_csv(sample.path, sep=separator, usecols=[0])
        assert frame.iloc[:, 0].nunique() == sample.cases, name


@pytest.mark.parametrize(
    "name", ["tidak_ada", "alpha_bersih.csv", "..%2F..%2FCLAUDE.md", "C:%5CWindows%5Cwin.ini"]
)
def test_only_listed_names_are_accepted(client, name):
    response = client.post(f"/api/samples/{name}")
    assert response.status_code == 404
    assert "dataset_id" not in response.text


def test_missing_file_is_explained(client, monkeypatch):
    missing = Sample("x", "x", samples.ROOT / "backend" / "data" / "hilang.csv", 0)
    monkeypatch.setitem(SAMPLES, "asuransi", missing)
    assert client.get("/api/samples").json()[0]["available"] is False
    monkeypatch.setattr(samples, "_loaded", {})
    response = client.post("/api/samples/asuransi")
    assert response.status_code == 404
    assert response.json()["detail"] == (
        "File hilang.csv belum ada. Salin dulu ke folder backend/data/."
    )
    # Pemanasan tetap berhasil di laptop tanpa dataset asuransi.
    assert client.post("/api/warmup").json() == {"insurance": False}


def test_sample_is_loaded_once(load):
    first, second = load("alpha_bersih").json(), load("alpha_bersih").json()
    assert first == second


@needs_real_dataset
def test_warmup_prepares_the_insurance_dataset(client, load, monkeypatch):
    assert client.post("/api/warmup").json() == {"insurance": True}

    def recompute(*args):
        raise AssertionError("seharusnya sudah ada di cache")

    for name in ("mine_alpha", "mine_heuristic", "evaluate_model"):
        monkeypatch.setattr(routes, name, recompute)
    url = f"/api/datasets/{load('asuransi').json()['dataset_id']}"
    for path in ("mine/alpha", "mine/heuristic", "analysis", "evaluation"):
        assert client.get(f"{url}/{path}").status_code == 200


def test_unexpected_error_is_still_readable_json(monkeypatch):
    def broken(*args):
        raise RuntimeError("rahasia internal")

    monkeypatch.setattr(routes, "load_sample", broken)
    client = TestClient(app, raise_server_exceptions=False)
    origin = "http://localhost:5173"
    response = client.post("/api/samples/alpha_bersih", headers={"Origin": origin})
    assert response.status_code == 500
    assert "Terjadi kesalahan di server" in response.json()["errors"][0]
    assert "rahasia" not in response.text
    # Tanpa header ini browser menyembunyikan jawabannya dari frontend.
    assert response.headers["access-control-allow-origin"] == origin
