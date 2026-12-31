import csv
import inspect
import json
import re
from datetime import date

import pytest

from paper_radar import openalex, report, summaries
from paper_radar import score as score_module
from paper_radar.score import picks, score
from validate import auc, spearman

GOOD = {
    "id": "https://openalex.org/W1", "title": "A scheduling study", "publication_date": "2026-01-01",
    "publication_year": 2026, "type": "article", "language": "en", "doi": "https://doi.org/10.1/x",
    "primary_topic": {"id": "https://openalex.org/T10551", "display_name": "Scheduling and Optimization Algorithms"},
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
    assert paper(cites_retracted=1)["verdict"] == "note" and paper(cites_retracted=1)["level"] == "high"
    assert paper(recent_share=1.0)["verdict"] == "note"
    assert paper(cites_retracted=2)["level"] == "alert"
    assert paper(cites_retracted=1, recent_share=0.95)["level"] == "alert"
    assert paper(retracted=True)["verdict"] == "alert"
    assert paper(abstract="A random woodland and an irregular woodland model.")["alerts"][0][0] == "tortured"


def test_missing_full_text_is_unknown_and_never_a_fault():
    p = paper()
    assert p["verdict"] == "limited"
    assert ("openness", "unknown", "no_fulltext", {}, None) in p["report"]
    said = dict.fromkeys(openalex.STATEMENTS, True)
    assert paper(statements=said)["verdict"] == "clean"
    codes = [row[2] for row in paper(statements={**said, "ethics": False})["report"]]
    assert "no_ethics" in codes
    assert "no_ethics" not in [row[2] for row in paper(statements={**said, "ethics": False, "people": False})["report"]]


def test_reference_profile(monkeypatch):
    answers = [{"id": f"https://openalex.org/W{i}", "is_retracted": i == 2, "publication_year": 2025} for i in range(2, 14)]
    monkeypatch.setattr(openalex, "_get", lambda params: {"results": answers})
    p = openalex.to_record({**GOOD, "referenced_works": [w["id"] for w in answers]})
    openalex.profile_references([p])
    assert p["cites_retracted"] == 1 and p["recent_share"] == 1
    short = openalex.to_record(GOOD)
    openalex.profile_references([short])
    assert short["recent_share"] is None


def test_fetch_reads_every_page_once(monkeypatch):
    pages = {1: [{"id": str(i)} for i in range(100)], 2: [{"id": str(i)} for i in range(99, 150)]}
    monkeypatch.setattr(openalex, "_get", lambda params: {"results": pages[params["page"]], "meta": {"count": 151}})
    assert len(openalex.fetch("x")) == 150


def test_a_used_up_budget_stops_the_run(monkeypatch):
    class Reply:
        status_code, headers, text = 429, {"Retry-After": "28858"}, ""

    monkeypatch.setattr(openalex.requests, "get", lambda *a, **k: Reply())
    monkeypatch.setattr(openalex.time, "sleep", lambda s: pytest.fail("it must not wait for hours"))
    with pytest.raises(RuntimeError, match="8.0 hours"):
        openalex._get({})


def test_picks_are_varied_and_clean():
    home = {"a": "one", "b": "one", "c": "two", "d": "three"}
    papers = [paper(id=t + str(i), topic=t) for t in "abc" for i in range(4)] + [paper(id="x", topic="d", cites_retracted=1)]
    assert [home[p["topic"]] for p in picks(papers, home)] == ["one", "two"]


def test_explained_papers_come_first():
    home = {"a": "one", "c": "two"}
    papers = [paper(id=t + str(i), topic=t) for t in "ac" for i in range(9)]
    assert [p["id"] for p in picks(papers, home, explained={"a7", "a8", "c5"})] == ["a7", "c5", "a8"]


def test_branches_and_topics_are_complete():
    topics = [t for b in report.branches() for t in b["topics"]]
    assert len(topics) == len(set(topics)) <= 100  # OpenAlex takes at most 100 values in a filter
    for code, words in report.languages().items():
        assert set(words["topics"]) == set(topics), code
        assert set(words["branches"]) == {b["key"] for b in report.branches()}, code


def test_diagram_is_stored_and_not_paid_for_twice(monkeypatch, tmp_path):
    calls = []
    monkeypatch.setattr(summaries, "STORE", tmp_path / "s.json")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setattr(summaries, "ask", lambda p, codes, key: calls.append(codes) or ("14%", {c: list("abcd") for c in codes}))
    for _ in range(2):
        p = paper()
        summaries.add_summaries([p])
        assert set(p["summary"]["flow"]) == set(report.languages())
    assert len(calls) == 1


@pytest.mark.parametrize("figure, accepted", [("14%", True), ("99%", False), ("", True)])
def test_a_figure_must_be_in_the_abstract(monkeypatch, figure, accepted):
    text = json.dumps({"figure": figure, "flow": {"en": ["a", "b", "c", "d"], "ar": ["only one"]}})

    class Reply:
        def raise_for_status(self): pass
        def json(self): return {"content": [{"type": "text", "text": text}]}

    monkeypatch.setattr(summaries.requests, "post", lambda *a, **k: Reply())
    if accepted:
        assert summaries.ask(paper(), ["en", "ar"], "key") == (figure, {"en": ["a", "b", "c", "d"]})
    else:
        with pytest.raises(ValueError):
            summaries.ask(paper(), ["en", "ar"], "key")


def test_finished_diagrams_are_checked_before_they_are_stored(tmp_path, monkeypatch):
    monkeypatch.setattr(summaries, "STORE", tmp_path / "s.json")
    todo = [{"id": "W1", "title": "Mills", "abstract": "We cut energy cost by 14.19% in 30 orders."}]
    good = {"figure": "14.19%", "flow": {c: ["Why?", "A method", "less cost, 14,19 %", "Only ३० orders"] for c in report.languages()}}
    for bad in ({**good, "figure": "15%"}, {**good, "flow": {"en": good["flow"]["en"]}},
                {**good, "flow": {**good["flow"], "de": ["a", "b", "c"]}},
                {**good, "flow": {**good["flow"], "de": ["a", "b", "c", "99 orders"]}}):
        assert summaries.accept(todo, {"W1": bad})
    assert summaries.accept(todo, {"W2": good}) and summaries.accept(todo, {})
    assert summaries.load() == {}
    assert summaries.accept(todo, {"W1": good}) == [] and set(summaries.load()) == {"W1"}


def test_stored_diagrams_are_complete():
    for entry in summaries.load().values():
        assert set(entry["flow"]) == set(report.languages())
        assert all(len(steps) == 4 and all(steps) for steps in entry["flow"].values())


def test_site_and_csv(tmp_path):
    p = paper(title="=HYPERLINK(1) </script>")
    topics = [t for b in report.branches() for t in b["topics"]]
    history = ([2024, 2025], {t: {"total": 5, "years": [2, 3]} for t in topics})
    report.write_site([p], [p], history, tmp_path, date(2026, 1, 1), date(2026, 1, 7))

    def read(name):
        text = (tmp_path / "data" / f"{name}.js").read_text(encoding="utf-8")
        return json.loads(text.split(" = ", 1)[1].rstrip(";\n"))

    index = read("index")
    assert index["dots"] == [["W1", 1, 100, "2026-01-01", "high"]]
    assert sum(t["week"] for b in index["branches"] for t in b["topics"]) == 1
    assert read("planning")[0]["title"] == p["title"] and read("supply") == []
    assert set(index["languages"]) == set(report.languages())
    assert all((tmp_path / page).exists() for page in report.PAGES)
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


def test_every_check_has_words():
    english = report.languages()["en"]
    source = inspect.getsource(score_module)
    said = dict.fromkeys(openalex.STATEMENTS, False) | {"people": True}
    for changes in ({}, {"venue_type": "", "abstract": "", "references": 0, "has_institution": False},
                    {"retracted": True, "hijacked": True, "statements": said, "ai_disclosure": True},
                    {"cites_retracted": 3, "recent_share": 1.0, "statements": dict.fromkeys(said, True)}):
        p = paper(**changes)
        assert report.as_text(p, english)
        for group, status, code, values, _ in p["report"]:
            assert group in english["groups"] and status in english["status"]
            assert "{" not in english["checks"][code].format(**values)
    assert all(v in source for v in ('"clean"', '"limited"', '"note"', '"alert"'))


def test_statistics():
    assert auc([3, 4], [1, 2]) == 1 and auc([1, 2], [1, 2]) == 0.5
    assert round(spearman([1, 2, 3], [2, 4, 9]), 6) == 1
