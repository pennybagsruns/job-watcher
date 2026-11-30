"""
issue.py - open (or update) the daily GitHub Issue for the latest run.

The issue is titled with the run date (YYYY-MM-DD) and lists every one of that
day's new and removed postings, each with a link. GitHub caps an issue body at
65,536 characters, so on a busy day the list carries on in comments on the same
issue. An issue is opened every day even if nothing changed. Older daily issues
still open are closed. Running again on the same day edits that day's issue and
replaces its continuation comments instead of opening another.

Run after build.py and status.py. Needs GITHUB_TOKEN and GITHUB_REPOSITORY
(both set automatically in GitHub Actions). Without them it just prints the
issue body (a dry run):
    python issue.py
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request

import build
import status as status_mod

API = "https://api.github.com"
LABEL = "daily-report"
BODY_LIMIT = 60000   # GitHub's hard limit is 65,536 characters (bodies and comments)
MARKER = "<!-- job-watcher continuation -->"   # marks comments this script owns


# ---------------------------------------------------------------------------
# Issue body
# ---------------------------------------------------------------------------
def _md(text):
    """Escape characters that would break a Markdown link label."""
    return (text or "(no title)").replace("[", "(").replace("]", ")").replace("|", "/")


def _line(r):
    star = "⭐ " if r["in_role"] == "true" else ""
    where = f" · {_md(r['location'])}" if r["location"] else ""
    return f"- {star}[{_md(r['title'])}]({r['url']}) · {_md(r['employer'])}{where}"


def _sorted(rows):
    # In-role first, then employer and title, so truncation drops the least useful lines.
    return sorted(rows, key=lambda r: (r["in_role"] != "true", r["employer"], r["title"], r["posting_id"]))


def make_parts(day, new, removed, status, limit=BODY_LIMIT):
    """Return [issue body, comment, comment, ...] listing every posting with a link.

    Each part stays under `limit` characters. A list that runs past the issue body
    continues in comments, with the section heading repeated as "(continued)".
    """
    head = [
        f"Job watcher report for **{day}** (UTC).",
        "",
        f"- New postings: **{len(new)}** ({sum(r['in_role'] == 'true' for r in new)} in role)",
        f"- Removed postings: **{len(removed)}** ({sum(r['in_role'] == 'true' for r in removed)} in role)",
        f"- Open postings: **{status['open']}**",
        f"- Sources OK: **{sum(s['ok'] for s in status['sources'])} of {len(status['sources'])}**",
    ]
    failed = [s["name"] for s in status["sources"] if not s["ok"]]
    if failed:
        head.append(f"- Failed sources: {', '.join(failed)}")
    head += ["", "⭐ = matches my role."]

    note = "\n\n_The list continues in the comments below._"
    parts, cur = [], "\n".join(head)
    budget = limit - len(note) - len(MARKER) - 2

    def add(line, section):
        nonlocal cur
        if len(cur) + 1 + len(line) > budget:
            parts.append(cur)
            cur = f"{MARKER}\n## {section} (continued)\n"
        cur += "\n" + line

    for title, rows in (("New postings", _sorted(new)), ("Removed postings", _sorted(removed))):
        heading = f"## {title} ({len(rows)})"
        add("", title)
        add(heading, title)
        add("", title)
        if not rows:
            add("_None today._", title)
        for r in rows:
            add(_line(r), title)
    parts.append(cur)
    if len(parts) > 1:
        parts[0] += note
    return [p + "\n" for p in parts]


def make_body(day, new, removed, status):
    """The issue body alone (the first part)."""
    return make_parts(day, new, removed, status)[0]


# ---------------------------------------------------------------------------
# GitHub API
# ---------------------------------------------------------------------------
def gh(method, path, token, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method, headers={
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "job-watcher",
        **({"Content-Type": "application/json"} if data else {}),
    })
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"GitHub {method} {path} -> HTTP {e.code}: {e.read()[:300]!r}") from None


def list_issues(repo, token, state, per_page=100):
    # The issues endpoint also returns pull requests; drop those.
    items = gh("GET", f"/repos/{repo}/issues?labels={LABEL}&state={state}"
                      f"&sort=created&direction=desc&per_page={per_page}", token)
    return [i for i in items if "pull_request" not in i]


def list_comments(repo, token, number):
    comments, page = [], 1
    while True:
        batch = gh("GET", f"/repos/{repo}/issues/{number}/comments?per_page=100&page={page}", token)
        comments += batch
        if len(batch) < 100:
            return comments
        page += 1


def publish(repo, token, day, parts):
    body, extra = parts[0], parts[1:]
    open_issues = list_issues(repo, token, "open")
    today = next((i for i in open_issues if i["title"] == day), None)
    if today is None:
        # Maybe today's issue was already made and then closed; reopen it rather than duplicate.
        today = next((i for i in list_issues(repo, token, "all") if i["title"] == day), None)

    if today:
        number = today["number"]
        gh("PATCH", f"/repos/{repo}/issues/{number}", token, {"body": body, "state": "open"})
        # A rerun replaces the continuation comments this script wrote earlier.
        for c in list_comments(repo, token, number):
            if (c.get("body") or "").startswith(MARKER):
                gh("DELETE", f"/repos/{repo}/issues/comments/{c['id']}", token)
        print(f"Updated issue #{number} ({day})")
    else:
        created = gh("POST", f"/repos/{repo}/issues", token,
                     {"title": day, "body": body, "labels": [LABEL]})
        number = created["number"]
        print(f"Opened issue #{number} ({day})")

    for text in extra:
        time.sleep(1)   # stay well under GitHub's limit on how fast content can be created
        gh("POST", f"/repos/{repo}/issues/{number}/comments", token, {"body": text})
    if extra:
        print(f"Added {len(extra)} continuation comment(s) so every posting is listed")

    for i in open_issues:
        if i["number"] != number and i["title"] < day:
            gh("PATCH", f"/repos/{repo}/issues/{i['number']}", token,
               {"state": "closed", "state_reason": "completed"})
            print(f"Closed older issue #{i['number']} ({i['title']})")


def main():
    day = build.latest_run_date()
    if not day:
        print("No raw data folders found under data/raw", file=sys.stderr)
        return 1
    with open(status_mod.STATUS_JSON, encoding="utf-8") as f:
        status = json.load(f)
    rows = build.read_history()
    new, removed = status_mod.todays_changes(rows, day)
    parts = make_parts(day, new, removed, status)

    token = os.environ.get("GITHUB_TOKEN")
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        print(f"[dry run: GITHUB_TOKEN / GITHUB_REPOSITORY not set] issue title: {day}, "
              f"body plus {len(parts) - 1} comment(s)\n")
        print("\n".join(parts))
        return 0
    publish(repo, token, day, parts)
    return 0


if __name__ == "__main__":
    sys.exit(main())
