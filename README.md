# ajxpiaCMA

**visit:** [https://arnulljs.github.io/ajxpiaCMA/](https://arnulljs.github.io/ajxpiaCMA/)

CMA question bank and exam simulator (personal study tool).

## Data
The question content comes from the parent folder's pipeline (`../question_bank.json`, built by `../build_question_bank.py`).

    npm run import:preview   # validate + quality report, writes nothing
    npm run import           # writes public/bank.json only if content changed; appends reports/import-history.json

`public/bank.json` holds copyrighted source text and is git-ignored: keep this repo private and never publish it.
Data-quality report: `reports/import-report.md`. Exam rules and their verification status: `src/config/exam.ts`.
Syllabus and weights: `src/config/syllabus.ts`.

## Develop
    npm install
    npm run import
    npm run dev      # app
    npm test         # schema, validator and import tests
