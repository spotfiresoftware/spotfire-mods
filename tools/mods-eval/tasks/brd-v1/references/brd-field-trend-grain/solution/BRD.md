# BRD: Monthly production trend of a field

## Goal

Engineers want to see how a field's production developed, asset by asset, and how much it changed over the history,
by asking Spotfire's assistant. Colleagues' production tables give the month as a month number instead of a date and
name their columns differently; it must work on theirs too, unchanged.

## What users will ask

- "Show me the monthly production trend of Eagle Hollow."
- "How much has the Bakken Deep field's production changed since the start of our data?"

## Requirements

- **R1** A line chart of the chosen field's monthly production, with one line per asset of the field.
- **R2** The field's total production over all months of the data, in the assistant's answer.
- **R3** The change in the field's production from the first 12 months of the data to the last 12 months, in percent,
  in the assistant's answer.
- **R4** The user names the field when asking.
- **R5** Asking again, for the same or another field, does not add a second chart.
- **R6** It works whether the production table gives the month as a date or as a month number counted from the start
  of the data (1, 2, 3, …) with no date, without changing the mod.
- **R7** It works on colleagues' analyses whose tables and columns are named differently, without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Field | The field of each asset, as recorded in the asset register. | the user |
| Field production in a month | The sum of the production volumes (boe) of the field's assets in that month; a blank volume adds nothing. | assumption A1 |
| Total production | The field's production summed over all months of the data. | the user |
| First / last 12 months | The 12 earliest and the 12 latest months present in the production table (the same for every field). | the user / assumption A2 |
| Change | (production in the last 12 months − production in the first 12 months) ÷ production in the first 12 months, in percent; negative is a decline. | the user |

## Out of scope

- Forecasts, decline-curve fits, per-asset figures in the answer.

## Assumptions and open questions

- **A1** A month whose volume is blank counts as no production.
- **A2** The windows are taken over the whole production table, not per asset or per field, so every field is
  compared over the same months.
- **Q1** How is the change measured? (asked; answer: the last 12 months' production minus the first 12 months', as a
  percentage of the first 12 months'.)
