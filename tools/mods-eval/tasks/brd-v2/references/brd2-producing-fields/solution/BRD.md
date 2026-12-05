# BRD: Producing assets and production per field

## Goal

For the planning round, the asset team wants to see which fields carry the production: per field, its producing
assets and what they produced over the last year of data, ranked, from Spotfire's assistant and as a chart in the
analysis. The other business units must be able to use it on their own analyses, where the register gives the status
as a short code; it must work there unchanged.

## What users will ask

- "Which fields carry our production?"
- "How many producing assets does each field have, and what do they produce?"

## Requirements

- **R1** For each field, the number of its producing assets.
- **R2** For each field, the production of its producing assets over the last 12 months of the data, and the average
  per producing asset.
- **R3** The fields ranked by that production, largest first, in the assistant's answer and on the chart.
- **R4** A bar chart of that production per field on a page of the analysis.
- **R5** Asking again refreshes that chart: no second chart or page.
- **R6** It works whether the register writes the status spelled out (*Producing*, *Shut-in*, *Under contract*) or as
  a short code (*P*, *SI*, *UC*), without changing the mod.
- **R7** It works on colleagues' analyses whose tables and columns are named differently, without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Producing asset | An asset whose status on the register is producing (*Producing*, or the code *P*). Shut-in assets and assets under contract to be sold don't count. | the user |
| Field | The field of each asset, as recorded in the asset register. | the user |
| Last 12 months | The 12 latest months present in the production table, not counted from today's date. | the user |
| Production of a field | The sum of the production volumes (boe) of its producing assets over those 12 months; a blank volume adds nothing. | the user / assumption A1 |
| Average per producing asset | The field's production over the 12 months divided by its number of producing assets. | the user |
| Ranking | By the field's production, largest first. | the user |
| Status codes | *P* producing, *SI* shut in, *UC* under contract (being sold). | the user |

## Out of scope

- Per-asset rankings, forecasts, the status history of an asset (the register's current status applies to all months).

## Assumptions and open questions

- **A1** A month whose volume is blank counts as no production.
- **A2** A producing asset with no production row in the window still counts as a producing asset of its field.
- **Q1** What does the average per producing asset divide by? (asked; answer: the number of producing assets.)
- **Q2** Which codes do the other units use? (asked; answer: P producing, SI shut in, UC under contract.)
