# Job Watcher

[![Tests](https://github.com/pennybagsruns/job-watcher/actions/workflows/tests.yml/badge.svg)](https://github.com/pennybagsruns/job-watcher/actions/workflows/tests.yml)
[![Daily fetch](https://github.com/pennybagsruns/job-watcher/actions/workflows/daily.yml/badge.svg)](https://github.com/pennybagsruns/job-watcher/actions/workflows/daily.yml)

A tool that watches the finance job market for me. Every day GitHub Actions pulls
every open posting from 19 employer job boards, compares them with what it saw
before, records what is new and what is gone, opens a GitHub Issue with the
changes, and publishes the result to a website.

**Live site:** https://pennybagsruns.github.io/job-watcher/

- **Today**: the last run, the status of every board, the day's counts, my shortlist (with a status for each starred job, such as Applied or Interviewing, and a warning when one is taken down), and every new and removed posting in the latest run, with an optional area filter.
- **Browse**: every open posting, filtered by role, area (anywhere, United States, Dallas–Fort Worth or Northwest Arkansas), employer, location and days open, with title search, a sort by first-seen date, apply links and a starred shortlist. Filters, the shortlist and statuses are saved in the browser.
- **Market**: six findings computed in the browser from the history file.

The site installs as an app (look for **Install app** in the top bar, or the install icon in the address bar) and still opens offline with the last data it loaded.

## Role

Finance analyst roles: wealth management, private banking, FP&A, investment and
financial analysis, investment banking, equity research and valuation.

### Title rule

A posting is **in my role** when its title (lower-cased) contains at least one
include phrase and none of the exclude phrases. Matching is by substring.

- **Include:** `wealth`, `private bank`, `private client`, `portfolio`, `investment analyst`,
  `investment associate`, `financial analyst`, `finance analyst`, `fp&a`,
  `financial planning`, `financial advisor`, `wealth advisor`, `equity research`,
  `investment banking`, `valuation`, `capital markets`, `asset management`, `trust officer`
- **Exclude:** `director`, `vice president`, `vp`, `head of`, `chief`, `manager`, `intern`, `engineer`

The rule lives in one place, `is_in_role()` in `build.py`. Changing it and running
the build applies the new rule to every day of the history.

## Sources

19 job boards at 18 employers (Houlihan Lokey has separate campus and lateral
boards). Every board returns JSON to a request made with no login.

| Source | Employer | Applicant tracking system | Search term |
|---|---|---|---|
| Morgan Stanley | Morgan Stanley | Workday | |
| JPMorganChase | JPMorganChase | Oracle Recruiting Cloud | `analyst` |
| Houlihan Lokey (Campus) | Houlihan Lokey | Workday | |
| Houlihan Lokey (Lateral) | Houlihan Lokey | Workday | |
| Fidelity Investments | Fidelity Investments | Workday | |
| Northern Trust | Northern Trust | Workday | |
| Raymond James | Raymond James | Workday | |
| Wells Fargo | Wells Fargo | Workday | |
| Texas Capital | Texas Capital | Workday | |
| Mercer Advisors | Mercer Advisors | Greenhouse | |
| Brighton Jones | Brighton Jones | Lever | |
| Capital One | Capital One | Workday | |
| Walmart | Walmart | Workday | `finance` |
| Tyson Foods | Tyson Foods | Workday | |
| J.B. Hunt | J.B. Hunt | Workday | |
| Ameriprise Financial | Ameriprise Financial | Workday | |
| Allworth Financial | Allworth Financial | Greenhouse | |
| Farther | Farther | Greenhouse | |
| Bellwether | Bellwether | Lever | |

**Search terms.** Two boards return more than 5,000 postings, so they are requested
with a search term: JPMorganChase with the keyword **`analyst`** (about 6,900
postings without it, about 1,000 with it) and Walmart with **`finance`**. Workday
returns at most 2,000 results for one search, so the Walmart board is capped at
its first 2,000 `finance` results.

The exact endpoints (tenant, host and site for Workday; host and site number for
Oracle; board token for Greenhouse; company for Lever) are in `check_sources.py`.

## How it runs

`.github/workflows/daily.yml` runs once a day at 06:17 UTC (and from the
**Run workflow** button). Each run:

1. `fetch.py` calls every source and saves what it returns, gzipped, to
   `data/raw/<date>/<source>.json.gz`. A source that fails writes no raw file;
   the result of every source (ok, count, error) goes to `data/raw/<date>/_results.json`.
   One failed source never stops the run.
2. `build.py` rebuilds `data/history.csv` from the raw files alone.
3. `status.py` writes `data/status.json`.
4. `issue.py` opens an Issue titled with the date listing every new and removed
   posting with a link (every day, even with no changes) and closes the previous
   day's issue. GitHub limits an issue to 65,536 characters, so on a busy day the
   list continues in comments on the same issue.
5. The workflow commits the raw files, the history file and the status file.

Dates are UTC (`YYYY-MM-DD`); each run uses the UTC date of the moment it runs. A
second run on the same day replaces that day's raw files, rebuilds the history and
updates that day's issue, so each day counts once.

### Rebuilding the history

```
python build.py
```

This reads every `data/raw/<date>/*.json.gz` in date order and writes
`data/history.csv`. It reads nothing else, so running it again on the same raw
files produces a byte-identical file. Per day and per source:

- every posting is converted to the common columns (all postings are kept, not only the ones in my role) and marked in role or not;
- a posting seen for the first time gets that day as `first_seen`; `first_run` is true when that day is the source's first raw file;
- every posting the source lists that day gets that day as `last_seen`;
- an open posting is marked `removed` with that day's `removed_date` when its source has a raw file that day and no longer lists it;
- a removed posting that is listed again becomes `open`, its `removed_date` is cleared and its `first_seen` is unchanged.

Rows are sorted by `posting_id` (`<source>:<source's own id>`).

## Data files

**`data/history.csv`**: one row per posting with the columns `posting_id`, `source`,
`source_id`, `employer`, `title`, `location`, `department`, `posted_date`, `url`,
`in_role`, `first_run`, `first_seen`, `last_seen`, `status` (`open` or `removed`)
and `removed_date`. A column a source does not provide is left empty (Workday
gives no department or real posted date, only "Posted 3 days ago").

**`data/status.json`**: the latest run: `run_time` (UTC), `first_run_date`,
`days_with_success`, `open`, `new_today`, `removed_today`, and `sources` (one
entry per source with `name`, `ok` and `count`).

## Tests

```
python -m pip install pytest
python -m pytest
```

The tests cover the conversion of every one of the 19 sources to the common
columns (using real sample postings saved in `tests/fixtures/`), each applicant
tracking system's parser, the title rule, the first-seen, last-seen, removed and
reopened logic, and the daily issue listing every posting.
`.github/workflows/tests.yml` runs them on every push.

## Running the site locally

```
python -m http.server 8000
```

Then open http://localhost:8000. The pages read `data/history.csv` and
`data/status.json` and do every calculation in the browser.

## Files

| File | What it does |
|---|---|
| `check_sources.py` | The watch list (`SOURCES`) and a script that checks every board answers with JSON and no login. |
| `fetch.py` | Downloads every posting from every source and saves the raw responses to `data/raw/<date>/`. |
| `build.py` | Rebuilds `data/history.csv` from the raw files; holds the parsers for each ATS and the title rule. |
| `status.py` | Writes `data/status.json` for the latest run. |
| `issue.py` | Opens or updates the daily GitHub Issue (continuing long lists in comments) and closes the previous one. |
| `tests/conftest.py` | Test setup: a scratch data folder and helpers that write raw files. |
| `tests/test_convert.py` | Tests converting Workday, Oracle, Greenhouse and Lever postings to the common columns. |
| `tests/test_sources.py` | Tests that every source on the watch list converts to the common columns and builds history rows. |
| `tests/fixtures/<source>.json` | A few real postings from each source's raw file, used by `test_sources.py`. |
| `tests/test_issue.py` | Tests that the daily issue lists every posting with a link, continuing in comments on big days. |
| `tests/test_title_rule.py` | Tests the in-role title rule. |
| `tests/test_history.py` | Tests first-seen, last-seen, removed, reopened, first-run and reproducibility. |
| `.github/workflows/daily.yml` | Daily run: fetch, build, status, issue, commit. |
| `.github/workflows/tests.yml` | Runs the tests on every push. |
| `.github/workflows/pages.yml` | Publishes the site to GitHub Pages after every push and every daily run. |
| `index.html` | Today page. |
| `browse.html` | Browse page. |
| `market.html` | Market page. |
| `assets/style.css` | Shared fonts, colors and layout for all three pages. |
| `assets/common.js` | Shared code: loads and parses the data files, dates, shortlist, install button. |
| `assets/today.js` | Today page logic. |
| `assets/browse.js` | Browse page filters, search, sort and shortlist. |
| `assets/charts.js` | Small SVG and HTML chart helpers for the Market page. |
| `assets/market.js` | Market page: computes the six findings from `history.csv`. |
| `assets/icon.svg`, `assets/icon-*.png` | App icons. |
| `manifest.webmanifest` | Web app manifest (name, colors, icons) so the site installs as an app. |
| `sw.js` | Service worker: network first when online, saved copy when offline. |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are. |
| `data/raw/<date>/<source>.json.gz` | Raw responses from each source, one file per source per day. |
| `data/raw/<date>/_results.json` | Result of every source that day (ok, count, error, seconds). |
| `data/history.csv` | Posting history built from the raw files. |
| `data/status.json` | Summary of the latest run. |
| `.gitignore`, `.gitattributes` | Git settings. |
