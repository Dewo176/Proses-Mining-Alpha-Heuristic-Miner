import base64
import csv
import re
from datetime import datetime, timedelta
from io import BytesIO, StringIO
from pathlib import Path

import pytest
from PIL import Image
from pypdf import PdfReader

from app.core.steps import Step, table
from app.export import image as image_module
from app.export.blocks import (
    NOTATION,
    PORTRAIT_WIDTH,
    UNICODE_SUBSCRIPTS,
    formula,
    is_wide,
    render_block,
)
from app.export.pdf import pdf_filename

REAL_DATASET = Path(__file__).parent.parent / "data" / "Insurance_claims_event_log.csv"
needs_real_dataset = pytest.mark.skipif(
    not REAL_DATASET.exists(), reason="dataset asli tidak tersedia"
)
METHODS = ["alpha", "heuristic"]


def png(size=(600, 200), mode="RGBA", kind="PNG") -> str:
    buffer = BytesIO()
    Image.new(mode, size).save(buffer, kind)
    return base64.b64encode(buffer.getvalue()).decode()


def to_csv(*traces: list[str]) -> str:
    """Satu case untuk setiap trace, satu event per menit."""
    buffer = StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["case_id", "activity", "timestamp"])
    for case, trace in enumerate(traces):
        for minute, activity in enumerate(trace):
            time = datetime(2024, 1, 1) + timedelta(minutes=minute)
            writer.writerow([case, activity, time.isoformat()])
    return buffer.getvalue()


L1 = to_csv(*["abcd"] * 3, *["acbd"] * 2, "aed")


@pytest.fixture
def export(client):
    def _export(dataset_id, method="heuristic", parameters=None, image=None):
        body = {
            "method": method,
            "parameters": parameters or {},
            "petri_net_image": image or png(),
        }
        return client.post(f"/api/datasets/{dataset_id}/export/pdf", json=body)

    return _export


@pytest.fixture
def dataset_id(upload):
    return upload(L1, "L1.csv").json()["dataset_id"]


def read_pdf(response) -> tuple[PdfReader, str]:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    reader = PdfReader(BytesIO(response.content), strict=True)
    return reader, squash(" ".join(page.extract_text() for page in reader.pages))


def squash(text: str) -> str:
    """Buang semua spasi: baris baru hasil lipatan teks tidak ikut dibandingkan."""
    return re.sub(r"\s+", "", text)


def as_printed(text: str) -> str:
    """Teks kartu rumus seperti terbaca dari PDF: T_L tercetak T dan L kecil."""

    def plain(match: re.Match) -> str:
        base, subscript, unicode_subscript = match.groups()
        if unicode_subscript:
            return unicode_subscript.translate(UNICODE_SUBSCRIPTS)
        return base + (subscript or "")

    return squash(NOTATION.sub(plain, text))


def check_report(client, dataset_id, method, response):
    reader, text = read_pdf(response)
    assert len(reader.pages) > 3
    result = client.get(f"/api/datasets/{dataset_id}/mine/{method}").json()
    for number, step in enumerate(result["steps"], start=1):
        assert squash(f"{number}. {step['title']}") in text
        assert squash(step["explanation"]) in text
        card = step["formula_card"]
        if card is None:
            assert squash(step["formula"] or "") in text
            continue
        for part in card["parts"]:
            assert as_printed(part["expression"]) in text
            assert as_printed("Dibaca: " + part["reading"]) in text
            if part["example"]:
                assert as_printed("Di data ini: " + part["example"]) in text
        for symbol in card["symbols"]:
            assert as_printed(f"{symbol['symbol']} = {symbol['meaning']}") in text
    for warning in result["warnings"]:
        assert squash(warning["message"]) in text
    assert "→" in text and "⇒" in text
    for number, page in enumerate(reader.pages, start=1):
        footer = squash(page.extract_text())
        assert squash(f"Halaman {number} dari {len(reader.pages)}") in footer
        assert len(footer) > 60, f"halaman {number} kosong"
    return reader, text


# --- Isi laporan -------------------------------------------------------------------

@pytest.mark.parametrize("method", METHODS)
def test_report_for_l1(client, export, dataset_id, method):
    reader, text = check_report(client, dataset_id, method, export(dataset_id, method))
    assert "LaporanProcessMining" in text and "L1.csv" in text
    assert ("Parameteryangdipakai" in text) == (method == "heuristic")
    (picture_page,) = [page for page in reader.pages if page.images]
    assert "Tokenawal" in squash(picture_page.extract_text())


def picture_page(reader: PdfReader):
    return next(page for page in reader.pages if page.images)


@pytest.mark.parametrize("size, landscape", [((3000, 600), True), ((600, 3000), False)])
def test_page_orientation_follows_the_picture(client, export, dataset_id, size, landscape):
    response = export(dataset_id, image=png(size))
    reader, _ = check_report(client, dataset_id, "heuristic", response)
    box = picture_page(reader).mediabox
    assert (box.width > box.height) == landscape


def test_alias_table_makes_room_for_small_text(export, dataset_id):
    def aliases_beside_picture(size) -> bool:
        reader, _ = read_pdf(export(dataset_id, image=png(size)))
        return "AliasAktivitas" in squash(picture_page(reader).extract_text())

    assert aliases_beside_picture((600, 3000))
    # 655 pt untuk 5.800 piksel: teks 72 piksel menjadi 8,1 pt bila tanpa tabel.
    assert not aliases_beside_picture((600, 5800))


def test_legend_lists_only_what_exists(upload, export, dataset_id):
    def legend(uploaded_id, method, **parameters) -> str:
        reader, _ = read_pdf(export(uploaded_id, method, parameters))
        text = squash(picture_page(reader).extract_text())
        return text[text.index("Petrinet"):text.index("Angkadidalamkotak")]

    alpha = legend(dataset_id, "alpha")
    assert "TransitionTokenawalPlaceakhir" in alpha
    assert "Silent" not in alpha and "Masalah" not in alpha
    choice = upload(to_csv(*["abd", "acd"] * 5)).json()["dataset_id"]
    assert "Silenttransition(τ)Tokenawal" in legend(choice, "heuristic")
    # Alpha Miner tidak bisa memodelkan self-loop, jadi b tidak punya place.
    self_loop = upload(to_csv(*["abbc"] * 5)).json()["dataset_id"]
    assert "Masalahstruktural" in legend(self_loop, "alpha")


@needs_real_dataset
def test_report_for_real_dataset(client, upload, export):
    uploaded = upload(REAL_DATASET.read_bytes(), REAL_DATASET.name).json()
    texts = {}
    for method in METHODS:
        response = export(uploaded["dataset_id"], method)
        _, texts[method] = check_report(client, uploaded["dataset_id"], method, response)
        assert "180.000" in texts[method] and "6April2020–26Mei2023" in texts[method]
        assert "FirstNotificationofLoss(FNOL)" in texts[method]
    assert "Masalahstruktural" in texts["alpha"]
    assert "600kali" in texts["heuristic"] and "2%dari30.000case" in texts["heuristic"]


def test_parameters_change_the_report(export, dataset_id):
    parameters = {"min_frequency": 5, "and_threshold": 0.25, "all_tasks_connected": False}
    _, text = read_pdf(export(dataset_id, parameters=parameters))
    assert "Frekuensiminimal(absolut)5kali" in text
    assert "BatasAND0,25" in text
    assert "Hubungkansemuaaktivitastidak" in text


def test_data_warnings_are_included(upload, export):
    content = L1 + "9,a,bukan tanggal\n" + "9,b,2024-01-01T00:00:00\n" * 20
    uploaded = upload(content).json()
    assert uploaded["warnings"]
    _, text = read_pdf(export(uploaded["dataset_id"]))
    assert squash(uploaded["warnings"][0]) in text


@pytest.mark.parametrize("method", METHODS)
def test_special_characters_in_names(upload, export, method):
    names = ["Cek <stok> & kirim", "<b>Café", "</para>", "Überprüfung → €", "審査 🙂", "&amp;"]
    uploaded = upload(to_csv(names, names), "log <i> & é 審.csv").json()
    response = export(uploaded["dataset_id"], method)
    _, text = read_pdf(response)
    for name in names[:4] + names[5:]:
        assert squash(name) in text
    assert "log<i>&é" in text
    assert "tidaktersediadifontPDF" in text
    assert re.search(
        rf'filename="process-mining_{method}_log-i-e_\d{{4}}-\d\d-\d\d\.pdf"',
        response.headers["content-disposition"],
    )


@pytest.mark.parametrize(
    "filename, expected",
    [
        ("Insurance_claims_event_log.csv", "Insurance_claims_event_log"),
        ("../data klaim.xlsx", "data-klaim"),
        ('a"b\r\nc.csv', "a-b-c"),
        ("審査.csv", "dataset"),
        ("x" * 300 + ".csv", "x" * 80),
    ],
)
def test_pdf_filename(filename, expected):
    name = pdf_filename(filename, "alpha", datetime(2026, 3, 9))
    assert name == f"process-mining_alpha_{expected}_2026-03-09.pdf"


# --- Log yang besar atau tidak lazim -------------------------------------------------

def test_wide_matrix_moves_to_landscape_and_is_split(upload, export):
    uploaded = upload(to_csv([f"tugas {i}" for i in range(60)])).json()
    reader, _ = read_pdf(export(uploaded["dataset_id"]))
    parts = []
    for page in reader.pages:
        found = re.findall(
            r"Matriks dependency, kolom (\w+) sampai (\w+)", page.extract_text()
        )
        parts += found
        assert not found or page.mediabox.width > page.mediabox.height
    assert len(parts) > 1
    assert parts[0][0] == "a" and parts[-1][1] == "bh"  # aktivitas ke-60


def test_long_headers_alone_do_not_need_landscape():
    def step(columns, row):
        block = table("Uji", columns, [row])
        return Step(id="uji", title="Uji", explanation="Uji", blocks=[block])

    assert not is_wide(step(["judul kolom yang sangat panjang sekali"] * 5, [1] * 5))
    assert is_wide(step(["A"] * 5, ["isi sel yang sangat panjang sekali " * 3] * 5))


def test_long_formula_breaks_between_its_parts():
    parts = ["a → b ⇔ a > b dan tidak b > a;", "a || b ⇔ a > b dan b > a;", "a # b " * 9]
    text = formula("  ".join(parts), PORTRAIT_WIDTH).text
    assert text.count("<br/>") == 2
    assert "<br/>" not in formula(parts[0] + "  " + parts[1], PORTRAIT_WIDTH).text


def test_one_cell_taller_than_a_page(upload, export):
    uploaded = upload(to_csv([f"Tugas{i % 9}" for i in range(3_000)])).json()
    _, text = read_pdf(export(uploaded["dataset_id"], "heuristic"))
    assert "Langkahperhitungan" in text
    # Alpha menampilkan seluruh trace di satu sel.
    _, text = read_pdf(export(uploaded["dataset_id"], "alpha"))
    assert text.count("a,b,c,d,e,f,g,h,i") >= 333


def test_truncated_table_mentions_the_original_size():
    block = table("Banyak", ["A"], [[i] for i in range(1_234)])
    flowables = render_block(block, 400)
    notes = [f.text for f in flowables if hasattr(f, "text")]
    assert "Banyak" in notes
    assert "Tabel dipotong: ditampilkan 100 dari 1.234 baris." in notes


def test_stopped_mining_needs_no_image(client, upload):
    uploaded = upload(to_csv([f"tugas {i}" for i in range(31)])).json()
    response = client.post(
        f"/api/datasets/{uploaded['dataset_id']}/export/pdf", json={"method": "alpha"}
    )
    _, text = read_pdf(response)
    assert "Petrinettidakdibentuk" in text
    assert "Perhitungandihentikan" in text


# --- Validasi --------------------------------------------------------------------------

def test_unknown_dataset(export):
    response = export("tidak-ada")
    assert response.status_code == 404
    assert "muat ulang" in response.json()["detail"]


@pytest.mark.parametrize(
    "method, parameters, message",
    [
        ("inductive", {}, "pilihannya 'alpha' atau 'heuristic'"),
        ("heuristic", {"dependency_threshold": 2}, "maksimal 1"),
        ("heuristic", {"dependency_threshold": None}, "harus berupa angka"),
        ("heuristic", {"min_frequency": 2.5}, "bilangan bulat"),
        ("heuristic", {"dependensi": 1}, "'dependensi' tidak dikenal"),
        ("alpha", {"dependency_threshold": 0.5}, "tidak dikenal"),
    ],
)
def test_invalid_method_or_parameters(export, dataset_id, method, parameters, message):
    response = export(dataset_id, method, parameters)
    assert response.status_code == 422
    (error,) = response.json()["errors"]
    assert message in error


def test_truncated_png():
    encoded = base64.b64encode(base64.b64decode(png((900, 900), "RGB"))[:200]).decode()
    with pytest.raises(image_module.ImageError, match="bukan file PNG"):
        image_module.decode_png(encoded)


@pytest.mark.parametrize(
    "image, message",
    [
        ("bukan base64!", "bukan file PNG"),
        ("é", "bukan file PNG"),
        (base64.b64encode(b"bukan gambar").decode(), "bukan file PNG"),
        (png(mode="RGB", kind="JPEG"), "bukan file PNG"),
        (png((10_000, 5_001), "1"), "50 juta piksel"),
        (png((20_000, 10_000), "1"), "50 juta piksel"),
        ("A" * (20 * 1024 * 1024 + 4), "maksimal 15 MB"),
    ],
    ids=["base64", "non-ascii", "teks", "jpeg", "piksel", "bom", "15MB"],
)
def test_invalid_image(export, dataset_id, image, message):
    response = export(dataset_id, image=image)
    assert response.status_code == 422
    (error,) = response.json()["errors"]
    assert message in error


def test_missing_image(client, dataset_id):
    response = client.post(
        f"/api/datasets/{dataset_id}/export/pdf", json={"method": "alpha"}
    )
    assert response.status_code == 422
    assert "PNG" in response.json()["errors"][0]


def test_malformed_json(client, dataset_id):
    response = client.post(
        f"/api/datasets/{dataset_id}/export/pdf",
        content="{salah",
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    assert response.json()["errors"] == ["Isi request bukan JSON yang valid."]


# --- Ringkasan analisis bisnis -----------------------------------------------------

def export_business(client, dataset_id):
    body = {
        "method": "heuristic", "petri_net_image": png(), "include_business_analysis": True,
    }
    return client.post(f"/api/datasets/{dataset_id}/export/pdf", json=body)


def test_business_section_is_optional(client, upload, export):
    from tests.test_analysis import DEVIATING

    dataset_id = upload(DEVIATING).json()["dataset_id"]
    _, without = read_pdf(export(dataset_id))
    assert "Ringkasananalisisbisnis" not in without

    _, text = check_report(
        client, dataset_id, "heuristic", export_business(client, dataset_id)
    )
    report = client.get(f"/api/datasets/{dataset_id}/analysis").json()
    assert "Ringkasananalisisbisnis" in text
    for sentence in (
        report["kpi"]["insight"],
        report["waiting"]["bottlenecks"][0]["explanation"],
        "Dataset ini tidak punya kolom yang membedakan pekerjaan mesin dan manusia.",
        report["deviations"]["insight"],
        "Pembayaran sebelum keputusan klaim",
        "Total claim_amount",
    ):
        assert squash(sentence) in text


@needs_real_dataset
def test_business_section_for_the_real_dataset(client, upload):
    dataset_id = upload(REAL_DATASET.read_bytes()).json()["dataset_id"]
    _, text = read_pdf(export_business(client, dataset_id))
    for sentence in ("Mesin dan manusia (user_type)", "40,8 hari", "1.051.766"):
        assert squash(sentence) in text
