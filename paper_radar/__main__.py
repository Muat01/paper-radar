"""Build the website for the last days, or inspect one paper with --doi."""
import argparse
import json
from datetime import date, timedelta
from pathlib import Path

from . import openalex, report, summaries
from .score import picks, score


def build(works):
    papers = [openalex.to_record(w) for w in works]
    openalex.profile_references(papers)
    openalex.find_statements(papers)
    for p in papers:
        p.update(score(p))
    return sorted(papers, key=lambda p: (-p["score"], p["title"]))


def main():
    parser = argparse.ArgumentParser(prog="paper_radar", description=__doc__)
    # Papers can reach OpenAlex days after they appear, so one day would miss many.
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--out", type=Path, default=Path("output"))
    parser.add_argument("--doi", help="inspect this one paper and print the report")
    parser.add_argument("--todo", type=Path, metavar="FILE", help="write the papers that need a flow diagram to FILE, and stop")
    parser.add_argument("--add", type=Path, nargs=2, metavar=("TODO", "DIAGRAMS"), help="check finished diagrams and store them")
    parser.add_argument("--language", default="en", choices=sorted(report.languages()))
    args = parser.parse_args()

    if args.doi:
        papers = build(openalex.fetch_doi(args.doi))
        if not papers:
            raise SystemExit("OpenAlex has no paper with this DOI.")
        print(report.as_text(papers[0], report.languages()[args.language]))
        return

    if args.add:
        todo, diagrams = (json.loads(f.read_text(encoding="utf-8")) for f in args.add)
        problems = summaries.accept(todo, diagrams)
        if problems:
            raise SystemExit("Nothing stored. Fix these first:\n" + "\n".join(problems))
        print(f"{len(diagrams)} diagrams stored in {summaries.STORE.name}")
        return

    end = date.today()
    start = end - timedelta(days=args.days - 1)
    topics = [t for b in report.branches() for t in b["topics"]]
    hidden = set(json.loads((report.ROOT / "data" / "hidden.json").read_text()))
    papers = build(w for w in openalex.fetch_window(start, end, topics) if w["id"] not in hidden)
    if not papers:
        raise SystemExit("No papers found, so the old site is kept.")
    home = {t: b["key"] for b in report.branches() for t in b["topics"]}
    if args.todo:
        new = picks([p for p in papers if p["id"] not in summaries.load()], home)
        todo = [{k: p[k] for k in ("id", "title", "date", "topic_name", "abstract")} for p in new]
        args.todo.write_text(json.dumps(todo, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{len(todo)} papers need a diagram: {args.todo}")
        return
    reading_list = picks(papers, home, explained=summaries.load())
    summaries.add_summaries(reading_list)
    args.out.mkdir(parents=True, exist_ok=True)
    history = openalex.topic_history(topics, end.year - 1)
    report.write_site(papers, reading_list, history, args.out, start, end)
    report.write_csv(papers, args.out / "papers.csv")
    print(f"{start} to {end}: {len(papers)} papers. Open {args.out / 'index.html'}")


if __name__ == "__main__":
    main()
