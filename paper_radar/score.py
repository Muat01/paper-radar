"""Three answers for each paper, because one number cannot give them all.

score    how well documented and indexed the paper is on its first day, 0 to 100.
         It says nothing about whether the data are true: in validate.py it cannot
         tell retracted papers from ordinary ones of the same journals.
alerts   concrete warnings a reader can check, such as citing retracted work.
report   every check with its result: ok, look (read this part yourself) or unknown.

The checks follow what journals and integrity groups look at: INSPECT-SR, COPE,
the Problematic Paper Screener and the statements that journals require.
"""
import re

# "Tortured phrases": odd synonyms left by paraphrasing software, after
# Cabanac, Labbe and Magazinov (2021), arXiv:2107.06751.
TORTURED = {
    "counterfeit consciousness": "artificial intelligence",
    "profound neural organization": "deep neural network",
    "fake neural organization": "artificial neural network",
    "counterfeit neural organization": "artificial neural network",
    "irregular woodland": "random forest",
    "arbitrary timberland": "random forest",
    "colossal information": "big data",
    "flag to commotion": "signal to noise",
    "mean square blunder": "mean square error",
    "haze figuring": "cloud computing",
    "information stockroom": "data warehouse",
    "focal preparing unit": "central processing unit",
}
CHATBOT = [
    "as an ai language model",
    "as a large language model, i",
    "regenerate response",
    "as of my last knowledge update",
    "certainly, here is",
    "certainly! here is",
]
METHOD = re.compile(
    r"\b(experiment\w*|simulat\w+|survey\w*|dataset|data set|case stud\w+|regression|"
    r"interview\w*|questionnaire|optimi[sz]ation model|algorithm|finite element|"
    r"systematic review|respondents|measured|trial|benchmark\w*|mixed-integer|anova)\b", re.I)
RESULT_NUMBER = re.compile(r"\d+(?:[.,]\d+)?\s*(?:%|percent|times|fold|mpa|°c|kwh|mm|µm|μm)|[=<>≤≥±]\s*\d", re.I)


def alerts(paper):
    """Warnings as (code, values). The words are in site/lang."""
    text = f"{paper['title']} {paper['abstract']}".lower()
    found = []
    if paper["retracted"]:
        found.append(("retracted", {}))
    if paper["hijacked"]:
        found.append(("hijacked", {}))
    for phrase, normal in TORTURED.items():
        if phrase in text:
            found.append(("tortured", {"phrase": phrase, "normal": normal}))
    for phrase in CHATBOT:
        if phrase in text:
            found.append(("chatbot", {"phrase": phrase}))
    # One retracted reference is common, so it needs company to become a warning.
    n, recent = paper["cites_retracted"], (paper["recent_share"] or 0) >= RECENT
    if n >= 2 or (n and recent):
        found.append(("references", {}))
    return found


RECENT = 0.9  # chosen on Industrial Engineering; validate.py tests it on other fields


def inspect(paper, reasons, warnings):
    """Rows of the report: (group, status, code, values, points or None)."""
    rows = []

    def add(group, status, code, points=None, **values):
        rows.append((group, status, code, values, points))

    codes = {code for code, _ in warnings}
    for code in ("retracted", "hijacked"):
        if code in codes:
            add("notices", "look", code)
    if not codes & {"retracted", "hijacked"}:
        add("notices", "ok", "no_notice")
    for code, values in warnings:
        if code in ("tortured", "chatbot"):
            add("notices", "look", code, **values)

    if not paper["references"]:
        add("references", "unknown", "references_unknown")
    else:
        n = paper["cites_retracted"]
        add("references", "look" if n else "ok", "cites_retracted" if n else "none_retracted", **({"n": n} if n else {}))
        share = paper["recent_share"]
        if share is None:
            add("references", "unknown", "few_references")
        elif share >= RECENT:
            add("references", "look", "recent", n=round(100 * share), year=paper["year"] - 3)
        else:
            add("references", "ok", "mixed_ages")

    said = paper["statements"]
    if paper["funders"] or (said and said["funding"]):
        add("openness", "ok", "funding")
    elif said:
        add("openness", "look", "no_funding")
    if said:
        for name in ("interests", "data", "contributions", "limits"):
            add("openness", "ok" if said[name] else "look", name if said[name] else f"no_{name}")
        if said["people"]:
            add("openness", "ok" if said["ethics"] else "look", "ethics" if said["ethics"] else "no_ethics")
    else:
        add("openness", "unknown", "no_fulltext")
    if paper["ai_disclosure"]:
        add("openness", "ok", "ai_use")

    unknown = {"venue_unknown", "abstract_none", "no_references", "no_institution"}
    for earned, possible, code, values in reasons:
        group = "venue" if code in VENUE else "content"
        status = "ok" if earned == possible else "unknown" if code in unknown else "look"
        add(group, status, code, [earned, possible], **values)
    return rows


VENUE = {"published", "repository", "venue_unknown", "indexed", "few_indexes", "no_index",
         "institution", "no_institution"}


def verdict(paper, rows, warnings):
    if warnings:
        return "alert"
    if any(status == "look" and group in ("notices", "references") for group, status, *_ in rows):
        return "note"
    return "clean" if paper["statements"] else "limited"


def score(paper):
    """The score, the warnings, the report and a one-word verdict."""
    reasons = []

    def add(earned, possible, code, **values):
        reasons.append((earned, possible, code, values))

    # Where it appeared: 50 points
    if paper["venue_type"] in ("journal", "conference"):
        add(20, 20, "published")
    elif paper["venue_type"] == "repository":
        add(0, 20, "repository")
    else:
        add(0, 20, "venue_unknown")
    recognised = min(30, 20 * paper["core"] + 10 * paper["doaj"] + 10 * (paper["lists"] >= 3))
    add(recognised, 30, "indexed" if recognised >= 20
        else "few_indexes" if recognised else "no_index")

    # What it shows: 50 points
    words = len(paper["abstract"].split())
    add(10 if words >= 80 else 5 if words >= 30 else 0, 10,
        "abstract_full" if words >= 80 else "abstract_short" if words >= 30 else "abstract_none")
    has_numbers = bool(RESULT_NUMBER.search(paper["abstract"]))
    add(10 * has_numbers, 10, "numbers" if has_numbers else "no_numbers")
    if paper["language"] == "en":  # the method words are English, so others are not judged on them
        has_method = bool(METHOD.search(paper["abstract"]))
        add(10 * has_method, 10, "method" if has_method else "no_method")
    refs = paper["references"]
    if refs:
        add(10 if refs >= 15 else 5, 10, "references", n=refs)
    else:
        add(0, 10, "no_references")
    add(10 * paper["has_institution"], 10,
        "institution" if paper["has_institution"] else "no_institution")

    total = round(100 * sum(r[0] for r in reasons) / sum(r[1] for r in reasons))
    warnings = alerts(paper)
    level = "alert" if warnings else "high" if total >= 75 else "medium" if total >= 50 else "low"
    rows = inspect(paper, reasons, warnings)
    return {"score": total, "level": level, "alerts": warnings, "report": rows,
            "verdict": verdict(paper, rows, warnings)}


def picks(papers, home, n=12, per_branch=2, explained=()):
    """The reading list: well documented papers without any warning, from every branch.

    `home` gives the branch of each topic. Papers that already have a diagram (`explained`)
    come first while they are in the window. Each branch gets one paper, and a second one only if it is explained."""
    good = [p for p in papers if p["level"] == "high" and p["verdict"] in ("clean", "limited")
            and len(p["abstract"].split()) >= 80]
    good.sort(key=lambda p: (p["id"] not in explained, -p["score"], -p["references"], p["id"]))
    chosen, used = [], {}
    for limit in (1, per_branch):
        for p in good:
            branch = home[p["topic"]]
            second = limit > 1 and p["id"] not in explained
            if len(chosen) < n and used.get(branch, 0) < limit and p not in chosen and not second:
                chosen.append(p)
                used[branch] = used.get(branch, 0) + 1
    return chosen
