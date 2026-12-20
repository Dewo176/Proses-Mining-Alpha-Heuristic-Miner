import pandas as pd
import pytest

from app.core.eventlog import build_event_log
from app.core.validation import load_and_validate, parse_timestamps, resolve_mapping

NO_MANUAL = {"case_col": None, "activity_col": None, "timestamp_col": None}


def make_log(csv: str):
    data = load_and_validate(csv.encode(), "log.csv")
    return build_event_log(data.df, data.mapping)


def parse(*values):
    return parse_timestamps(pd.Series(values, dtype="string"))


@pytest.mark.parametrize(
    "columns",
    [
        ["case:concept:name", "concept:name", "time:timestamp"],
        ["Case ID", "Activity Name", "Start Time"],
        ["TRACE_ID", "Task", "DateTime"],
        ["CaseID", "Aktivitas", "Waktu"],
    ],
)
def test_column_detection(columns):
    mapping = resolve_mapping(columns, NO_MANUAL)
    assert [mapping.case_col, mapping.activity_col, mapping.timestamp_col] == columns


def test_events_sorted_by_time_and_ties_keep_file_order():
    log = make_log(
        "case_id,activity,timestamp\n"
        "b,Z,2024-01-01 10:00\n"
        "a,Akhir,2024-01-01 12:00\n"
        "b,Y,2024-01-01 10:00\n"
        "a,Awal,2024-01-01 08:00\n"
        "b,X,2024-01-01 10:00\n"
    )
    assert log.traces == {"b": ("Z", "Y", "X"), "a": ("Awal", "Akhir")}


def test_variants_ordered_by_frequency():
    log = make_log(
        "case_id,activity,timestamp\n"
        "1,A,2024-01-01\n"
        "2,A,2024-01-01\n2,B,2024-01-02\n"
        "3,A,2024-01-01\n3,B,2024-01-02\n"
    )
    assert log.variants == [(("A", "B"), 2), (("A",), 1)]
    assert log.activities == ["A", "B"]


def test_leading_zeros_in_case_id_are_kept():
    log = make_log("case_id,activity,timestamp\n01,A,2024-01-01\n1,A,2024-01-01\n")
    assert list(log.traces) == ["01", "1"]


def test_numeric_attributes_are_converted():
    log = make_log("case_id,activity,timestamp,biaya,nama\n1,A,2024-01-01,10.5,Budi\n")
    assert log.df["biaya"].iloc[0] + 1 == 11.5
    assert log.df["nama"].iloc[0] == "Budi"


def test_timestamps_with_and_without_fraction():
    parsed, warnings = parse("2024-01-01 08:00:00.123456", "2024-01-01 08:00:01")
    assert list(parsed) == [
        pd.Timestamp("2024-01-01 08:00:00.123456"),
        pd.Timestamp("2024-01-01 08:00:01"),
    ]
    assert warnings == []


def test_day_first_is_applied_to_whole_column():
    parsed, warnings = parse("03/04/2024 08:00", "25/04/2024 08:00")
    assert list(parsed) == [
        pd.Timestamp("2024-04-03 08:00"),
        pd.Timestamp("2024-04-25 08:00"),
    ]
    assert warnings == []


def test_month_first_is_applied_to_whole_column():
    parsed, warnings = parse("03/04/2024", "04/25/2024")
    assert list(parsed) == [pd.Timestamp("2024-03-04"), pd.Timestamp("2024-04-25")]
    assert warnings == []


def test_ambiguous_date_order_gives_warning():
    parsed, warnings = parse("03/04/2024")
    assert parsed[0] == pd.Timestamp("2024-04-03")
    assert "hari/bulan/tahun" in warnings[0]


def test_year_first_without_zero_padding():
    parsed, _ = parse("2024-9-4 8:00", "2024/9/4")
    assert list(parsed) == [
        pd.Timestamp("2024-09-04 08:00"),
        pd.Timestamp("2024-09-04"),
    ]


@pytest.mark.parametrize("value", ["now", "today", "75", "2012", "14:08:42", "1914.96"])
def test_values_without_a_date_are_not_timestamps(value):
    assert parse(value)[0].isna().all()


def test_timezone_is_converted_to_utc_with_warning():
    parsed, warnings = parse("2024-01-01T08:00:00+07:00", "2024-01-01T02:00:00Z")
    assert list(parsed) == [
        pd.Timestamp("2024-01-01 01:00"),
        pd.Timestamp("2024-01-01 02:00"),
    ]
    assert "UTC" in warnings[0]
