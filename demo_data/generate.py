"""Membuat ulang file CSV di folder ini. Hasilnya selalu sama (seed tetap).

Dari folder backend/:  .venv\\Scripts\\python ..\\demo_data\\generate.py
"""

import csv
import random
from datetime import datetime, timedelta
from pathlib import Path

FOLDER = Path(__file__).parent


def write(name: str, header: list[str], rows: list[list], delimiter=",") -> None:
    with open(FOLDER / name, "w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, delimiter=delimiter, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


def events(
    rng: random.Random, trace: list[str], start: datetime, hours: tuple[float, float]
) -> list[tuple[str, datetime]]:
    """Satu timestamp per aktivitas, berjarak acak, dalam detik bulat."""
    result, time = [], start
    for activity in trace:
        result.append((activity, time))
        time += timedelta(seconds=round(rng.uniform(*hours) * 3600))
    return result


# --- alpha_bersih.csv: L1 dari buku van der Aalst -------------------------------

ORDER, STOCK, PAYMENT = "Terima pesanan", "Cek stok", "Cek pembayaran"
SHIP, AUTO = "Kirim barang", "Verifikasi otomatis"
L1 = (
    [[ORDER, STOCK, PAYMENT, SHIP]] * 3
    + [[ORDER, PAYMENT, STOCK, SHIP]] * 2
    + [[ORDER, AUTO, SHIP]]
)


def alpha_bersih(rng: random.Random) -> None:
    rows = []
    for number, trace in enumerate(L1, start=1):
        start = datetime(2024, 3, 4, 8) + timedelta(
            days=number - 1, minutes=rng.randrange(120)
        )
        for activity, time in events(rng, trace, start, (0.5, 4)):
            rows.append([f"PSN-{number:03}", activity, time])
    write("alpha_bersih.csv", ["case_id", "activity", "timestamp"], rows)


# --- heuristic_cabang.csv: XOR, AND, self-loop, dan noise ------------------------

ARRIVE, INSPECT, LIGHT = "Terima kendaraan", "Periksa kerusakan", "Servis ringan"
DISMANTLE, PARTS, BODY = "Bongkar mesin", "Pesan suku cadang", "Perbaiki bodi"
REBUILD, TEST, HANDOVER = "Rakit kembali", "Uji jalan", "Serahkan kendaraan"


def workshop_traces(rng: random.Random) -> list[list[str]]:
    traces = []
    for number in range(196):
        tests = [TEST] * (1 if number % 5 else rng.choice([2, 3]))
        if number % 9 < 4:
            middle = [LIGHT]
        else:
            # Urutan dua pekerjaan ini bebas: itulah yang dikenali sebagai AND.
            together = [PARTS, BODY] if rng.random() < 0.55 else [BODY, PARTS]
            middle = [DISMANTLE, *together, REBUILD]
        traces.append([ARRIVE, INSPECT, *middle, *tests, HANDOVER])
    # Noise: salah catat urutan, atau ada langkah yang terlewat.
    traces += [
        [INSPECT, ARRIVE, LIGHT, TEST, HANDOVER],
        [ARRIVE, LIGHT, INSPECT, TEST, HANDOVER],
        [ARRIVE, INSPECT, LIGHT, HANDOVER, TEST],
        [ARRIVE, INSPECT, DISMANTLE, REBUILD, TEST, HANDOVER],
    ]
    rng.shuffle(traces)
    return traces


def heuristic_cabang(rng: random.Random) -> None:
    rows = []
    for number, trace in enumerate(workshop_traces(rng), start=1):
        start = datetime(2024, 1, 8, 8) + timedelta(hours=number * 11 + rng.random() * 6)
        vehicle = rng.choice(["Mobil", "Mobil", "Motor"])
        cost = rng.randrange(150, 600) if LIGHT in trace else rng.randrange(900, 4500)
        for activity, time in events(rng, trace, start, (1, 20)):
            rows.append([f"SRV-{number:04}", activity, time, vehicle, cost * 1000])
    write(
        "heuristic_cabang.csv",
        ["case_id", "activity", "timestamp", "jenis_kendaraan", "biaya"],
        rows,
    )


# --- File yang sengaja bermasalah ------------------------------------------------

CLAIM_TRACE = ["Lapor klaim", "Periksa dokumen", "Putuskan klaim", "Bayar klaim"]


def tidak_valid(rng: random.Random) -> None:
    rows = [
        [f"KLM-{number:03}", activity, rng.choice(["Ani", "Budi", "Citra"])]
        for number in range(1, 9)
        for activity in CLAIM_TRACE
    ]
    write("tidak_valid.csv", ["case_id", "activity", "petugas"], rows)


def kolom_berbeda(rng: random.Random) -> None:
    rows = []
    for number in range(1, 31):
        trace = list(CLAIM_TRACE)
        if number % 6 == 0:
            trace[2] = "Tolak klaim"
            trace.pop()
        # Mulai tanggal 15 supaya jelas bahwa formatnya hari/bulan/tahun.
        start = datetime(2024, 5, 15, 8) + timedelta(days=number, hours=rng.random() * 6)
        amount = f"{rng.randrange(500, 9000) * 1000}"
        for activity, time in events(rng, trace, start, (2, 60)):
            rows.append(
                [f"{number:04}", activity, time.strftime("%d/%m/%Y %H:%M"), amount]
            )
    write(
        "kolom_berbeda.csv",
        ["No Klaim", "Kegiatan", "Waktu Kejadian", "Nilai Klaim"],
        rows,
        delimiter=";",
    )


if __name__ == "__main__":
    for build in (alpha_bersih, heuristic_cabang, tidak_valid, kolom_berbeda):
        build(random.Random(2024))
