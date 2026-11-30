"""first_seen, last_seen, removed and reopened logic in build.build_history()."""

import build
import status
from conftest import greenhouse_board, write_raw

D1, D2, D3, D4 = "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"


def by_id(rows):
    return {r["posting_id"]: r for r in rows}


def test_first_day_postings_are_first_run(data_dir):
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1, 2]))
    rows = by_id(build.build_history())
    for pid in ("a:1", "a:2"):
        r = rows[pid]
        assert (r["first_run"], r["first_seen"], r["last_seen"], r["status"], r["removed_date"]) \
            == ("true", D1, D1, "open", "")


def test_new_posting_after_first_day_is_not_first_run(data_dir):
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1]))
    write_raw(data_dir, D2, "a", *greenhouse_board("A", "a", [1, 2]))
    rows = by_id(build.build_history())
    assert rows["a:2"]["first_run"] == "false"
    assert rows["a:2"]["first_seen"] == D2
    assert rows["a:1"]["first_seen"] == D1
    assert rows["a:1"]["last_seen"] == D2


def test_posting_no_longer_listed_is_removed(data_dir):
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1, 2]))
    write_raw(data_dir, D2, "a", *greenhouse_board("A", "a", [2]))
    r = by_id(build.build_history())["a:1"]
    assert (r["status"], r["removed_date"], r["last_seen"]) == ("removed", D2, D1)


def test_failed_source_day_removes_nothing(data_dir):
    # Source A has no raw file on D2 (it failed), so its postings stay open.
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1]))
    write_raw(data_dir, D2, "b", *greenhouse_board("B", "b", [9]))
    r = by_id(build.build_history())["a:1"]
    assert (r["status"], r["removed_date"], r["last_seen"]) == ("open", "", D1)


def test_removed_posting_listed_again_reopens(data_dir):
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1, 2]))
    write_raw(data_dir, D2, "a", *greenhouse_board("A", "a", [2]))        # 1 removed
    write_raw(data_dir, D3, "a", *greenhouse_board("A", "a", [1, 2]))     # 1 back
    r = by_id(build.build_history())["a:1"]
    assert r["status"] == "open"
    assert r["removed_date"] == ""          # cleared
    assert r["first_seen"] == D1            # unchanged
    assert r["first_run"] == "true"         # unchanged
    assert r["last_seen"] == D3


def test_removed_date_is_the_latest_removal(data_dir):
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1, 2]))
    write_raw(data_dir, D2, "a", *greenhouse_board("A", "a", [2]))
    write_raw(data_dir, D3, "a", *greenhouse_board("A", "a", [1, 2]))
    write_raw(data_dir, D4, "a", *greenhouse_board("A", "a", [2]))
    r = by_id(build.build_history())["a:1"]
    assert (r["status"], r["removed_date"], r["last_seen"]) == ("removed", D4, D3)


def test_first_run_is_per_source(data_dir):
    # Source B is added on D2: its first file's postings are first_run too.
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1]))
    write_raw(data_dir, D2, "a", *greenhouse_board("A", "a", [1]))
    write_raw(data_dir, D2, "b", *greenhouse_board("B", "b", [5]))
    write_raw(data_dir, D3, "b", *greenhouse_board("B", "b", [5, 6]))
    rows = by_id(build.build_history())
    assert rows["b:5"]["first_run"] == "true" and rows["b:5"]["first_seen"] == D2
    assert rows["b:6"]["first_run"] == "false"


def test_rows_sorted_by_posting_id(data_dir):
    write_raw(data_dir, D1, "b", *greenhouse_board("B", "b", [3, 1]))
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [2]))
    ids = [r["posting_id"] for r in build.build_history()]
    assert ids == sorted(ids) == ["a:2", "b:1", "b:3"]


def test_build_is_reproducible(data_dir):
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1, 2]))
    write_raw(data_dir, D2, "a", *greenhouse_board("A", "a", [2, 3]))
    build.write_history(build.build_history())
    first = (data_dir / "history.csv").read_bytes()
    build.write_history(build.build_history())
    assert (data_dir / "history.csv").read_bytes() == first


def test_todays_changes_leave_out_first_run(data_dir):
    write_raw(data_dir, D1, "a", *greenhouse_board("A", "a", [1, 2]))
    write_raw(data_dir, D2, "a", *greenhouse_board("A", "a", [2, 3]))
    write_raw(data_dir, D2, "b", *greenhouse_board("B", "b", [7]))   # b's first file
    rows = build.build_history()
    new, removed = status.todays_changes(rows, D2)
    assert [r["posting_id"] for r in new] == ["a:3"]       # b:7 is first-run, so not "new"
    assert [r["posting_id"] for r in removed] == ["a:1"]
