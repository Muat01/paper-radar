# Paper Radar

**About 500 industrial engineering papers appear in a week. Which ones should you read first, and which need a second look?** Paper Radar collects them, explains a documentation score for each one, warns about papers that cite retracted work, and shows the result on a website in six languages: Arabic, English, German, Hindi, Indonesian and Russian.

![A week of papers on the radar](docs/radar.png)

## What the tests showed

I expected a quality score to expose bad papers. It does not. The test used 329 industrial engineering papers from 2018 to 2024 that were later retracted.

| Question | Retracted papers | Ordinary papers, same journals and years |
|---|---:|---:|
| Mean documentation score | 80.7 | 80.4 |
| Cite two or more retracted works | **9.6%** | **1.2%** |
| Cite one or more retracted works | 27.0% | 9.2% |

- **The score cannot detect fraud.** Within the same journals its AUC is 0.50, a coin toss. Against papers from any journal, retracted papers even score higher (80.7 against 61.1).
- **References are a stronger warning.** That is why the radar keeps the score and the warnings apart. Still, 90% of retracted papers do not cite two retracted works, so no warning does not mean safe.
- **The score does help to order your reading.** It follows later citations (Spearman 0.64 on 1,500 papers from 2021 to 2023). Of the papers with a low score, 0.5% reached the top 10% most cited, against 17.7% of those with a high score.

Numbers: [`results/validation.json`](results/validation.json). To repeat them, run `python validate.py`. They can shift a little as OpenAlex changes.

## How it works

1. **Collect.** All articles, reviews, preprints and conference papers of the last 7 days in the OpenAlex subfield *Industrial and Manufacturing Engineering*.
2. **Score, 0 to 100.** Half for where the paper appeared (journal or repository, independent indexes). Half for what it shows (abstract, results in numbers, method, references, institutions). Every point has a written reason.
3. **Warn.** Retracted paper, journal suspected of being hijacked, two or more retracted references, leftover chatbot text, or "tortured phrases" such as *counterfeit consciousness* for artificial intelligence ([Cabanac et al. 2021](https://arxiv.org/abs/2107.06751)).
4. **Pick ten.** The best documented papers without warnings, at most two per topic, with a short summary in every site language.

## Run it

```bash
pip install -r requirements.txt
python -m paper_radar        # then open output/index.html
```

| Setting | Use |
|---|---|
| `OPENALEX_API_KEY` | Free key from [openalex.org/settings/api](https://openalex.org/settings/api), needed for regular use |
| `ANTHROPIC_API_KEY` | Optional and paid. Writes summaries for new picks in every site language. Without it, new picks have no summary |
| `--days 14` | Longer window |
| `--subfield 2210` | Another OpenAlex subfield. Topic names are translated only for 2209 |

## Put it online

1. Make the repository public.
2. In **Settings > Pages**, set the source to **GitHub Actions**.
3. In **Settings > Secrets and variables > Actions**, add `OPENALEX_API_KEY`.
4. In **Actions > daily site**, press **Run workflow**. After that it runs every morning at 04:17 Jakarta time.

## Add a language

Copy `site/lang/en.json` to a new file named with the language code, such as `fr.json` or `tr.json`, and translate the values. Keep the words in braces, such as `{n}`. For right-to-left languages set `"dir": "rtl"`. The language then appears in the menu, and a test checks that no text is missing. The site opens in the visitor's browser language when it has it, otherwise in English.

## Limits

- The score rewards indexed journals. A good paper in a small or new journal can score low.
- Missing data in OpenAlex lowers a score even when the paper itself is complete.
- The method check reads English words only. Papers in other languages skip it.
- Retraction is a late and incomplete label. Some "ordinary" papers in the test may be retracted one day.
- No paper is read in full, and invented data cannot be seen from an abstract.
- The translations and the first ten summaries were written by Claude. Native speakers have not checked them yet, and corrections are welcome.
- Paper titles stay in their original language.

## Files

| Path | Content |
|---|---|
| `paper_radar/` | Download, score and warnings, summaries, output |
| `site/index.html` | The website |
| `site/lang/` | One file per language |
| `validate.py`, `results/` | The tests above |
| `data/summaries.json` | Finished summaries |
| `tests/` | Automatic checks |

Data: [OpenAlex](https://openalex.org) (CC0). Code: MIT. Built with an AI assistant (Claude).
