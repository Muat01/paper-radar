"""Build the website for the last days:  python -m paper_radar"""
import argparse
from datetime import date, timedelta
from pathlib import Path

from . import openalex, report, summaries
from .score import picks, score


def build(works):
    papers = [openalex.to_record(w) for w in works]
    openalex.mark_retracted_references(papers)
    for p in papers:
        p.update(score(p))
    return sorted(papers, key=lambda p: (-p["score"], p["title"]))


def main():
    parser = argparse.ArgumentParser(prog="paper_radar", description=__doc__)
    # Papers can reach OpenAlex days after they appear, so one day would miss many.
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--subfield", default=openalex.SUBFIELD, help="OpenAlex subfield number")
    parser.add_argument("--out", type=Path, default=Path("output"))
    args = parser.parse_args()

    end = date.today()
    start = end - timedelta(days=args.days - 1)
    papers = build(openalex.fetch_window(start, end, args.subfield))
    if not papers:
        raise SystemExit("No papers found, so the old site is kept.")
    reading_list = picks(papers)
    summaries.add_summaries(reading_list)
    args.out.mkdir(parents=True, exist_ok=True)
    report.write_site(papers, reading_list, args.out, start, end)
    report.write_csv(papers, args.out / "papers.csv")
    print(f"{start} to {end}: {len(papers)} papers. Open {args.out / 'index.html'}")


if __name__ == "__main__":
    main()
