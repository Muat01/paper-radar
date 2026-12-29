# Checks that were tried and left out

These ideas are common in discussions of paper mills. Each was tried on 329 retracted industrial engineering papers and 504 ordinary ones from the same journals and years. The numbers come from one exploratory run on 30 December 2026 and are not repeated by `validate.py`.

| Check | Retracted | Ordinary | Why it was left out |
|---|---:|---:|---|
| 30% or more self-citations | 2.3% | 3.7% | No useful difference |
| 30% or more references to one journal | 3.7% | 3.5% | No difference |
| An author with 72 or more papers that year | 4.6% | 3.2% | Little difference, and name mix-ups inflate the count |
| 85% or more references from other fields | 8.4% | 3.4% | No difference in mechanical engineering (1.4% against 1.6%), and it punishes work that joins fields |
| Authors linked to five or more other retracted papers | 16.1% | 5.4% | A real difference, but OpenAlex can merge people who share a name. A public page should not tie a person to misconduct on that basis |
| Data availability statement missing | 30.2% | 30.2% | No difference. It stays in the report as information about openness only |

The first four rows use papers with enough known references or author data. The last row uses papers with full text.
