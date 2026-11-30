"""Each applicant tracking system's raw response converts to the common history columns."""

import build
from conftest import write_raw

# Sample records copied from real raw files (trimmed to the fields the parsers use).
MS = {"name": "Morgan Stanley", "ats": "workday", "tenant": "ms",
      "hosts": ["ms.wd5.myworkdayjobs.com"], "site": "External"}
RJ = {"name": "Raymond James", "ats": "workday", "tenant": "raymondjames",
      "hosts": ["raymondjames.wd1.myworkdayjobs.com"], "site": "RaymondJamesCareers"}
JPM = {"name": "JPMorganChase", "ats": "oracle", "host": "jpmc.fa.oraclecloud.com",
       "site": "CX_1001", "keyword": "analyst"}
MERCER = {"name": "Mercer Advisors", "ats": "greenhouse", "token": "merceradvisors"}
BJ = {"name": "Brighton Jones", "ats": "lever", "company": "brightonjones"}


def test_workday_posting():
    page = {"jobPostings": [{
        "title": "Wealth Management Associate",
        "externalPath": "/job/Dallas-TX-5960/Wealth-Management-Associate_PT-JR044468-1",
        "locationsText": "Dallas TX 5960", "postedOn": "Posted 6 Days Ago",
        "bulletFields": ["PT-JR044468"]}]}
    [p] = build.parse_workday(MS, [page])
    assert p == {
        "source_id": "PT-JR044468-1",
        "title": "Wealth Management Associate",
        "location": "Dallas TX 5960",
        "department": "",
        "posted_date": "",   # Workday only says "Posted 6 Days Ago", which is not a date
        "url": "https://ms.wd5.myworkdayjobs.com/en-US/External"
               "/job/Dallas-TX-5960/Wealth-Management-Associate_PT-JR044468-1",
    }


def test_workday_location_from_bullet_field():
    page = {"jobPostings": [{
        "title": "Branch Operations Specialist-Montgomery, AL",
        "externalPath": "/job/Montgomery-Alabama---United-States/"
                        "Branch-Operations-Specialist-Montgomery--AL_R-0014011",
        "postedOn": "Posted 2 Days Ago",
        "bulletFields": ["Montgomery, Alabama - United States", "R-0014011"]}]}
    [p] = build.parse_workday(RJ, [page])
    assert p["source_id"] == "R-0014011"
    assert p["location"] == "Montgomery, Alabama - United States"


def test_workday_stub_without_path_links_to_search():
    [p] = build.parse_workday(MS, [{"jobPostings": [{"bulletFields": ["JR1"]}]}])
    assert p["source_id"] == "JR1"
    assert p["url"] == "https://ms.wd5.myworkdayjobs.com/en-US/External?q=JR1"


def test_workday_skips_empty_entries():
    assert build.parse_workday(MS, [{"jobPostings": [{}]}, {}]) == []


def test_oracle_posting():
    page = {"items": [{"requisitionList": [{
        "Id": "210796216", "Title": "Business Analyst – Real-Time Payments",
        "PostedDate": "2026-11-27", "Department": None, "Organization": None,
        "PrimaryLocation": "Tampa, FL, United States"}]}]}
    [p] = build.parse_oracle(JPM, [page])
    assert p == {
        "source_id": "210796216",
        "title": "Business Analyst – Real-Time Payments",
        "location": "Tampa, FL, United States",
        "department": "",
        "posted_date": "2026-11-27",
        "url": "https://jpmc.fa.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1001/job/210796216",
    }


def test_greenhouse_posting():
    page = {"jobs": [{
        "id": 5468077008, "title": "Assistant Account Manager (Encino, CA)",
        "location": {"name": "Encino"}, "departments": [{"name": "Client Service"}],
        "first_published": "2026-11-03T11:19:04-05:00",
        "absolute_url": "https://job-boards.greenhouse.io/merceradvisors/jobs/5468077008"}]}
    [p] = build.parse_greenhouse(MERCER, [page])
    assert p == {
        "source_id": "5468077008",
        "title": "Assistant Account Manager (Encino, CA)",
        "location": "Encino",
        "department": "Client Service",
        "posted_date": "2026-11-03",
        "url": "https://job-boards.greenhouse.io/merceradvisors/jobs/5468077008",
    }


def test_greenhouse_date_is_converted_to_utc():
    # 9 PM Central on Nov 3 is already Nov 4 in UTC.
    page = {"jobs": [{"id": 1, "title": "x", "first_published": "2026-11-03T21:00:00-06:00"}]}
    [p] = build.parse_greenhouse(MERCER, [page])
    assert p["posted_date"] == "2026-11-04"
    assert p["location"] == "" and p["department"] == ""


def test_lever_posting():
    page = [{"id": "4fd088e5-06a0-4368-819a-632fd9be56ea",
             "text": "Administrative Operations Specialist",
             "categories": {"location": "Scottsdale, AZ", "team": "Client Experience"},
             "createdAt": 1782145665678,
             "hostedUrl": "https://jobs.lever.co/brightonjones/4fd088e5-06a0-4368-819a-632fd9be56ea"}]
    [p] = build.parse_lever(BJ, [page])
    assert p == {
        "source_id": "4fd088e5-06a0-4368-819a-632fd9be56ea",
        "title": "Administrative Operations Specialist",
        "location": "Scottsdale, AZ",
        "department": "Client Experience",
        "posted_date": "2026-06-22",
        "url": "https://jobs.lever.co/brightonjones/4fd088e5-06a0-4368-819a-632fd9be56ea",
    }


def test_every_ats_has_a_parser():
    from check_sources import SOURCES
    assert {s["ats"] for s in SOURCES} <= set(build.PARSERS)


def test_read_raw_file_adds_common_columns(data_dir):
    source = {"name": "Houlihan Lokey (Campus)", "ats": "greenhouse", "token": "hl"}
    pages = [{"jobs": [
        {"id": 7, "title": "Investment Banking Analyst", "absolute_url": "u7"},
        {"id": 8, "title": "Receptionist", "absolute_url": "u8"},
        {"id": 7, "title": "Duplicate listing of 7", "absolute_url": "u7b"},
    ]}]
    write_raw(data_dir, "2026-11-16", "houlihan_lokey_campus", source, pages)
    path = data_dir / "raw" / "2026-11-16" / "houlihan_lokey_campus.json.gz"
    got = build.read_raw_file("houlihan_lokey_campus", str(path))

    assert list(got) == ["houlihan_lokey_campus:7", "houlihan_lokey_campus:8"]
    p7 = got["houlihan_lokey_campus:7"]
    assert p7["source"] == "houlihan_lokey_campus"
    assert p7["source_id"] == "7"
    assert p7["employer"] == "Houlihan Lokey"           # "(Campus)" is dropped
    assert p7["title"] == "Investment Banking Analyst"  # first listing wins on duplicates
    assert p7["in_role"] == "true"
    assert got["houlihan_lokey_campus:8"]["in_role"] == "false"


def test_history_rows_have_exactly_the_required_columns(data_dir):
    write_raw(data_dir, "2026-11-16", "mercer_advisors", MERCER,
              [{"jobs": [{"id": 1, "title": "Wealth Advisor", "absolute_url": "u"}]}])
    rows = build.build_history()
    build.write_history(rows)
    header = (data_dir / "history.csv").read_text(encoding="utf-8").splitlines()[0]
    assert header.split(",") == [
        "posting_id", "source", "source_id", "employer", "title", "location", "department",
        "posted_date", "url", "in_role", "first_run", "first_seen", "last_seen", "status",
        "removed_date"]
