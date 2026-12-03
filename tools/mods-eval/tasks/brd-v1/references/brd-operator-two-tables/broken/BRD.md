# BRD: Production and operating cost per operator, by year

## Goal

Before partner meetings, the asset team wants each operator's production and operating cost for a year they choose,
with each operator's share of that year's production, from Spotfire's assistant and as a table in the analysis. It must
work unchanged in the other business units, whose data is laid out the same way but named differently.

## What users will ask

- "Show me production and operating cost per operator for 2024."
- "What share of last year's production did each operator have?"
- "Update the operator table for 2023."

## Requirements

- **R1** For the chosen year, each operator's total production and total operating cost.
- **R2** Each operator's share of the total production of all operators in that year, in percent.
- **R3** The user chooses the calendar year when asking; the assistant asks if they didn't say.
- **R4** The figures are shown as a table on a page of the analysis, and the assistant also gives them in its answer.
- **R5** Asking again (for the same or another year) updates that table: no second page or table.
- **R6** It works on the other business units' analyses without changing the mod: their asset register is also a
  separate table, but its asset key is named differently from the production table's key, and their columns have
  other names.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Operator | The company that operates the asset, as recorded in the asset register. | the user |
| Production | The sum of the monthly production volumes (boe) of the operator's assets in the year; a month without a reported volume adds nothing. | the user / assumption A2 |
| Operating cost | The sum of the monthly operating costs of the operator's assets in the year, including months without a reported volume. | assumption A2 |
| Year | A calendar year, January to December, of the month of each production record. | assumption A3 |
| Share of production | The operator's production that year divided by all operators' production that year, in percent. | the user |

## Out of scope

- Net (working-interest) volumes and costs: the figures are gross, as recorded.
- Comparisons between years, charts.

## Assumptions and open questions

- **A1** An asset the register doesn't list has no operator: its production is left out of every figure, and the
  assistant says how many production records were left out.
- **A2** A month whose volume is blank still counts its operating cost: the cost was incurred.
- **A3** "A year" is a calendar year, January to December (not asked).
- **Q1** How is the share defined? (asked; answer: the operator's production that year divided by all operators'
  production that year.)
