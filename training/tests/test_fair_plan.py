"""The FAIR Plan's policy report can drop ZIP rows that its own total still counts."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

from fetch_fair_plan import dropped_rows  # noqa: E402


def row(zip_code, county, high_risk):
    values = [0] * 15
    values[10] = high_risk
    return (zip_code, county, values)


def totals(high_risk):
    return row("", "", high_risk)[2]


def test_nothing_is_recovered_when_the_reports_list_the_same_zips():
    rows = [row("95901", "Yuba", 100)]
    assert dropped_rows(rows, rows, totals(100)) is None


def test_rows_missing_from_one_county_are_recovered_from_the_total_row():
    policies = [row("95901", "Yuba", 100)]
    premiums = [row("95901", "Yuba", 200_000), row("95962", "Yuba", 900), row("95972", "Yuba", 100)]
    county, zips, policy_values, premium_values = dropped_rows(policies, premiums, totals(103))
    assert (county, zips) == ("Yuba", ["95962", "95972"])
    assert policy_values[10] == 3
    assert premium_values[10] == 1_000


def test_missing_rows_in_two_counties_cannot_be_split_so_the_run_stops():
    policies = [row("95901", "Yuba", 100)]
    premiums = [row("95901", "Yuba", 5), row("95962", "Yuba", 9), row("96001", "Shasta", 9)]
    with pytest.raises(SystemExit):
        dropped_rows(policies, premiums, totals(110))


def test_a_gap_that_does_not_match_the_orphaned_premium_stops_the_run():
    policies = [row("95901", "Yuba", 100)]
    premiums = [row("95901", "Yuba", 5), row("95962", "Yuba", 9)]
    with pytest.raises(SystemExit):
        dropped_rows(policies, premiums, totals(100))


def test_a_zip_with_policies_and_no_premium_stops_the_run():
    with pytest.raises(SystemExit):
        dropped_rows([row("95901", "Yuba", 100), row("95902", "Yuba", 1)], [row("95901", "Yuba", 5)], totals(101))
