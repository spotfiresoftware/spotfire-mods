# BRD: Annual production decline per field

## Goal

The portfolio team wants to see which fields decline fastest: each field's production in the last year of data against
the year before, ranked, from Spotfire's assistant and as a chart in the analysis. Colleagues' production tables give
the month only as a month number; it must work on theirs too, unchanged.

## What users will ask

- "Which fields are declining fastest?"
- "Show me the annual decline per field."

## Requirements

- **R1** Each field's annual decline: its production in the last 12 months of the data compared with the 12 months
  before, in percent.
- **R2** The fields ranked by decline, steepest first, in the assistant's answer and on the chart.
- **R3** A bar chart of the decline per field on a page of the analysis.
- **R4** Asking again refreshes that chart: no second chart or page.
- **R5** It works whether the production table gives the month as a date or as a month number counted from the start
  of the data (1, 2, 3, …) with no date, without changing the mod.
- **R6** It works on colleagues' analyses whose tables and columns are named differently, without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Field | The field of each asset, as recorded in the asset register. | the user |
| Field production in a month | The sum of the production volumes (boe) of the field's assets in that month; a blank volume adds nothing. | assumption A1 |
| Last 12 months / the 12 months before | The 12 latest months present in the production table, and the 12 months before them (the same for every field). | the user / assumption A2 |
| Decline | 1 − (the field's production in the last 12 months ÷ its production in the 12 months before), in percent; negative is growth. | the user |
| Ranking | By decline, steepest (largest) first. | the user |

## Out of scope

- Per-asset declines, decline-curve fits, forecasts.

## Assumptions and open questions

- **A1** A month whose volume is blank counts as no production; a shut-in month's zero counts as zero.
- **A2** The windows are taken over the whole production table, not per field.
- **Q1** How is the decline measured? (asked; answer: the drop in percent, 1 minus the last 12 months' production
  divided by the 12 months before.)
