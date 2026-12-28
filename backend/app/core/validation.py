"""Membaca file event log, mendeteksi kolom wajib, dan memvalidasi isinya."""

import io
from dataclasses import asdict, dataclass, field
from pathlib import Path

import pandas as pd

SUPPORTED_EXTENSIONS = (".csv", ".xlsx")

# Saat membaca file, hanya sel yang benar-benar kosong yang dianggap kosong.
# Bawaan pandas juga membuang teks seperti "NA" atau "None", padahal itu bisa
# nama case (dataset Sepsis punya case "NA") atau nama aktivitas.
READ_OPTIONS = {"dtype": str, "keep_default_na": False, "na_values": [""]}
# Di kolom atribut, teks ini tetap berarti "tidak ada nilai", supaya kolom angka
# seperti "N/A" untuk klaim tanpa nominal tetap dikenali sebagai angka.
MISSING_TEXT = (
    "#N/A", "#N/A N/A", "#NA", "-1.#IND", "-1.#QNAN", "-NaN", "-nan", "1.#IND",
    "1.#QNAN", "<NA>", "N/A", "NA", "NULL", "NaN", "None", "n/a", "nan", "null",
)
CSV_DELIMITERS = (",", ";", "\t", "|")
MAX_TIMESTAMP_FAILURE_RATIO = 0.5

# Urutan menentukan prioritas bila beberapa kolom cocok sekaligus.
COLUMN_CANDIDATES = {
    "case_col": ["case_id", "caseid", "case", "case:concept:name", "trace_id"],
    "activity_col": [
        "activity", "activity_name", "event", "event_name",
        "concept:name", "task", "aktivitas",
    ],
    "timestamp_col": [
        "timestamp", "time", "time:timestamp", "datetime",
        "date", "start_time", "waktu",
    ],
}
ROLE_LABELS = {
    "case_col": "case id",
    "activity_col": "activity",
    "timestamp_col": "timestamp",
}


@dataclass(frozen=True)
class ColumnMapping:
    case_col: str
    activity_col: str
    timestamp_col: str


@dataclass
class ValidatedData:
    df: pd.DataFrame
    mapping: ColumnMapping
    warnings: list[str] = field(default_factory=list)


class DatasetValidationError(Exception):
    """Dataset ditolak; tidak boleh diproses maupun disimpan."""

    def __init__(
        self,
        errors: list[str],
        available_columns: list[str] | None = None,
        detected_mapping: dict[str, str | None] | None = None,
    ):
        super().__init__("; ".join(errors))
        self.errors = errors
        self.available_columns = available_columns or []
        self.detected_mapping = detected_mapping or dict.fromkeys(COLUMN_CANDIDATES)


def load_and_validate(
    content: bytes,
    filename: str,
    case_col: str | None = None,
    activity_col: str | None = None,
    timestamp_col: str | None = None,
) -> ValidatedData:
    """Jalankan seluruh validasi. Melempar DatasetValidationError bila ditolak."""
    df, warnings = read_table(content, filename)
    mapping = resolve_mapping(
        list(df.columns),
        {
            "case_col": case_col,
            "activity_col": activity_col,
            "timestamp_col": timestamp_col,
        },
    )
    df, cleaning_warnings = clean_rows(df, mapping)
    return ValidatedData(df, mapping, warnings + cleaning_warnings)


# --------------------------------------------------------------------------
# Membaca file
# --------------------------------------------------------------------------

def read_table(content: bytes, filename: str) -> tuple[pd.DataFrame, list[str]]:
    """Baca file menjadi DataFrame yang semua kolomnya masih berupa teks.

    Semua dibaca sebagai teks supaya case id seperti "001" tidak berubah
    menjadi angka 1.
    """
    extension = Path(filename).suffix.lower()
    if extension not in SUPPORTED_EXTENSIONS:
        raise DatasetValidationError([
            f"Format file '{extension or filename}' tidak didukung. "
            "Gunakan file .csv atau .xlsx."
        ])
    if not content.strip():
        raise DatasetValidationError(["File kosong: tidak ada data di dalamnya."])

    df, warnings = _read_csv(content) if extension == ".csv" else _read_excel(content)

    original = [str(col) for col in df.columns]
    stripped = [col.strip() for col in original]
    # Jangan rapikan nama kolom bila hasilnya justru membuat nama kembar.
    df.columns = stripped if len(set(stripped)) == len(stripped) else original

    if df.empty:
        raise DatasetValidationError(
            ["File kosong: tidak ada baris data di dalamnya."], list(df.columns)
        )
    return df, warnings


def _read_csv(content: bytes) -> tuple[pd.DataFrame, list[str]]:
    if b"\x00" in content:
        raise DatasetValidationError(
            ["File tidak bisa dibaca: isinya bukan teks CSV yang valid."]
        )
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1252", errors="replace")

    header = text.lstrip().split("\n", 1)[0]
    # CSV dari Excel berbahasa Indonesia biasanya memakai titik koma.
    delimiter = max(CSV_DELIMITERS, key=header.count)
    try:
        # index_col=False: jangan jadikan kolom pertama sebagai index ketika
        # baris data punya pemisah berlebih di ujungnya.
        df = pd.read_csv(io.StringIO(text), sep=delimiter, index_col=False, **READ_OPTIONS)
    except pd.errors.EmptyDataError:
        raise DatasetValidationError(["File kosong: tidak ada data di dalamnya."])
    except ValueError as exc:  # termasuk pd.errors.ParserError
        raise DatasetValidationError([f"File CSV tidak bisa dibaca: {exc}"])
    return df, []


def _read_excel(content: bytes) -> tuple[pd.DataFrame, list[str]]:
    try:
        with pd.ExcelFile(io.BytesIO(content), engine="openpyxl") as book:
            sheet_names = book.sheet_names
            df = pd.read_excel(book, sheet_name=0, **READ_OPTIONS)
    except Exception as exc:
        # openpyxl melempar banyak jenis exception untuk file rusak
        # (BadZipFile, KeyError, InvalidFileException, dan lainnya).
        raise DatasetValidationError([
            "File Excel tidak bisa dibaca: file rusak atau bukan .xlsx yang valid."
        ]) from exc

    warnings = []
    if len(sheet_names) > 1:
        warnings.append(
            f"File Excel berisi {len(sheet_names)} sheet; "
            f"hanya sheet pertama ('{sheet_names[0]}') yang dibaca."
        )
    return df, warnings


# --------------------------------------------------------------------------
# Pemetaan kolom
# --------------------------------------------------------------------------

def _normalize(name: str) -> str:
    for char in (" ", "_", ":"):
        name = name.replace(char, "")
    return name.lower()


def resolve_mapping(
    columns: list[str], manual: dict[str, str | None]
) -> ColumnMapping:
    """Gabungkan mapping manual dengan deteksi otomatis (manual menang)."""
    manual = {role: (name or "").strip() or None for role, name in manual.items()}
    available = ", ".join(columns)
    errors: list[str] = []
    mapping: dict[str, str | None] = dict.fromkeys(COLUMN_CANDIDATES)

    for role, name in manual.items():
        if name is None:
            continue
        if name in columns:
            mapping[role] = name
        else:
            errors.append(
                f"Kolom '{name}' yang dipilih untuk {ROLE_LABELS[role]} tidak ada "
                f"di file. Kolom yang tersedia di file: {available}."
            )

    for role, candidates in COLUMN_CANDIDATES.items():
        if manual[role] is not None:
            continue
        # Kolom yang sudah dipakai peran lain tidak boleh terdeteksi lagi.
        # reversed(): bila dua nama kolom setara, yang paling kiri yang dipakai.
        free_columns = {
            _normalize(col): col
            for col in reversed(columns)
            if col not in mapping.values()
        }
        keys = [_normalize(candidate) for candidate in candidates]
        mapping[role] = next(
            (free_columns[key] for key in keys if key in free_columns), None
        )
        if mapping[role] is None:
            errors.append(
                f"Kolom {ROLE_LABELS[role]} tidak ditemukan. "
                f"Kolom yang tersedia di file: {available}. "
                f"Pilih secara manual kolom mana yang berisi {ROLE_LABELS[role]}."
            )

    used = [name for name in mapping.values() if name is not None]
    for name in dict.fromkeys(n for n in used if used.count(n) > 1):
        roles = " dan ".join(ROLE_LABELS[r] for r, n in mapping.items() if n == name)
        errors.append(
            f"Kolom '{name}' dipilih sekaligus untuk {roles}, padahal masing-masing "
            f"harus memakai kolom berbeda. Kolom yang tersedia di file: {available}."
        )

    if errors:
        raise DatasetValidationError(errors, columns, mapping)
    return ColumnMapping(**mapping)


# --------------------------------------------------------------------------
# Pembersihan baris
# --------------------------------------------------------------------------

def clean_rows(
    df: pd.DataFrame, mapping: ColumnMapping
) -> tuple[pd.DataFrame, list[str]]:
    """Buang baris tidak valid dan ubah kolom ke tipe data yang sesuai."""
    columns = list(df.columns)
    available = ", ".join(columns)
    required = list(asdict(mapping).values())
    warnings: list[str] = []
    df = df.copy()

    def rejection(message: str) -> DatasetValidationError:
        return DatasetValidationError(
            [f"{message} Kolom yang tersedia di file: {available}."],
            columns,
            asdict(mapping),
        )

    for col in required:
        text = df[col].astype("string").str.strip()
        df[col] = text.mask((text == "").fillna(False).astype(bool))

    missing = df[required].isna()
    missing_rows = missing.any(axis=1)
    if missing_rows.any():
        details = ", ".join(
            f"'{col}': {_number(missing[col].sum())}"
            for col in required
            if missing[col].any()
        )
        if missing_rows.all():
            raise rejection(
                "Semua baris tidak valid karena ada nilai kosong di kolom wajib "
                f"({details})."
            )
        warnings.append(
            f"{_number(missing_rows.sum())} baris dibuang karena ada nilai kosong "
            f"di kolom wajib ({details})."
        )
        df = df[~missing_rows].copy()

    raw_timestamps = df[mapping.timestamp_col]
    timestamps, timestamp_warnings = parse_timestamps(raw_timestamps)
    failed = timestamps.isna()
    if failed.any():
        examples = ", ".join(f"'{v}'" for v in raw_timestamps[failed].unique()[:3])
        details = (
            f"{_number(failed.sum())} dari {_number(len(df))} nilai di kolom "
            f"'{mapping.timestamp_col}' tidak dikenali sebagai tanggal "
            f"(contoh: {examples})."
        )
        if failed.mean() > MAX_TIMESTAMP_FAILURE_RATIO:
            raise rejection(
                f"Lebih dari 50% timestamp gagal dibaca: {details} "
                "Pastikan kolom timestamp yang dipilih sudah benar."
            )
        warnings.append(
            f"{_number(failed.sum())} baris dibuang karena timestamp gagal dibaca: "
            f"{details}"
        )
    df[mapping.timestamp_col] = timestamps
    df = df[~failed].reset_index(drop=True)
    warnings.extend(timestamp_warnings)

    for col in columns:
        if col not in required:
            values = df[col].mask(df[col].isin(MISSING_TEXT))
            df[col] = _to_numeric_if_possible(values)

    if df[mapping.case_col].is_unique:
        warnings.append(
            "Semua case hanya memiliki 1 event, sehingga tidak ada urutan "
            f"aktivitas yang bisa dianalisis. Periksa apakah '{mapping.case_col}' "
            "memang kolom case id."
        )
    return df, warnings


def parse_timestamps(text: pd.Series) -> tuple[pd.Series, list[str]]:
    """Ubah teks menjadi datetime; nilai yang tidak dikenali menjadi NaT."""
    warnings: list[str] = []

    # pandas mau menerima "now", "75", atau "14:08" dan mengarang tanggalnya.
    # Nilai seperti itu bukan timestamp yang sah, jadi disingkirkan dulu.
    not_a_date = (
        ~text.str.contains(r"\d")
        | (text.str.fullmatch(r"\d+([.,]\d+)?") & ~text.str.fullmatch(r"\d{8}|\d{14}"))
        | text.str.match(r"\d{1,2}:\d{2}")
    ).astype(bool)
    text = text.mask(not_a_date)

    parsed = _to_utc(text, format="ISO8601")

    # Format seperti 03/04/2021 harus dibaca seragam untuk seluruh kolom;
    # bila ditebak per baris, hari dan bulan bisa tertukar tanpa ketahuan.
    remaining = text[parsed.isna() & text.notna()]
    parts = remaining.str.extract(r"^(\d{1,2})[/.\-](\d{1,2})[/.\-]\d{2,4}")
    numeric_date = parts[0].notna()
    if numeric_date.any():
        first = parts.loc[numeric_date, 0].astype(int)
        second = parts.loc[numeric_date, 1].astype(int)
        has_day_first = bool((first > 12).any())
        has_month_first = bool((second > 12).any())
        day_first = has_day_first or not has_month_first
        dates = remaining[numeric_date]
        if has_day_first == has_month_first:
            warnings.append(
                "Urutan hari dan bulan pada timestamp tidak bisa dipastikan "
                f"(contoh: '{dates.iloc[0]}'). "
                "Tanggal dibaca sebagai hari/bulan/tahun."
            )
        parsed.loc[dates.index] = _to_utc(dates, format="mixed", dayfirst=day_first)

    others = remaining[~numeric_date]
    if len(others):
        parsed.loc[others.index] = _to_utc(others, format="mixed")

    has_offset = text.str.contains(r":\d{2}.*[+-]\d{2}:?\d{2}$").fillna(False)
    zero_offset = text.str.contains(r"[+-]00:?00$").fillna(False)
    if (has_offset & ~zero_offset).any():
        warnings.append("Timestamp memuat zona waktu; semua waktu dikonversi ke UTC.")
    return parsed.dt.tz_localize(None), warnings


def _to_utc(text: pd.Series, **kwargs) -> pd.Series:
    # Satuan disamakan karena default pandas 2 (ns) dan pandas 3 (us) berbeda.
    parsed = pd.to_datetime(text, errors="coerce", utc=True, **kwargs)
    # copy(): hasil accessor .dt dianggap salinan read-only oleh pandas 2.
    return parsed.dt.as_unit("us").copy()


def _to_numeric_if_possible(series: pd.Series) -> pd.Series:
    try:
        return pd.to_numeric(series)
    except (ValueError, TypeError):
        return series


def _number(value: int) -> str:
    """Format angka gaya Indonesia: 30000 menjadi 30.000."""
    return f"{int(value):,}".replace(",", ".")
