"""Download papers from OpenAlex and turn each one into a small, flat record."""
import os
import time
from concurrent.futures import ThreadPoolExecutor

import requests

API = "https://api.openalex.org/works"
SUBFIELD = "2209"  # Industrial and Manufacturing Engineering
TYPES = "article|review|preprint|conference-paper"
MIN_REFERENCES = 10  # shares of a shorter list mean little
LONGEST_WAIT = 600  # seconds
PAGE_LIMIT = 100  # OpenAlex stops this kind of paging at 10,000 results


def _get(params):
    key = os.environ.get("OPENALEX_API_KEY")
    if key:
        params = {**params, "api_key": key}
    for attempt in range(8):
        reply = requests.get(API, params=params, timeout=60)
        if reply.status_code == 200:
            return reply.json()
        if reply.status_code not in (429, 500, 502, 503, 504):
            break
        # OpenAlex spreads the free budget over time and says how long to wait.
        wait = reply.headers.get("Retry-After", "")
        wait = max(int(wait) if wait.isdigit() else 0, min(2 ** attempt, 60))
        if wait > LONGEST_WAIT:
            raise RuntimeError(f"The free OpenAlex budget for today is used up. It returns in {wait / 3600:.1f} hours.")
        time.sleep(wait)
    # The URL holds the key, so it is never printed.
    raise RuntimeError(f"OpenAlex answered {reply.status_code}: {reply.text[:300]}")


def fetch(filters, limit=None, **extra):
    """All works that match an OpenAlex filter string, at most `limit`."""
    works, page = [], 1
    while page <= PAGE_LIMIT:
        data = _get({"filter": filters, "per_page": 100, "page": page, **extra})
        works += data["results"]
        if not data["results"] or len(works) >= min(data["meta"]["count"], limit or 10**9):
            break
        page += 1
    unique = list({w["id"]: w for w in works}.values())
    return unique[:limit]


def fetch_doi(doi):
    return fetch("doi:" + doi.strip().removeprefix("https://doi.org/").removeprefix("doi:"))


def fetch_window(start, end, topics):
    return fetch(
        f"primary_topic.id:{'|'.join(topics)},type:{TYPES},"
        f"from_publication_date:{start},to_publication_date:{end}",
        sort="publication_date:desc",
    )


def topic_history(topics, last_year, years=10):
    """For each topic: papers in all years, and papers in each of the last full years."""
    base = f"primary_topic.id:{'|'.join(topics)},type:{TYPES}"

    def count(extra=""):
        groups = _get({"filter": base + extra, "group_by": "primary_topic.id"})["group_by"]
        return {g["key"].rsplit("/", 1)[-1]: g["count"] for g in groups}

    span = list(range(last_year - years + 1, last_year + 1))
    total, by_year = count(), [count(f",publication_year:{y}") for y in span]
    return span, {t: {"total": total.get(t, 0), "years": [c.get(t, 0) for c in by_year]} for t in topics}


def lookup(ids, fields):
    """Selected fields of many works, asked for 100 at a time."""
    short = sorted({i.rsplit("/", 1)[-1] for i in ids})
    chunks = [short[i:i + 100] for i in range(0, len(short), 100)]

    def ask(chunk):
        return _get({"filter": f"openalex:{'|'.join(chunk)}", "per_page": 100, "select": fields})["results"]

    with ThreadPoolExecutor(5) as pool:
        return {w["id"]: w for found in pool.map(ask, chunks) for w in found}


def profile_references(papers):
    """Look at what each paper cites: retracted work, and how old the references are."""
    known = lookup((i for p in papers for i in p["reference_ids"]), "id,is_retracted,publication_year")
    for p in papers:
        refs = [known[i] for i in p["reference_ids"] if i in known]
        p["cites_retracted"] = sum(bool(r["is_retracted"]) for r in refs)
        if len(refs) >= MIN_REFERENCES and p["year"]:
            p["recent_share"] = sum((r["publication_year"] or 0) >= p["year"] - 3 for r in refs) / len(refs)


# Statements that journals ask for, as exact phrases in the full text.
STATEMENTS = {
    "interests": ["conflict of interest", "conflicts of interest", "competing interest",
                  "competing interests", "declaration of interest"],
    "data": ["data availability", "availability of data", "data are available", "data is available"],
    "contributions": ["author contributions", "authors contributions", "credit authorship", "authorship contribution"],
    "limits": ["limitations", "limitation of this study"],
    "funding": ["funding", "financial support", "funded by"],
    "ethics": ["informed consent", "ethics committee", "institutional review board", "ethical approval"],
    "people": ["respondents", "interviewees", "questionnaire"],
}


def find_statements(papers):
    """Ask OpenAlex which full texts contain each statement. No text is downloaded."""
    ids = [p["id"].rsplit("/", 1)[-1] for p in papers if p["has_fulltext"]]
    chunks = [ids[i:i + 100] for i in range(0, len(ids), 100)]

    def having(condition):
        return {w["id"] for c in chunks for w in _get({
            "filter": f"openalex:{'|'.join(c)},{condition}", "per_page": 100, "select": "id"})["results"]}

    found = {name: having("fulltext.search.exact:" + " OR ".join(f'"{t}"' for t in phrases))
             for name, phrases in STATEMENTS.items()}
    for p in papers:
        p["statements"] = {n: p["id"] in ids for n, ids in found.items()} if p["has_fulltext"] else None


def rebuild_abstract(index):
    """OpenAlex stores an abstract as words with positions; put them back in order."""
    words = sorted((pos, word) for word, places in (index or {}).items() for pos in places)
    return " ".join(" ".join(word for _, word in words).split())


def to_record(work):
    location = work.get("primary_location") or {}
    source = location.get("source") or {}
    people = work.get("authorships") or []
    return {
        "id": work["id"],
        "title": " ".join((work.get("title") or "").split()),
        "date": work.get("publication_date") or "",
        "year": work.get("publication_year"),
        "type": work.get("type") or "",
        "topic": ((work.get("primary_topic") or {}).get("id") or "").rsplit("/", 1)[-1],
        "topic_name": (work.get("primary_topic") or {}).get("display_name") or "",
        "venue": source.get("display_name") or "",
        "venue_type": source.get("type") or "",
        "core": bool(source.get("is_core")),
        "doaj": bool(source.get("is_in_doaj")),
        "lists": len(source.get("listed_in") or []),
        "hijacked": bool(source.get("is_suspected_hijacked")),
        "retracted": bool(work.get("is_retracted")),
        "authors": [(p.get("author") or {}).get("display_name") or "" for p in people],
        "countries": sorted({c for p in people for c in p.get("countries") or []}),
        "has_institution": any(p.get("institutions") for p in people),
        "language": work.get("language") or "",
        "references": work.get("referenced_works_count") or 0,
        "reference_ids": work.get("referenced_works") or [],
        "has_fulltext": bool(work.get("has_fulltext")),
        "cites_retracted": 0,
        "recent_share": None,
        "statements": None,  # stays None when OpenAlex has no full text
        "funders": bool(work.get("funders")),
        "ai_disclosure": bool(work.get("has_ai_disclosure")),
        "keywords": [k["display_name"] for k in (work.get("keywords") or [])[:8]],
        "link": work.get("doi") or location.get("landing_page_url") or work["id"],
        "abstract": rebuild_abstract(work.get("abstract_inverted_index")),
    }
