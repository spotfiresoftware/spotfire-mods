# BRD: Field margin for the budget review

## Goal

Ahead of the budget review, the asset team wants to compare the fields on margin over the last year of data, from
Spotfire's assistant and as a table in the analysis, valued the way the budget is: at the budget price. Colleagues in
the other regions must be able to use it on their own analyses unchanged.

## What users will ask

- "How do our fields compare on margin?"
- "Which field has the best margin?"

## Requirements

- **R1** For each field, its revenue, operating cost and margin over the last 12 months of the data.
- **R2** The fields ranked by margin, best first, in the assistant's answer and in the table.
- **R3** A table of those figures on a page of the analysis.
- **R4** Asking again (e.g. after the next month's data comes in) updates that table: no second table or page.
- **R5** It works on colleagues' analyses whose tables and columns are named differently, without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Margin | Revenue minus operating cost over the 12 months, as a percentage of revenue. | the user |
| Revenue | Valued at the budget price: each month's volume times that month's Corporate Low deck oil price, as it is; the differential is not taken off. | the user |
| Operating cost | The month's operating cost (lease operating expense); capital and abandonment costs are not part of it. | assumption A1 |
| Field | The field of each asset, as recorded in the asset register; a field's figures are sums over its assets. | the user |
| Last 12 months | The 12 latest months present in the production table, not counted from today's date. | the user |
| Ranking | By margin percentage, best (largest) first. | the user |

## Out of scope

- Per-asset margins, capital or abandonment in the margin, other price decks, forecasts.

## Assumptions and open questions

- **A1** Operating cost is the operating cost column only (the budget review looks at capital separately).
- **A2** A blank volume or cost counts as zero; a month with a volume but no price is counted and reported.
- **Q1** What is the margin: dollars, dollars per barrel, or a percentage? (asked; answer: revenue minus operating
  cost as a percentage of revenue.)
- **Q2** Which price values the revenue? (asked; answer: the budget price, the Corporate Low deck, without taking off
  the differential.)
