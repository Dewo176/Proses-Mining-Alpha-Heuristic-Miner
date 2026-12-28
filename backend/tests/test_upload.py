import io
from pathlib import Path

import pandas as pd
import pytest

REAL_DATASET = Path(__file__).parent.parent / "data" / "Insurance_claims_event_log.csv"

VALID_CSV = """case_id,activity_name,timestamp,amount
1,Daftar,2024-01-01 08:00:00,100
1,Periksa,2024-01-01 09:00:00,100
1,Bayar,2024-01-01 10:00:00,100
2,Daftar,2024-01-02 08:00:00,200
2,Bayar,2024-01-02 09:00:00,200
2,Periksa,2024-01-02 10:00:00,200
"""


def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_cors_allows_frontend(client):
    response = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_valid_csv(client, upload):
    response = upload(VALID_CSV)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mapping"] == {
        "case_col": "case_id",
        "activity_col": "activity_name",
        "timestamp_col": "timestamp",
    }
    assert body["summary"] == {
        "num_events": 6,
        "num_cases": 2,
        "num_activities": 3,
        "num_variants": 2,
        "start_date": "2024-01-01T08:00:00",
        "end_date": "2024-01-02T10:00:00",
        "attribute_columns": ["amount"],
    }
    assert body["warnings"] == []

    summary = client.get(f"/api/datasets/{body['dataset_id']}/summary")
    assert summary.status_code == 200
    assert summary.json() == body


def test_summary_unknown_dataset(client):
    response = client.get("/api/datasets/tidak-ada/summary")
    assert response.status_code == 404
    assert "tidak ada di memori" in response.json()["detail"]


def test_valid_xlsx(upload):
    df = pd.read_csv(io.StringIO(VALID_CSV))
    df["timestamp"] = pd.to_datetime(df["timestamp"])
    buffer = io.BytesIO()
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        df.to_excel(writer, sheet_name="Log", index=False)
        df.to_excel(writer, sheet_name="Lain", index=False)

    response = upload(buffer.getvalue(), "log.xlsx")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["summary"]["num_cases"] == 2
    assert body["summary"]["start_date"] == "2024-01-01T08:00:00"
    assert len(body["warnings"]) == 1
    assert "sheet pertama ('Log')" in body["warnings"][0]


def test_semicolon_csv_with_bom(upload):
    response = upload(VALID_CSV.replace(",", ";").encode("utf-8-sig"))
    assert response.status_code == 200, response.text
    assert response.json()["summary"]["num_events"] == 6


# --- Dataset ditolak ---------------------------------------------------------

def test_missing_timestamp_column(assert_rejected):
    body = assert_rejected("case_id,activity,harga\n1,A,10\n1,B,20\n")
    assert len(body["errors"]) == 1
    assert "timestamp tidak ditemukan" in body["errors"][0]
    assert "case_id, activity, harga" in body["errors"][0]
    assert body["available_columns"] == ["case_id", "activity", "harga"]
    assert body["detected_mapping"] == {
        "case_col": "case_id",
        "activity_col": "activity",
        "timestamp_col": None,
    }


def test_all_missing_columns_reported_at_once(assert_rejected):
    assert len(assert_rejected("a,b,c\n1,2,3\n")["errors"]) == 3


@pytest.mark.parametrize("content", ["", "  \n\n", "case_id,activity,timestamp\n"])
def test_empty_file(assert_rejected, content):
    assert "kosong" in assert_rejected(content)["errors"][0]


def test_txt_rejected(assert_rejected):
    error = assert_rejected(VALID_CSV, "log.txt")["errors"][0]
    assert ".txt" in error and ".csv" in error and ".xlsx" in error


@pytest.mark.parametrize("filename", ["rusak.xlsx", "rusak.csv"])
def test_unreadable_file(assert_rejected, filename):
    body = assert_rejected(b"PK\x03\x04\x00\x00bukan file asli", filename)
    assert "tidak bisa dibaca" in body["errors"][0]


def test_mostly_broken_timestamps(assert_rejected):
    body = assert_rejected(
        "case_id,activity,timestamp\n"
        "1,A,2024-01-01\n1,B,rusak\n1,C,xx\n1,D,2024-99-99\n"
    )
    assert "50%" in body["errors"][0]
    assert "'rusak'" in body["errors"][0]
    assert body["available_columns"] == ["case_id", "activity", "timestamp"]


def test_all_rows_invalid(assert_rejected):
    body = assert_rejected("case_id,activity,timestamp\n1,,2024-01-01\n,B,2024-01-02\n")
    assert "Semua baris tidak valid" in body["errors"][0]


# --- Dataset diterima dengan peringatan --------------------------------------

def test_some_broken_timestamps(upload):
    response = upload(VALID_CSV + "2,Arsip,rusak,200\n")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["summary"]["num_events"] == 6
    assert len(body["warnings"]) == 1
    assert "1 baris dibuang karena timestamp" in body["warnings"][0]


def test_exactly_half_broken_timestamps_is_accepted(upload):
    response = upload(
        "case_id,activity,timestamp\n"
        "1,A,2024-01-01\n1,B,2024-01-02\n1,C,rusak\n1,D,rusak\n"
    )
    assert response.status_code == 200, response.text
    assert response.json()["summary"]["num_events"] == 2


def test_missing_values_are_dropped(upload):
    response = upload(
        VALID_CSV + ",Arsip,2024-01-03,1\n2,   ,2024-01-03,1\n2,Arsip,,1\n"
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["summary"]["num_events"] == 6
    assert len(body["warnings"]) == 1
    assert "3 baris dibuang" in body["warnings"][0]


def test_single_event_cases_warning(upload):
    response = upload("case_id,activity,timestamp\n1,A,2024-01-01\n2,A,2024-01-02\n")
    assert response.status_code == 200, response.text
    assert "hanya memiliki 1 event" in response.json()["warnings"][0]


# --- Mapping kolom -----------------------------------------------------------

NONSTANDARD_CSV = (
    "no_klaim,langkah,tgl\n1,A,2024-01-01\n1,B,2024-01-02\n2,A,2024-01-03\n"
)


def test_nonstandard_columns_need_manual_mapping(upload, assert_rejected):
    assert_rejected(NONSTANDARD_CSV)

    mapping = {
        "case_col": "no_klaim",
        "activity_col": "langkah",
        "timestamp_col": "tgl",
    }
    response = upload(NONSTANDARD_CSV, **mapping)
    assert response.status_code == 200, response.text
    assert response.json()["mapping"] == mapping
    assert response.json()["summary"]["num_cases"] == 2


def test_manual_mapping_overrides_detection(upload):
    response = upload(
        "case_id,activity,nama_langkah,timestamp\n"
        "1,X,A,2024-01-01\n1,X,B,2024-01-02\n",
        activity_col="nama_langkah",
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mapping"]["activity_col"] == "nama_langkah"
    assert body["mapping"]["case_col"] == "case_id"
    assert body["summary"]["num_activities"] == 2


def test_manual_mapping_unknown_column(assert_rejected):
    body = assert_rejected(VALID_CSV, case_col="salah")
    assert "'salah'" in body["errors"][0]
    assert "case_id, activity_name, timestamp, amount" in body["errors"][0]


def test_manual_mapping_same_column_twice(assert_rejected):
    body = assert_rejected(VALID_CSV, case_col="case_id", activity_col="case_id")
    assert "case id dan activity" in body["errors"][0]


# --- Dataset asli ------------------------------------------------------------

@pytest.mark.skipif(not REAL_DATASET.exists(), reason="dataset asli tidak tersedia")
def test_real_dataset(upload):
    response = upload(REAL_DATASET.read_bytes(), REAL_DATASET.name)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["summary"]["num_events"] == 180_000
    assert body["summary"]["num_cases"] == 30_000
    assert body["summary"]["num_activities"] == 6
    assert body["summary"]["num_variants"] == 15
    assert len(body["summary"]["attribute_columns"]) == 11
    assert body["warnings"] == []


# --- Teks seperti "NA" bukan sel kosong -----------------------------------------------

NA_CSV = """case_id,activity,timestamp,amount,note
NA,None,2024-01-01 08:00:00,100,NA
NA,null,2024-01-01 09:00:00,N/A,
B,None,2024-01-02 08:00:00,,ok
B,null,2024-01-02 09:00:00,200,ok
"""


def test_na_text_in_required_columns_is_kept(client, upload):
    """Dataset Sepsis punya case bernama "NA"; dulu event-nya ikut dibuang."""
    body = upload(NA_CSV).json()
    assert body["warnings"] == []
    assert body["summary"]["num_cases"] == 2
    assert body["summary"]["num_events"] == 4
    alpha = client.get(f"/api/datasets/{body['dataset_id']}/mine/alpha").json()
    assert sorted(alpha["aliases"].values()) == ["None", "null"]


def test_na_text_in_attributes_still_means_missing():
    from app.core.validation import load_and_validate

    df = load_and_validate(NA_CSV.encode(), "log.csv").df
    # "N/A" dan sel kosong tidak menghalangi kolom angka.
    assert pd.api.types.is_numeric_dtype(df["amount"])
    assert df["amount"].isna().sum() == 2
    assert df["note"].isna().sum() == 2


def test_na_text_in_excel_is_kept(upload):
    df = pd.read_csv(io.StringIO(NA_CSV), dtype=str, keep_default_na=False)
    buffer = io.BytesIO()
    df.to_excel(buffer, index=False, engine="openpyxl")
    body = upload(buffer.getvalue(), "log.xlsx").json()
    assert body["warnings"] == []
    assert body["summary"]["num_cases"] == 2


def test_empty_required_cells_are_still_dropped(upload):
    csv = VALID_CSV + ",Daftar,2024-01-03 08:00:00,300\n3,,2024-01-03 09:00:00,300\n"
    body = upload(csv).json()
    assert body["summary"]["num_events"] == 6
    assert "2 baris dibuang karena ada nilai kosong" in body["warnings"][0]
