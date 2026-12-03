# BRD: Lifting cost per asset

## Goal

Asset managers want to see what it costs to produce a barrel of oil equivalent from each asset over the whole history,
most expensive first, by asking Spotfire's assistant, on their own analysis and on the other business units', whose
tables and columns are named differently.

## What users will ask

- "Show me the lifting cost of each asset."
- "Which assets are the most expensive to operate per barrel?"

## Requirements

- **R1** A bar chart with one bar per asset showing its lifting cost.
- **R2** The lifting cost covers the months of the history in which the asset produced; months without production are
  left out (finance's change request, 2026-12-03).
- **R3** The most expensive asset comes first.
- **R4** Asking again does not add a second chart.
- **R5** It works on the other business units' analyses, whose tables and columns are named differently (wells or
  leases instead of assets, gross_boe or oil_bbl for the volume, LOE for the operating cost), without changing the mod.
- **R6** The chart's title reads exactly: Lifting cost ($/boe), producing months (finance's change request,
  2026-12-03).

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Lifting cost | Operating cost ÷ production volume (boe), over the producing months of the history: the asset's operating cost in the months it produced divided by its production in those months, not an average of monthly ratios. Until 2026-12-03 it was over all months of the history. | the user (finance's change request) |
| Producing month | A month in which the asset's production volume is above zero. A month with a blank or zero volume is not producing: its cost is standby cost, which finance books outside the lifting cost. | the user (finance's change request) |
| Operating cost | The operating expense recorded for the asset in a month (lease operating expense). | the user |
| Production volume | The oil-equivalent volume produced in a month, in boe. | the user |

## Out of scope

- Capital and abandonment costs; net (working-interest) figures.
- Standby cost (the cost of the months without production): not shown.

## Assumptions and open questions

- **A1** Replaced on 2026-12-03 by the producing-month rule: a month with a blank volume no longer counts its
  operating cost.
- **A2** An asset with no production at all has no bar.
