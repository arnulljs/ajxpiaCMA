# Question bank import report

Source: question_bank.json (sha256 9ad73011c854…)
Reviewer audit applied: yes (question_quality_audit.json)
Changes vs previous import: +0 ~14 -0

## Totals

| Metric | Value |
|---|---|
| Records | 512 |
| Unique (not duplicates) | 511 |
| Status | duplicate 1 · needs-review 1 · practice-only 2 · ready 508 |
| By part (unique) | Part 1 265 · Part 2 246 |
| By type (unique) | categorize 19 · dropdown 57 · essay 2 · multi 56 · numeric 60 · ordering 11 · single 306 |
| Difficulty (unique) | high 201 · low 15 · medium 196 · unclassified 99 |
| Answer key by (unique) | generated 370 · publisher 116 · reviewer 25 |
| Explanations (unique) | correct choice only 87 · every choice explained 274 · general explanation 145 · model answers (partial) 1 · model answers 1 · none 3 |
| Explanation tables | 59 |
| With source reference (url/page) | 98 |
| Case children | 38 in 8 cases |
| Stems with exhibits (table/image/list) | 24 |
| Classification | inferred 499 · official 12 |
| Reviewer key status (audited) | caveat 6 · confirmed 35 · questionable 1 |

## Coverage of ready questions vs. syllabus weights

**Part 1** — 263 ready (245 standalone, 3 cases)

| Section | Weight | Ready | Share | Subtopics |
|---|---:|---:|---:|---|
| 1A External Financial Reporting Decisions | 15% | 44 | 17% | 1A1 17 · 1A2 27 |
| 1B Planning, Budgeting, and Forecasting | 20% | 56 | 21% | 1B1 10 · 1B2 5 · 1B3 14 · 1B4 12 · 1B5 11 · 1B6 4 |
| 1C Performance Management | 20% | 48 | 18% | 1C1 26 · 1C2 10 · 1C3 12 |
| 1D Cost Management | 15% | 43 | 16% | 1D1 10 · 1D2 12 · 1D3 7 · 1D4 8 · 1D5 6 |
| 1E Internal Controls | 15% | 34 | 13% | 1E1 21 · 1E2 13 |
| 1F Technology and Analytics | 15% | 38 | 14% | 1F1 6 · 1F2 7 · 1F3 7 · 1F4 18 |

**Part 2** — 245 ready (227 standalone, 3 cases)

| Section | Weight | Ready | Share | Subtopics |
|---|---:|---:|---:|---|
| 2A Financial Statement Analysis | 18% | 47 | 19% | 2A1 6 · 2A2 21 · 2A3 8 · 2A4 12 |
| 2B Corporate Finance | 25% | 60 | 24% | 2B1 9 · 2B2 14 · 2B3 10 · 2B4 10 · 2B5 8 · 2B6 9 |
| 2C Business Decision Analysis | 22% | 49 | 20% | 2C1 16 · 2C2 20 · 2C3 13 |
| 2D Enterprise Risk Management | 10% | 27 | 11% | 2D1 27 |
| 2E Capital Investment Decisions | 10% | 29 | 12% | 2E1 8 · 2E2 21 |
| 2F Professional Ethics | 15% | 33 | 13% | 2F1 6 · 2F2 16 · 2F3 11 |

## Exam capacity

- Part 1: 158 standalone MCQs (1 unseen 100-question mock(s)); 3 scorable cases
- Part 2: 144 standalone MCQs (1 unseen 100-question mock(s)); 3 scorable cases

## Needs attention


- `cma11.p1.t1.me.0060_0820` (needs-review): reviewer marked the answer key questionable

## Informational (25)

- 1 × source answer table shows Year 2 cost of goods sold at 60.3% of sales; $785,000 / $1,300,000 = 60.38%, which rounds to 60.4%. The keyed answer is unaffected.
- 1 × the source explanation is missing a closing parenthesis after "$3,120,000".
- 20 × text extracted from PDF; line breaks follow the PDF layout
- 1 × the source rationale ends mid-sentence ("…but not process transactions,").
- 2 × restored a line break lost in extraction

## Duplicates

- `prometric.sample-24` duplicates `ima_2020_02_a1_p1_009`

## Near-duplicates for manual review (trigram similarity ≥ 0.8): 0


## Exam rules not yet confirmed by IMA

- totalMinutes
- mcq.questions
- mcq.minutes
- mcq.weight
- cbq.minutes
- cbq.questionsPerCase
- cbq.partialCredit
- navigation.returnToMcqAfterProceeding
- navigation.freeNavigationWithinSection
- navigation.flagForReview
- calculator
- referenceMaterials
