"""Do the score and the warnings mean anything? Tests on older papers whose fate is known.

1. Retracted papers against ordinary papers of the same journals and years, with the
   retraction flag hidden. AUC 0.5 is a coin toss; higher means ordinary papers score better.
   Repeated without matching the journals, to show how misleading that comparison is.
2. How often the reference warning appears in each group. Its limits were chosen on
   Industrial Engineering, so the fair test is on fields that were not used for that.
3. Rank correlation between the score and later citations, compared within the same
   field and year by OpenAlex. Citations are not used by the score.
"""
import json
import random
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from paper_radar.openalex import SUBFIELD, fetch, profile_references, to_record
from paper_radar.score import RECENT, alerts, score

YEARS = range(2018, 2025)
BASE = f"primary_topic.subfield.id:{SUBFIELD},type:article"


def ranks(values):
    order = sorted(range(len(values)), key=values.__getitem__)
    out, i = [0.0] * len(values), 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in order[i:j + 1]:
            out[k] = (i + j) / 2 + 1
        i = j + 1
    return out


def auc(high, low):
    r = ranks(list(high) + list(low))
    return (sum(r[:len(high)]) - len(high) * (len(high) + 1) / 2) / (len(high) * len(low))


def spearman(a, b):
    ra, rb = ranks(a), ranks(b)
    ma, mb = sum(ra) / len(ra), sum(rb) / len(rb)
    cov = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    return cov / (sum((x - ma) ** 2 for x in ra) * sum((y - mb) ** 2 for y in rb)) ** 0.5


def interval(stat, *samples, paired=False, rounds=1000):
    rng, values = random.Random(1), []
    for _ in range(rounds):
        if paired:
            idx = [rng.randrange(len(samples[0])) for _ in samples[0]]
            values.append(stat(*[[s[i] for i in idx] for s in samples]))
        else:
            values.append(stat(*[rng.choices(s, k=len(s)) for s in samples]))
    values.sort()
    return [round(values[int(rounds * q)], 3) for q in (0.025, 0.975)]


def blind_score(work):
    paper = to_record(work)
    paper["retracted"] = False
    return score(paper)["score"]


def usable(work):
    # Some publishers replace the abstract with the retraction notice, which would give the answer away.
    return "retract" not in to_record(work)["abstract"].lower()


def mean(x):
    return round(sum(x) / len(x), 1)


def source(work):
    return (((work.get("primary_location") or {}).get("source") or {}).get("id") or "").rsplit("/", 1)[-1]


def ordinary_like(retracted):
    """Up to two ordinary papers per retracted one, from the same journal and year."""
    def pull(item):
        (journal, year), n = item
        pool = fetch(f"{BASE},is_retracted:false,publication_year:{year},primary_location.source.id:{journal}",
                     limit=2 * n + 3, sample=2 * n + 3, seed=1)
        return [w for w in pool if usable(w)][:2 * n]

    strata = Counter((source(w), w["publication_year"]) for w in retracted)
    with ThreadPoolExecutor(5) as pool:
        return [w for group in pool.map(pull, sorted(strata.items())) for w in group]


def ordinary_any(retracted):
    out = []
    for year, n in sorted(Counter(w["publication_year"] for w in retracted).items()):
        pool = fetch(f"{BASE},is_retracted:false,publication_year:{year}", limit=2 * n + 20,
                     sample=2 * n + 20, seed=1)
        out += [w for w in pool if usable(w)][:2 * n]
    return out


HELD_OUT = {"2208": "Electrical and Electronic Engineering", "2211": "Mechanics of Materials",
            "2206": "Computational Mechanics"}


def warned(works):
    """How many papers with a known reference list get the reference warning."""
    papers = [{**p, "retracted": False} for p in map(to_record, works) if p["reference_ids"]]
    profile_references(papers)
    marks = {
        "warning": [any(code == "references" for code, _ in alerts(p)) for p in papers],
        "two_retracted_references": [p["cites_retracted"] >= 2 for p in papers],
        "one_retracted_reference": [p["cites_retracted"] >= 1 for p in papers],
        "very_recent_references": [(p["recent_share"] or 0) >= RECENT for p in papers],
    }
    return {"papers": len(papers), **{k: sum(v) for k, v in marks.items()}}


def percents(group):
    return {**group, **{k + "_percent": round(100 * v / group["papers"], 1) for k, v in group.items() if k != "papers"}}


def held_out(size=200):
    global BASE
    keep, total = BASE, {"retracted": Counter(), "ordinary": Counter()}
    for field in HELD_OUT:
        BASE = f"primary_topic.subfield.id:{field},type:article"
        retracted = [w for w in fetch(f"{BASE},is_retracted:true,publication_year:2018-2024",
                                      limit=size, sample=size, seed=4) if usable(w) and source(w)]
        total["retracted"].update(warned(retracted))
        total["ordinary"].update(warned(ordinary_like(retracted)))
    BASE = keep
    return {"fields": list(HELD_OUT.values()), **{k: percents(dict(v)) for k, v in total.items()}}


def main():
    retracted = [w for w in fetch(f"{BASE},is_retracted:true,publication_year:2018-2024")
                 if usable(w) and source(w)]
    matched, anywhere = ordinary_like(retracted), ordinary_any(retracted)
    bad, same, other = ([blind_score(w) for w in group] for group in (retracted, matched, anywhere))

    cited = []
    for year in (2021, 2022, 2023):
        cited += fetch(f"{BASE},is_retracted:false,publication_year:{year}", limit=500, sample=500, seed=2)
    cited = [w for w in cited if (w.get("citation_normalized_percentile") or {}).get("value") is not None]
    s = [blind_score(w) for w in cited]
    c = [w["citation_normalized_percentile"]["value"] for w in cited]
    groups = {}
    for name, lo, hi in (("high", 75, 101), ("medium", 50, 75), ("low", 0, 50)):
        top = [w["citation_normalized_percentile"]["is_in_top_10_percent"] for w, x in zip(cited, s) if lo <= x < hi]
        groups[name] = {"papers": len(top), "in_top_10_percent_cited": round(100 * sum(top) / max(1, len(top)), 1)}

    result = {
        "score_vs_retraction": {
            "retracted": len(bad), "mean_score_retracted": mean(bad),
            "same_journals": {"ordinary": len(same), "mean_score": mean(same),
                              "auc": round(auc(same, bad), 3), "auc_95": interval(auc, same, bad)},
            "any_journal": {"ordinary": len(other), "mean_score": mean(other),
                            "auc": round(auc(other, bad), 3), "auc_95": interval(auc, other, bad)}},
        "reference_warning": {
            "chosen_on": {"retracted": percents(warned(retracted)), "ordinary": percents(warned(matched))},
            "held_out": held_out()},
        "score_vs_later_citations": {
            "papers": len(s), "spearman": round(spearman(s, c), 3),
            "spearman_95": interval(spearman, s, c, paired=True), "by_level": groups},
    }
    Path("results").mkdir(exist_ok=True)
    Path("results/validation.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
