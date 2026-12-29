"""Write the website (index.html + papers.js) and a CSV for Excel."""
import csv
import json
import shutil
from pathlib import Path

from .openalex import MIN_REFERENCES, STATEMENTS
from .score import CHATBOT, METHOD, RECENT, RESULT_NUMBER, TORTURED, VENUE

ROOT = Path(__file__).resolve().parent.parent
LANG = ROOT / "site" / "lang"
VALIDATION = ROOT / "results" / "validation.json"
SITE_FIELDS = ("id", "title", "date", "type", "topic", "venue", "authors", "link", "language",
               "score", "level", "verdict", "report", "keywords", "countries")
CSV_COLUMNS = ["score", "level", "title", "topic", "venue", "date", "type", "language",
               "link", "summary", "verdict", "to_check", "unknown"]


def languages():
    """Every site/lang/CODE.json. Adding a language means adding one file."""
    return {f.stem: json.loads(f.read_text(encoding="utf-8")) for f in sorted(LANG.glob("*.json"))}


def _script(path, name, data):
    # A script file, not JSON, so the page also opens straight from disk.
    path.write_text(f"window.{name} = {json.dumps(data, ensure_ascii=False, separators=(',', ':'))};\n",
                    encoding="utf-8")


def rules():
    """What the browser needs to inspect a paper in the same way."""
    return {"tortured": TORTURED, "chatbot": CHATBOT, "method": METHOD.pattern, "number": RESULT_NUMBER.pattern,
            "recent": RECENT, "min_references": MIN_REFERENCES, "statements": STATEMENTS, "venue": sorted(VENUE)}


def write_site(papers, reading_list, out, start, end):
    data = {
        "start": str(start), "end": str(end),
        "picks": [{"id": p["id"], **(p.get("summary") or {})} for p in reading_list],
        "rules": rules(),
        "validation": json.loads(VALIDATION.read_text()) if VALIDATION.exists() else None,
        "papers": [{**{k: p[k] for k in SITE_FIELDS}, "authors": p["authors"][:4],
                    "more_authors": max(0, len(p["authors"]) - 4)} for p in papers],
    }
    _script(out / "papers.js", "RADAR", data)
    _script(out / "lang.js", "LANGS", languages())
    for page in ("index.html", "statcheck.js", "tools.js", "charts.js"):
        shutil.copy(ROOT / "site" / page, out / page)


def describe(paper, wanted, words):
    return " | ".join(words["checks"][code].format(**values)
                      for _, status, code, values, _ in paper["report"] if status == wanted)


def as_text(paper, words):
    lines = [paper["title"], paper["link"], "",
             words["checks"]["retracted"] if paper["retracted"] else words["verdict"][paper["verdict"]], words["score_line"].format(score=paper["score"]), ""]
    for group, title in words["groups"].items():
        lines.append(title)
        lines += [f"  [{words['status'][status]}] {words['checks'][code].format(**values)}"
                  for g, status, code, values, _ in paper["report"] if g == group]
    return "\n".join(lines + ["", words["cannot_p"]])


def summary_text(paper):
    """Problem, method, result and caution on one line, in English."""
    s = paper.get("summary") or {}
    problem, method, result, note = s.get("flow", {}).get("en") or [""] * 4
    return " | ".join(x for x in (problem, method, f"{s.get('figure', '')} {result}".strip(), note) if x)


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
            row = {**p, "summary": summary_text(p),
                   "verdict": words["verdict"][p["verdict"]],
                   "to_check": describe(p, "look", words), "unknown": describe(p, "unknown", words)}
            writer.writerow([_cell(row[c]) for c in CSV_COLUMNS])
