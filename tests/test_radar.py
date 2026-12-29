import csv
import inspect
import json
import re
from datetime import date

from paper_radar import openalex, report, summaries
from paper_radar import score as score_module
from paper_radar.score import picks, score
from validate import auc, spearman

GOOD = {
    "id": "https://openalex.org/W1", "title": "A scheduling study", "publication_date": "2026-01-01",
    "publication_year": 2026, "type": "article", "language": "en", "doi": "https://doi.org/10.1/x",
    "primary_topic": {"display_name": "Scheduling and Optimization Algorithms"},
    "primary_location": {"source": {"display_name": "J", "type": "journal", "is_core": True,
                                    "is_in_doaj": True, "listed_in": ["a", "b", "c"]}},
    "authorships": [{"author": {"display_name": "A. Author"}, "institutions": [{"id": "I1"}]}],
    "referenced_works_count": 30, "referenced_works": ["https://openalex.org/W2", "https://openalex.org/W3"],
    "abstract_inverted_index": {w: [i] for i, w in enumerate(
        ["We", "simulated", "the", "line", "and", "cut", "cost", "by", "14%"] + [f"w{i}" for i in range(90)])},
}


def paper(**changes):
    p = {**openalex.to_record(GOOD), **changes}
    return {**p, **score(p)}


def test_abstract_is_put_back_in_order():
    assert openalex.rebuild_abstract({"b": [1], "a": [0, 2]}) == "a b a"
    assert openalex.rebuild_abstract(None) == ""


def test_empty_work_does_not_crash():
    p = openalex.to_record({"id": "https://openalex.org/W9"})
    assert score(p)["score"] == 0 and score(p)["level"] == "low"


def test_well_documented_paper_gets_full_marks():
    p = paper()
    assert p["score"] == 100 and p["level"] == "high"


def test_other_languages_are_not_judged_on_english_method_words():
    p = paper(language="id", abstract="kata " * 90 + "14%")
    assert p["score"] == 100


def test_alerts():
    assert paper(cites_retracted=1)["level"] == "high"      # a note only
    assert paper(cites_retracted=2)["level"] == "alert"
    assert paper(retracted=True)["level"] == "alert"
    assert paper(abstract="A random woodland and an irregular woodland model.")["alerts"][0][0] == "tortured"


def test_retracted_references_are_counted(monkeypatch):
    monkeypatch.setattr(openalex, "_get", lambda params: {"results": [{"id": "https://openalex.org/W2"}]})
    papers = [openalex.to_record(GOOD)]
    openalex.mark_retracted_references(papers)
    assert papers[0]["cites_retracted"] == 1


def test_fetch_reads_every_page_once(monkeypatch):
    pages = {1: [{"id": str(i)} for i in range(100)], 2: [{"id": str(i)} for i in range(99, 150)]}
    monkeypatch.setattr(openalex, "_get", lambda params: {"results": pages[params["page"]], "meta": {"count": 151}})
    assert len(openalex.fetch("x")) == 150


def test_picks_are_varied_and_clean():
    papers = [paper(id=str(i)) for i in range(5)] + [paper(id="x", topic="Other", cites_retracted=1)]
    chosen = picks(papers)
    assert len(chosen) == 2 and all(not p["alerts"] for p in chosen)


def test_summary_is_stored_and_not_paid_for_twice(monkeypatch, tmp_path):
    calls = []
    monkeypatch.setattr(summaries, "STORE", tmp_path / "s.json")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setattr(summaries, "ask", lambda p, codes, key: calls.append(codes) or {c: c for c in codes})
    for _ in range(2):
        p = paper()
        summaries.add_summaries([p])
        assert set(p["summary"]) == set(report.languages())
    assert len(calls) == 1


def test_site_and_csv(tmp_path):
    p = paper(title="=HYPERLINK(1) </script>")
    report.write_site([p], [p], tmp_path, date(2026, 1, 1), date(2026, 1, 7))
    text = (tmp_path / "papers.js").read_text(encoding="utf-8")
    assert json.loads(text.removeprefix("window.RADAR = ").rstrip(";\n"))["papers"][0]["id"] == p["id"]
    assert (tmp_path / "index.html").exists()
    report.write_csv([p], tmp_path / "p.csv")
    row = next(csv.DictReader((tmp_path / "p.csv").open(encoding="utf-8-sig")))
    assert row["title"].startswith("'=")


def test_every_language_has_the_same_texts():
    def shape(value):
        if isinstance(value, dict):
            return {k: shape(v) for k, v in value.items()}
        if isinstance(value, list):
            return [shape(v) for v in value]
        assert value.strip()
        return sorted(re.findall(r"{\w+}", value))

    langs = report.languages()
    for lang in langs.values():
        assert "other" in lang.pop("papers") and lang["dir"] in ("ltr", "rtl")
    for code, lang in langs.items():
        assert shape(lang) == shape(langs["en"]), code


def test_every_code_from_the_score_has_words():
    english = report.languages()["en"]
    source = inspect.getsource(score_module)
    for group in ("reasons", "alerts"):
        assert all(f'"{code}"' in source for code in english[group])
    for changes in ({}, {"venue_type": "", "abstract": "", "references": 0, "has_institution": False}):
        assert all(code in english["reasons"] for _, _, code, _ in paper(**changes)["reasons"])


def test_statistics():
    assert auc([3, 4], [1, 2]) == 1 and auc([1, 2], [1, 2]) == 0.5
    assert round(spearman([1, 2, 3], [2, 4, 9]), 6) == 1
