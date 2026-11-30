"""Shared test setup: make the repo root importable and give tests a scratch data folder."""

import gzip
import json
import os
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import build  # noqa: E402


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    """Point build.py at an empty data/ folder inside tmp_path."""
    data = tmp_path / "data"
    raw = data / "raw"
    raw.mkdir(parents=True)
    monkeypatch.setattr(build, "DATA_DIR", str(data))
    monkeypatch.setattr(build, "RAW_DIR", str(raw))
    monkeypatch.setattr(build, "HISTORY_CSV", str(data / "history.csv"))
    return data


def write_raw(data_dir, day, slug, source, pages):
    """Write data/raw/<day>/<slug>.json.gz in the same shape fetch.py saves."""
    folder = data_dir / "raw" / day
    folder.mkdir(parents=True, exist_ok=True)
    with gzip.open(folder / f"{slug}.json.gz", "wt", encoding="utf-8") as f:
        json.dump({"source": source, "fetched_at": f"{day}T13:00:00+00:00",
                   "count": 0, "pages": pages}, f)


def greenhouse_board(name, token, ids):
    """A minimal Greenhouse source and its one-page response listing the given job ids."""
    source = {"name": name, "ats": "greenhouse", "token": token}
    jobs = [{"id": i, "title": f"Financial Analyst {i}", "location": {"name": "Dallas, TX"},
             "departments": [], "first_published": "2026-11-01T09:00:00-05:00",
             "absolute_url": f"https://job-boards.greenhouse.io/{token}/jobs/{i}"} for i in ids]
    return source, [{"jobs": jobs}]
