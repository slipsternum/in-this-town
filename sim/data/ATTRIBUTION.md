# Attribution

`personas_clean_sample.parquet` is derived from **Nemotron-Personas-Singapore**
(<https://huggingface.co/datasets/nvidia/Nemotron-Personas-Singapore>), a synthetic persona dataset
published by NVIDIA under the Creative Commons Attribution 4.0 International licence (CC BY 4.0,
<https://creativecommons.org/licenses/by/4.0/>), as stated on its Hugging Face dataset card.

Authors: Pongsasit Thongpramoon, Verdi March, Christopher Low, Shyamala Prayaga, Dane Corneil and Yev Meyer
(Nemotron-Personas-Singapore, January 2026).

## Changes made

- Dropped rows flagged as implausible (hard age or attribute conflicts) and rows whose occupation label is
  "Unemployed" or "Homemaker" while the persona text says the person is retired.
- Drew 12,000 of the remaining rows with an equal-probability systematic sample over planning-area region,
  age band, sex, occupation and education, so each stratum keeps its population share.
- Kept only these columns: `uuid`, `age`, `sex`, `marital_status`, `education_level`, `occupation`,
  `planning_area`, `persona`, plus two derived columns, `region` (planning area grouped into five regions) and
  `band5` (age band).
- Text is unchanged. Personal names inside `persona` are replaced with "this person" at prompt time, not in the file.

The personas are synthetic and describe no real individual. Regenerate the file with `uv run python -m sim.bake`.

`census2020_area_dwelling.json` holds Singapore Department of Statistics Census 2020 dwelling counts by planning
area, used to draw each resident's housing type.

`sourced_priors.json` holds the distributions used to draw household income, household composition and size,
commute mode and digital comfort. They are taken or derived from Singapore Department of Statistics tables
(Household Expenditure Survey 2023, Census of Population 2020, General Household Survey 2025) and the IMDA
Singapore Digital Society Report 2023; each table in the file names its source and method.
