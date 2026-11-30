"""Every source on the watch list converts to the common history columns.

tests/fixtures/<source>.json holds a few real postings saved from each source's
raw file, in the same shape fetch.py writes.
"""

import json
import os
import re

import pytest

import build
from check_sources import SOURCES
from conftest import write_raw
from fetch import slugify

FIXTURES = os.path.join(os.path.dirname(__file__), "fixtures")
SLUGS = [slugify(s["name"]) for s in SOURCES]
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
POSTING_FIELDS = ["posting_id", "source", "source_id", "employer", "title", "location",
                  "department", "posted_date", "url", "in_role"]

# The raw title field for each kind of board, to check the title carries over unchanged.
RAW_TITLE = {"workday": "title", "oracle": "Title", "greenhouse": "title", "lever": "text"}


def raw_items(src, pages):
    ats = src["ats"]
    if ats == "workday":
        return [p for page in pages for p in page["jobPostings"]]
    if ats == "oracle":
        return [r for page in pages for item in page["items"] for r in item["requisitionList"]]
    if ats == "greenhouse":
        return [j for page in pages for j in page["jobs"]]
    return [j for page in pages for j in page]


def test_every_source_has_a_fixture():
    assert len(SOURCES) >= 15
    assert len(set(SLUGS)) == len(SLUGS)
    for slug in SLUGS:
        assert os.path.exists(os.path.join(FIXTURES, f"{slug}.json")), f"no fixture for {slug}"


@pytest.mark.parametrize("slug", SLUGS)
def test_source_converts_to_common_columns(slug, data_dir):
    with open(os.path.join(FIXTURES, f"{slug}.json"), encoding="utf-8") as f:
        fixture = json.load(f)
    src, pages = fixture["source"], fixture["pages"]
    write_raw(data_dir, "2026-11-29", slug, src, pages)

    postings = build.read_raw_file(slug, str(data_dir / "raw" / "2026-11-29" / f"{slug}.json.gz"))
    items = raw_items(src, pages)
    assert len(postings) == len(items) > 0

    for p, item in zip(postings.values(), items):
        assert set(POSTING_FIELDS) <= set(p)
        assert p["posting_id"] == f"{slug}:{p['source_id']}"
        assert p["source"] == slug
        assert p["source_id"]
        assert p["employer"] == build.employer_name(src["name"])
        assert p["title"] == item[RAW_TITLE[src["ats"]]]
        assert p["url"].startswith("https://")
        assert p["posted_date"] == "" or DATE_RE.match(p["posted_date"])
        assert p["in_role"] in ("true", "false")
        assert p["in_role"] == ("true" if build.is_in_role(p["title"]) else "false")
        assert isinstance(p["location"], str) and isinstance(p["department"], str)


@pytest.mark.parametrize("slug", SLUGS)
def test_source_builds_history_rows(slug, data_dir):
    with open(os.path.join(FIXTURES, f"{slug}.json"), encoding="utf-8") as f:
        fixture = json.load(f)
    write_raw(data_dir, "2026-11-29", slug, fixture["source"], fixture["pages"])
    rows = build.build_history()
    assert rows
    for r in rows:
        assert set(build.COLUMNS) <= set(r)
        assert (r["first_run"], r["first_seen"], r["last_seen"], r["status"], r["removed_date"]) \
            == ("true", "2026-11-29", "2026-11-29", "open", "")
