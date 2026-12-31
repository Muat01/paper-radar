# Paper Radar

**Search the whole archive of industrial engineering, browse it by branch, and check any paper or reference list before you rely on it.**

About 2,800 papers in nine branches of industrial engineering appear in a week. Which ones should you read first, and which need a second look? Paper Radar collects them, scores how well each one is documented, inspects it with checks that journals and integrity groups use, and shows the result on a website in six languages: Arabic, English, German, Hindi, Indonesian and Russian.

**[Open the website](https://muat01.github.io/paper-radar/)**

![A week of papers on the radar](docs/radar.png)

![How the papers flow from type to journal to score](docs/charts.png)

## Pages

| Page | What it shows |
|---|---|
| **Home** | Search box, the radar of the week, the nine branches |
| **Fields** | Nine branches with 71 topics. Each branch and each topic has its own page, with papers per year, this week's papers, the most cited and the newest |
| **Search** | The whole OpenAlex archive of these topics, about 3.6 million papers, or all fields of science |
| **Paper** | Inspection report, flow diagram, citation and BibTeX to copy, related papers |
| **Check** | Reference list, DOI, statistics |
| **Charts, Saved, About** | The week in charts, your own list, and how far the score can be trusted |

### How the search stays precise

- It looks in titles, abstracts and keywords, not in the full text, where a word can appear by chance.
- All words must match. You can also ask for the exact phrase or for any word, or write `AND`, `OR`, `NOT` and quotes yourself.
- Words in the six site languages are translated with a dictionary of about 100 terms (`site/concepts.json`), so a search in Arabic for "job shop scheduling" finds the English papers. The page always shows the question that was sent, and names the words it could not translate.
- Each visitor has a small free daily limit at OpenAlex. A free key raises it, and stays in the visitor's browser.

## Check your own paper

Three tools on the website run in the visitor's browser:

| Tool | What it does |
|---|---|
| **Reference list** | Looks up every reference in OpenAlex and Crossref. It marks retracted papers, DOIs that belong to another paper, and references with no trace, such as those invented by chatbots |
| **DOI** | Shows the inspection report of any paper in any field |
| **Statistics and text** | Recalculates p values, and looks for tortured phrases and chatbot leftovers. This text is sent nowhere |

"Not found" is not proof that a reference is fake. Books, reports and some journals are often missing from the databases. References without a DOI take about one second each, because Crossref asks for that pace.

## What the tests showed

Every number compares papers that were later retracted with ordinary papers from the same journals and years, 2018 to 2024.

| Test | Retracted papers | Ordinary papers |
|---|---:|---:|
| Mean documentation score, industrial engineering | 80.7 | 80.4 |
| **Reference warning, three fields not used to set it** | **10.8%** of 471 | **1.4%** of 870 |

- **A quality score cannot expose fraud.** Its AUC is 0.50, a coin toss.
- **The reference warning is a real signal.** It appears when a paper cites two or more retracted papers, or one while at least 90% of its references are from the last three years or the current one. The limits were chosen on industrial engineering (12.4% against 2.0%) and then tested on electrical engineering, mechanics of materials and computational mechanics.
- **It is still only a reason to look.** Retracted papers are rare, so most papers with a warning were never retracted. About nine in ten retracted papers show no warning.
- **The score helps to order your reading.** It follows later citations (Spearman 0.64 on 1,500 papers from 2021 to 2023).

Numbers: [`results/validation.json`](results/validation.json), repeated with `python validate.py`. Checks that failed the test are listed in [`docs/rejected-checks.md`](docs/rejected-checks.md).

## The inspection report

Each paper gets a report with three possible results per check: fine, look, or unknown. Missing data is never counted as a fault.

| Part | What is checked | Where the idea comes from |
|---|---|---|
| Notices and text | Retraction, hijacked journal, tortured phrases, chatbot leftovers | [INSPECT-SR](https://pmc.ncbi.nlm.nih.gov/articles/PMC12424918.3), [Problematic Paper Screener](https://www.irit.fr/~Guillaume.Cabanac/problematic-paper-screener) |
| References | Retracted papers in the list, age of the references | Problematic Paper Screener, own tests |
| Disclosure and openness | Funding, competing interests, data, author roles, limits, ethics when there are participants, use of AI | Statements that journals require, [COPE](https://publicationethics.org/node/39471) |
| Abstract | Length, results in numbers, method, reference count | Own checks |
| Where it appeared | Journal or repository, independent indexes, institution | Own checks |

The p value check follows the idea of [statcheck](https://pmc.ncbi.nlm.nih.gov/articles/PMC5101263), and its results are tested against SciPy.

These groups have not reviewed or endorsed this project.

## How it works

1. **Collect** the articles, reviews, preprints and conference papers of the last 7 days in 71 OpenAlex topics, grouped into nine branches (`site/branches.json`).
2. **Score** the documentation from 0 to 100.
3. **Inspect** the references and, where OpenAlex has the full text, the statements in it.
4. **Pick** well documented papers with no warning or note from every branch. A small flow diagram explains each one: problem, method, result, and one caution.
5. **Draw the week**: how papers flow from type to journal to score, which keywords share papers, and which countries they come from. A click on any part filters the list.

## Run it

```bash
pip install -r requirements.txt
python -m paper_radar                    # then open output/index.html
python -m paper_radar --doi 10.1000/xyz  # inspect one paper; add --language ar for Arabic
```

| Setting | Use |
|---|---|
| `OPENALEX_API_KEY` | Free key from [openalex.org/settings/api](https://openalex.org/settings/api), needed for regular use |
| `ANTHROPIC_API_KEY` | Optional and paid. Writes the flow diagrams for new picks in every site language. Without it, new picks show their report ring and keywords instead |
| `--days 14` | Longer window |

### Add flow diagrams by hand

```bash
python -m paper_radar --days 4 --todo todo.json    # one new paper per branch, with its abstract
python -m paper_radar --add todo.json diagrams.json
```

`diagrams.json` has the same shape as `data/summaries.json`. The second command stores nothing unless every diagram has four boxes in every language, and every number in it is in the paper. A weekly Claude task does this for the project.

## Put it online

1. Make the repository public.
2. In **Settings > Pages**, set the source to **GitHub Actions**.
3. In **Settings > Secrets and variables > Actions**, add `OPENALEX_API_KEY`.
4. In **Actions > daily site**, press **Run workflow**. After that it runs once a day. GitHub starts it some hours after 04:17 Jakarta time.

## Add a topic

Add its OpenAlex number to a branch in `site/branches.json`, and its name to `topics` in every file in `site/lang/`. A test finds what is missing. OpenAlex takes at most 100 topics in one question.

## Add a language

Copy `site/lang/en.json` to a new file named with the language code, such as `fr.json` or `tr.json`, and translate the values. Keep the words in braces, such as `{n}`. For right-to-left languages set `"dir": "rtl"`. The language then appears in the menu, and a test checks that no text is missing. The site opens in the visitor's browser language when it has it, otherwise in English.

## Corrections

Every report has a link to tell us about an error. If a report is wrong or unfair, open an issue. A paper can be taken off the site by adding its OpenAlex address, such as `"https://openalex.org/W123"`, to `data/hidden.json`.

## Limits

- The score rewards indexed journals. A good paper in a small or new journal can score low.
- Missing data in OpenAlex lowers a score even when the paper itself is complete.
- The method check reads English words only. Papers in other languages skip it.
- Retraction is a late and incomplete label. Some "ordinary" papers in the test may be retracted one day.
- Plagiarism, manipulated images and invented raw data are not checked. They need specialist tools or a reviewer who reads the whole paper.
- Statements are found by exact English phrases. A statement worded differently, or in another language, is missed.
- OpenAlex has the full text of only about half of the new papers.
- The translations and the first flow diagrams were written by Claude, the diagrams from the abstracts alone. Native speakers have not checked them yet, and corrections are welcome.
- Paper titles stay in their original language.

## Files

| Path | Content |
|---|---|
| `paper_radar/` | Download, score and warnings, summaries, output |
| `site/index.html`, `style.css`, `app.js` | The website and its pages |
| `site/search.js`, `concepts.json` | The search and its dictionary |
| `site/branches.json` | Branches and topics |
| `site/lang/` | One file per language |
| `site/charts.js` | The interactive charts, with no library |
| `site/tools.js`, `site/statcheck.js` | The tools that run in the browser. Tests keep their verdicts equal to the Python ones |
| `validate.py`, `results/` | The tests above |
| `data/summaries.json` | Finished flow diagrams |
| `tests/` | Automatic checks |

Data: [OpenAlex](https://openalex.org) (CC0). Code: MIT. Built with an AI assistant (Claude).
