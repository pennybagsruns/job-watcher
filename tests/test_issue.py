"""The daily issue lists every new and removed posting with a link, even on big days."""

import issue


def row(i, in_role=False):
    return {"posting_id": f"a:{i}", "title": f"Analyst [{i}]", "url": f"https://example.com/jobs/{i}",
            "employer": "Acme", "location": "Dallas, TX", "in_role": "true" if in_role else "false"}


STATUS = {"open": 10, "sources": [{"name": "A", "ok": True, "count": 10},
                                  {"name": "B", "ok": False, "count": 0}]}


def test_small_day_fits_in_the_issue_body():
    parts = issue.make_parts("2026-11-29", [row(1, True)], [row(2)], STATUS)
    assert len(parts) == 1
    body = parts[0]
    assert "](https://example.com/jobs/1)" in body and "](https://example.com/jobs/2)" in body
    assert "Failed sources: B" in body
    assert "Analyst (1)" in body          # brackets in titles can't break the link


def test_quiet_day_still_gets_a_report():
    [body] = issue.make_parts("2026-11-29", [], [], STATUS)
    assert body.count("_None today._") == 2


def test_big_day_continues_in_comments_without_dropping_postings():
    new = [row(i) for i in range(1500)]
    removed = [row(i) for i in range(1500, 3000)]
    parts = issue.make_parts("2026-11-29", new, removed, STATUS, limit=20000)
    assert len(parts) > 1
    assert all(len(p) <= 20000 for p in parts)
    text = "".join(parts)
    for i in range(3000):
        assert f"](https://example.com/jobs/{i})" in text
    assert all(p.startswith(issue.MARKER) for p in parts[1:])   # comments the script can replace
    assert "continued" in parts[1]
