"""The in-role title rule: an include phrase and no exclude phrase, case-insensitive."""

import pytest

from build import is_in_role


@pytest.mark.parametrize("title", [
    "Financial Analyst",
    "Senior Finance Analyst - FP&A",
    "FP&A Analyst II",
    "Wealth Management Associate",
    "Private Client Advisor",
    "Investment Banking Analyst",
    "Equity Research Associate",
    "Valuation Analyst",
    "Portfolio Analyst",
    "Trust Officer",
    "WEALTH ADVISOR",                 # case does not matter
])
def test_in_role(title):
    assert is_in_role(title) is True


@pytest.mark.parametrize("title", [
    "Portfolio Manager",              # "manager" is excluded
    "Vice President, Wealth Management",
    "VP, Capital Markets",
    "Director of Financial Planning",
    "Head of Asset Management",
    "Chief Investment Officer",
    "Investment Banking Summer Intern",
    "Software Engineer, Wealth Platform",
    "Software Engineer",              # no include phrase
    "Bank Teller",
    "",
    None,
])
def test_not_in_role(title):
    assert is_in_role(title) is False
