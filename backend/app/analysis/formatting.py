"""Durasi dan angka siap tampil dalam gaya Indonesia."""

from datetime import date

from pydantic import BaseModel

MINUTE, HOUR, DAY = 60, 3600, 86400
MONTHS = (
    "Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
    "September", "Oktober", "November", "Desember",
)


class Duration(BaseModel):
    """`seconds` untuk grafik dan pengurutan, `text` untuk dibaca pengguna."""

    seconds: float
    text: str


def duration(seconds: float) -> Duration:
    return Duration(seconds=round(float(seconds), 3), text=duration_text(seconds))


def duration_text(seconds: float) -> str:
    """Satuan terbesar yang masih enak dibaca: 432.000 detik menjadi 5,0 hari."""
    if seconds >= 2 * DAY:
        return f"{number(seconds / DAY, 1)} hari"
    if seconds >= HOUR:
        return f"{number(seconds / HOUR, 1)} jam"
    if seconds >= MINUTE:
        return f"{number(seconds / MINUTE, 1)} menit"
    return f"{number(seconds, 0)} detik"


def number(value: float, digits: int = 0) -> str:
    """1234567.8 menjadi 1.234.567,8 bila digits=1."""
    return f"{value:,.{digits}f}".translate(str.maketrans(",.", ".,"))


def date_text(value: date) -> str:
    return f"{value.day} {MONTHS[value.month - 1]} {value.year}"


def share(part: float, total: float) -> float:
    """Persentase 0–100; 0 bila pembaginya kosong."""
    return round(100 * part / total, 6) if total else 0.0


def percent_text(percentage: float) -> str:
    if 0 < percentage < 0.01:
        return "<0,01%"
    return f"{number(percentage, 2)}%"
