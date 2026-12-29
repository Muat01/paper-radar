"""The browser tools: the same verdicts as Python, and reference lists read correctly."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from paper_radar import openalex, report
from paper_radar.score import score
from test_radar import GOOD

pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
SCRIPT = (Path(__file__).parent.parent / "site" / "tools.js").read_text(encoding="utf-8")


def run(body):
    out = subprocess.run(["node", "-"], input=f"{SCRIPT}\n(async () => console.log(JSON.stringify(await (async () => {{{body}}})())))();",
                         capture_output=True, text=True, check=True, encoding="utf-8")
    return json.loads(out.stdout)


def python_view(work, extra):
    p = {**openalex.to_record(work), **extra}
    s = score(p)
    return {"score": s["score"], "verdict": s["verdict"], "report": [list(row[:4]) for row in s["report"]]}


def browser_view(cases):
    return run(f"const rules = {json.dumps(report.rules())}, cases = {json.dumps(cases)};"
               "return cases.map(([w, x]) => { const {score, verdict, report} = Tools.judge({...Tools.toRecord(w), ...x}, rules);"
               "return {score, verdict, report}; });")


def test_browser_and_python_agree():
    said = dict.fromkeys(openalex.STATEMENTS, True)
    works = [GOOD, {"id": "https://openalex.org/W9"}, {**GOOD, "language": "id"}, {**GOOD, "is_retracted": True},
             {**GOOD, "title": "An irregular woodland model", "has_ai_disclosure": True, "funders": [{"id": "F"}]},
             {**GOOD, "referenced_works_count": 7, "primary_location": {"source": {"type": "repository", "listed_in": ["a"]}}}]
    extras = [{}, {"cites_retracted": 1}, {"cites_retracted": 2, "recent_share": 0.5}, {"cites_retracted": 1, "recent_share": 0.95},
              {"recent_share": 0.94, "statements": said}, {"statements": {**said, "ethics": False, "funding": False, "limits": False}}]
    cases = [[w, x] for w in works for x in extras]
    for case, seen in zip(cases, browser_view(cases)):
        assert seen == python_view(*case), case


def test_doi_is_found_in_messy_text():
    texts = ["https://doi.org/10.1016/J.future.2018.04.051.", "(doi:10.1000/ab(c)12).", "no number here", "10.1002/x_1,"]
    assert run(f"return {json.dumps(texts)}.map(Tools.findDoi);") == ["10.1016/j.future.2018.04.051", "10.1000/ab(c)12", "", "10.1002/x_1"]


@pytest.mark.parametrize("text, count", [
    ("[1] A. Author, one title of a\npaper that wraps, 2020.\n[2] B. Author, second title here, 2021.", 2),
    ("1. A. Author, first long title, 2020.\n2. B. Author, second long title, 2021.\n3. C, third long title, 1999.", 3),
    ("Author, A. First long title\nof a paper. 2020.\n\nAuthor, B. Second long title. 2021.", 2),
    ("Author, A. First long title. 2020.\nAuthor, B. Second long title. 2021.", 2), ("References\n\n", 0),
])
def test_list_is_split(text, count):
    assert len(run(f"return Tools.split({json.dumps(text)});")) == count


def test_references_get_the_right_result():
    """The two databases are replaced by small copies."""
    body = """
    const W = {"10.1000/good": {title: "Scheduling jobs on parallel machines", is_retracted: false},
               "10.1000/bad": {title: "RETRACTED: A smart framework for supply chains", is_retracted: true},
               "10.1000/other": {title: "Growing tomatoes in dry soil", is_retracted: false}};
    const C = [{DOI: "10.1000/bad-notice", title: ["Retraction notice to: A smart framework for supply chains"], author: [{family: "Musa"}]},
               {DOI: "10.1000/bad", title: ["RETRACTED: A smart framework for supply chains"], author: [{family: "Musa"}]},
               {DOI: "10.1000/good", title: ["Scheduling jobs on parallel machines"], author: [{family: "Lind"}]}];
    globalThis.fetch = async address => {
      const u = decodeURIComponent(address), ok = body => ({ok: true, status: 200, json: async () => body});
      if (u.includes("openalex")) return ok({results: Object.keys(W).filter(d => u.split("doi:")[1].split("&")[0].split("|").includes(d)).map(d => ({id: d, doi: "https://doi.org/" + d, ...W[d]}))});
      if (u.includes("query.bibliographic")) return ok({message: {items: C}});
      return {ok: false, status: 404, headers: {get: () => null}};
    };
    const list = `Lind, A. (2020). Scheduling jobs on parallel machines. Journal A. doi:10.1000/good
Musa, B. (2021). A smart framework for supply chains. Journal B.
Musa, B. (2021). Scheduling robots in space hospitals with magic. Journal B.
Lind, C. (2019). Scheduling jobs on many parallel machines at night. 10.1000/other
Lind, D. (2018). A paper with a dead number, Journal D. 10.1000/nothing`;
    return (await Tools.references(list, () => {}, 0)).map(r => r.result);"""
    assert run(body) == ["found", "retracted", "missing", "mismatch", "missing"]


def test_the_free_limit_is_reported():
    body = """globalThis.fetch = async () => ({ok: false, status: 429, headers: {get: () => "3600"}});
    try { await Tools.byDoi("10.1000/x", {}); } catch (e) { return e.message; }"""
    assert run(body) == "limit"
