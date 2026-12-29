"""Two separate answers for each paper, because one number cannot give both.

score    how well documented and indexed the paper is on its first day, 0 to 100.
         It says nothing about whether the data are true: in validate.py it cannot
         tell retracted papers from ordinary ones of the same journals.
alerts   concrete warnings a reader can check, such as citing retracted work.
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
    """Serious warnings. Each is (code, Arabic text)."""
    text = f"{paper['title']} {paper['abstract']}".lower()
    found = []
    if paper["retracted"]:
        found.append(("retracted", "البحث مسحوب رسميًا"))
    if paper["hijacked"]:
        found.append(("hijacked", "يُشتبه أن المجلة مخطوفة"))
    for phrase, normal in TORTURED.items():
        if phrase in text:
            found.append(("tortured", f"عبارة محرّفة: «{phrase}» بدل «{normal}»"))
    for phrase in CHATBOT:
        if phrase in text:
            found.append(("chatbot", f"بقايا نص من روبوت محادثة: «{phrase}»"))
    n = paper["cites_retracted"]
    if n == 1:
        found.append(("cites_one", "يستشهد ببحث مسحوب واحد"))
    elif n:
        found.append(("cites_many", f"عدد الأبحاث المسحوبة بين مراجعه: {n}"))
    return found


def score(paper):
    """reasons are (earned, possible, text); alerts are (code, text)."""
    reasons = []

    def add(earned, possible, text):
        reasons.append((earned, possible, text))

    # Where it appeared: 50 points
    if paper["venue_type"] in ("journal", "conference"):
        add(20, 20, "منشور في مجلة أو مؤتمر")
    elif paper["venue_type"] == "repository":
        add(0, 20, "في مستودع مفتوح، والتحكيم غير ظاهر")
    else:
        add(0, 20, "جهة النشر غير واضحة")
    recognised = min(30, 20 * paper["core"] + 10 * paper["doaj"] + 10 * (paper["lists"] >= 3))
    add(recognised, 30, "المجلة معروفة في فهارس مستقلة" if recognised >= 20
        else "المجلة في فهارس قليلة" if recognised else "المجلة ليست في الفهارس التي نفحصها")

    # What it shows: 50 points
    words = len(paper["abstract"].split())
    add(10 if words >= 80 else 5 if words >= 30 else 0, 10,
        "ملخص كافٍ" if words >= 80 else "ملخص قصير" if words >= 30 else "الملخص غير متوفر")
    has_numbers = bool(RESULT_NUMBER.search(paper["abstract"]))
    add(10 * has_numbers, 10, "الملخص يذكر نتائج بأرقام" if has_numbers else "لا أرقام للنتائج في الملخص")
    if paper["language"] == "en":  # the method words are English, so others are not judged on them
        has_method = bool(METHOD.search(paper["abstract"]))
        add(10 * has_method, 10, "الطريقة مذكورة في الملخص" if has_method else "الطريقة غير واضحة في الملخص")
    refs = paper["references"]
    add(10 if refs >= 15 else 5 if refs else 0, 10,
        f"{refs} مرجعًا مسجلًا" if refs else "لا مراجع مسجلة (قد يكون نقصًا في البيانات)")
    add(10 * paper["has_institution"], 10,
        "جهة المؤلفين معروفة" if paper["has_institution"] else "جهة المؤلفين غير مسجلة")

    total = round(100 * sum(r[0] for r in reasons) / sum(r[1] for r in reasons))
    warnings = alerts(paper)
    # One retracted reference is common (see results/validation.json), so it is only a note.
    serious = any(code != "cites_one" for code, _ in warnings)
    level = "alert" if serious else "high" if total >= 75 else "medium" if total >= 50 else "low"
    return {"score": total, "level": level, "reasons": reasons, "alerts": warnings}


def picks(papers, n=10, per_topic=2):
    """A varied reading list: the best documented papers without any warning."""
    chosen, used = [], {}
    good = [p for p in papers if p["level"] == "high" and not p["alerts"] and len(p["abstract"].split()) >= 80]
    for p in sorted(good, key=lambda p: (-p["score"], -p["references"], p["id"])):
        if used.get(p["topic"], 0) < per_topic:
            chosen.append(p)
            used[p["topic"]] = used.get(p["topic"], 0) + 1
        if len(chosen) == n:
            break
    return chosen
