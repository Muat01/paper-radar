"""Download papers from OpenAlex and turn each one into a small, flat record."""
import os
import time
from concurrent.futures import ThreadPoolExecutor

import requests

API = "https://api.openalex.org/works"
SUBFIELD = "2209"  # Industrial and Manufacturing Engineering
TYPES = "article|review|preprint|conference-paper"
PAGE_LIMIT = 100  # OpenAlex stops this kind of paging at 10,000 results


def _get(params):
    key = os.environ.get("OPENALEX_API_KEY")
    if key:
        params = {**params, "api_key": key}
    for attempt in range(4):
        reply = requests.get(API, params=params, timeout=60)
        if reply.status_code == 200:
            return reply.json()
        if reply.status_code not in (429, 500, 502, 503, 504):
            break
        time.sleep(2 ** attempt)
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


def fetch_window(start, end, subfield=SUBFIELD):
    return fetch(
        f"primary_topic.subfield.id:{subfield},type:{TYPES},"
        f"from_publication_date:{start},to_publication_date:{end}",
        sort="publication_date:desc",
    )


def retracted_among(ids):
    """Which of these works have been retracted? Asks about 100 at a time."""
    short = sorted({i.rsplit("/", 1)[-1] for i in ids})
    chunks = [short[i:i + 100] for i in range(0, len(short), 100)]

    def ask(chunk):
        data = _get({"filter": f"openalex:{'|'.join(chunk)},is_retracted:true",
                     "per_page": 100, "select": "id"})
        return [w["id"] for w in data["results"]]

    with ThreadPoolExecutor(5) as pool:
        return {i for found in pool.map(ask, chunks) for i in found}


def mark_retracted_references(papers):
    bad = retracted_among(i for p in papers for i in p["reference_ids"])
    for p in papers:
        p["cites_retracted"] = sum(i in bad for i in p["reference_ids"])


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
        "topic": (work.get("primary_topic") or {}).get("display_name") or "Other",
        "venue": source.get("display_name") or "",
        "venue_type": source.get("type") or "",
        "core": bool(source.get("is_core")),
        "doaj": bool(source.get("is_in_doaj")),
        "lists": len(source.get("listed_in") or []),
        "hijacked": bool(source.get("is_suspected_hijacked")),
        "retracted": bool(work.get("is_retracted")),
        "authors": [(p.get("author") or {}).get("display_name") or "" for p in people],
        "has_institution": any(p.get("institutions") for p in people),
        "language": work.get("language") or "",
        "references": work.get("referenced_works_count") or 0,
        "reference_ids": work.get("referenced_works") or [],
        "cites_retracted": 0,
        "keywords": [k["display_name"] for k in (work.get("keywords") or [])[:4]],
        "link": work.get("doi") or location.get("landing_page_url") or work["id"],
        "abstract": rebuild_abstract(work.get("abstract_inverted_index")),
    }
