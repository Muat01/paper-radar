"""Write the website and a CSV for Excel."""
import csv
import json
import shutil
from collections import Counter
from pathlib import Path

from .openalex import MIN_REFERENCES, STATEMENTS
from .score import CHATBOT, METHOD, RECENT, RESULT_NUMBER, TORTURED, VENUE

ROOT = Path(__file__).resolve().parent.parent
LANG = ROOT / "site" / "lang"
VALIDATION = ROOT / "results" / "validation.json"
PAGES = ("index.html", "style.css", "app.js", "charts.js", "search.js", "tools.js", "statcheck.js")
SITE_FIELDS = ("title", "date", "type", "topic", "venue", "link", "score", "level", "verdict", "keywords", "countries")
MARKS = {"ok": "+", "look": "!", "unknown": "?"}
CSV_COLUMNS = ["score", "level", "title", "topic_name", "venue", "date", "type", "language",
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


def branches():
    """The branches of the site, each with its OpenAlex topics."""
    return json.loads((ROOT / "site" / "branches.json").read_text())


def pack(report):
    """One short text per check, such as "!cites_retracted~n=2". app.js reads it back."""
    return [MARKS[status] + "~".join([code, *(f"{k}={v}" for k, v in values.items())])
            for _, status, code, values, _ in report]


def slim(paper):
    row = {"id": paper["id"].rsplit("/", 1)[-1], **{k: paper[k] for k in SITE_FIELDS},
           "authors": paper["authors"][:4], "report": pack(paper["report"])}
    if len(paper["authors"]) > 4:
        row["more_authors"] = len(paper["authors"]) - 4
    return row


def write_site(papers, reading_list, history, out, start, end):
    """index data for the first page, one file per branch, and one per language."""
    (out / "data").mkdir(parents=True, exist_ok=True)
    span, topics = history
    week = Counter(p["topic"] for p in papers)
    home = {t: i for i, b in enumerate(branches()) for t in b["topics"]}
    langs = languages()
    # A script file, not JSON, so the pages also open straight from disk.
    _script(out / "data" / "index.js", "RADAR", {
        "start": str(start), "end": str(end), "years": [span[0], span[-1]],
        "branches": [{"key": b["key"], "topics": [{"id": t, "week": week[t], **topics[t]} for t in b["topics"]]}
                     for b in branches()],
        "dots": [[p["id"].rsplit("/", 1)[-1], home[p["topic"]], p["score"], p["date"],
                  "alert" if p["verdict"] == "alert" else p["level"]] for p in papers],
        "picks": [{**slim(p), **(p.get("summary") or {})} for p in reading_list],
        "rules": rules(),
        "validation": json.loads(VALIDATION.read_text()) if VALIDATION.exists() else None,
        "languages": {c: w["name"] for c, w in langs.items()},
    })
    for i, branch in enumerate(branches()):
        _script(out / "data" / f"{branch['key']}.js", f"BRANCH_{branch['key']}",
                [slim(p) for p in papers if home[p["topic"]] == i])
    for code, words in langs.items():
        _script(out / "data" / f"lang-{code}.js", f"LANG_{code}", words)
    _script(out / "data" / "concepts.js", "CONCEPTS", json.loads((ROOT / "site" / "concepts.json").read_text(encoding="utf-8")))
    for page in PAGES:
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
