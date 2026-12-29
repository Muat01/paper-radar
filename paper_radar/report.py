"""Write the website (index.html + papers.js) and a CSV for Excel."""
import csv
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "site" / "index.html"
LANG = ROOT / "site" / "lang"
VALIDATION = ROOT / "results" / "validation.json"
SITE_FIELDS = ("id", "title", "date", "type", "topic", "venue", "authors", "link", "language",
               "score", "level", "reasons", "alerts", "keywords")
CSV_COLUMNS = ["score", "level", "title", "topic", "venue", "date", "type", "language",
               "link", "summary", "reasons", "alerts"]


def languages():
    """Every site/lang/CODE.json. Adding a language means adding one file."""
    return {f.stem: json.loads(f.read_text(encoding="utf-8")) for f in sorted(LANG.glob("*.json"))}


def _script(path, name, data):
    # A script file, not JSON, so the page also opens straight from disk.
    path.write_text(f"window.{name} = {json.dumps(data, ensure_ascii=False, separators=(',', ':'))};\n",
                    encoding="utf-8")


def write_site(papers, reading_list, out, start, end):
    data = {
        "start": str(start), "end": str(end),
        "picks": [{"id": p["id"], "summary": p.get("summary", {})} for p in reading_list],
        "validation": json.loads(VALIDATION.read_text()) if VALIDATION.exists() else None,
        "papers": [{**{k: p[k] for k in SITE_FIELDS}, "authors": p["authors"][:4],
                    "more_authors": max(0, len(p["authors"]) - 4)} for p in papers],
    }
    _script(out / "papers.js", "RADAR", data)
    _script(out / "lang.js", "LANGS", languages())
    shutil.copy(PAGE, out / "index.html")


def _cell(value):
    """Stop a spreadsheet from running a title that starts like a formula."""
    text = str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@") else text


def write_csv(papers, path):
    words = languages()["en"]
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(CSV_COLUMNS)
        for p in papers:
            row = {**p, "summary": p.get("summary", {}).get("en", ""),
                   "reasons": " | ".join(f"{words['reasons'][c].format(**v)} ({e}/{m})" for e, m, c, v in p["reasons"]),
                   "alerts": " | ".join(words["alerts"][c].format(**v) for c, v in p["alerts"])}
            writer.writerow([_cell(row[c]) for c in CSV_COLUMNS])
