"""What a visitor types must become a precise question for the archive."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

SITE = Path(__file__).parent.parent / "site"
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")


def run(expression):
    script = f"{(SITE / 'search.js').read_text(encoding='utf-8')}\nconst C = {(SITE / 'concepts.json').read_text(encoding='utf-8')};\nconsole.log(JSON.stringify({expression}));"
    out = subprocess.run(["node", "-"], input=script, capture_output=True, text=True, check=True, encoding="utf-8")
    return json.loads(out.stdout)


@pytest.mark.parametrize("text, mode, query", [
    ("job shop scheduling", "all", "job AND shop AND scheduling"),
    ("job shop scheduling", "phrase", '"job shop scheduling"'),
    ("transport logistics", "any", "transport OR logistics"),
    ("the design of experiments", "all", "design AND experiments"),
    ("VRP drones", "all", '(VRP OR "vehicle routing") AND drones'),
    ('"digital twin" AND (quality OR defect', "all", '"digital twin" AND (quality OR defect)'),
    ("الصيانة التنبؤية باستخدام التوأم الرقمي", "all", '"predictive maintenance" AND "digital twin"'),
    ("سلاسل الإمداد", "all", '"supply chain"'),
    ("pemeliharaan prediktif", "all", '"predictive maintenance"'),
    ("vorausschauende Wartung", "all", '"predictive maintenance"'),
    ("предиктивное обслуживание", "all", '"predictive maintenance"'),
    ("डिजिटल ट्विन", "all", '"digital twin"'),
])
def test_query(text, mode, query):
    assert run(f"Search.read({json.dumps(text)}, {json.dumps(mode)}, C)") == {"query": query, "unknown": []}


def test_untranslated_words_are_reported_and_left_out():
    seen = run('Search.read("المستودعات زقزوق", "all", C)')
    assert seen["query"] == "warehouse" and seen["unknown"] == ["زقزوق"]


def test_signs_that_break_a_filter_are_removed():
    assert run('Search.read("lean, type:book | x", "all", C).query').count(",") == 0
    assert run('Search.read("  ,,  ", "all", C).query') == ""


def test_address():
    url = run('Search.address({query: "lean", topics: ["T1", "T2"], from: "2020", free: true, sort: "cited"})')
    for part in ("title_abstract_keywords.search%3Alean", "primary_topic.id%3AT1%7CT2", "from_publication_date%3A2020-01-01", "is_oa%3Atrue", "cited_by_count%3Adesc"):
        assert part in url


def test_local_search_matches_every_group():
    papers = [{"title": "Digital twins for quality", "keywords": []}, {"title": "Quality circles", "keywords": ["digital twin"]}, {"title": "Quality", "keywords": []}]
    found = run(f'Search.local({json.dumps(papers)}, \'"digital twin" AND quality\', false).length')
    assert found == 2


def test_snippet_shows_the_word():
    text = "word " * 80 + "kanban boards help. " + "tail " * 80
    assert "kanban" in run(f'Search.snippet({json.dumps(text)}, ["kanban"])')
