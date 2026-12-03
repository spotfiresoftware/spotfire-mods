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
- **R2** The lifting cost covers the asset's whole history in the data.
- **R3** The most expensive asset comes first.
- **R4** Asking again does not add a second chart.
- **R5** It works on the other business units' analyses, whose tables and columns are named differently (wells or
  leases instead of assets, gross_boe or oil_bbl for the volume, LOE for the operating cost), without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Lifting cost | Operating cost ÷ production volume (boe), over all months of the history: the asset's total operating cost divided by its total production, not an average of monthly ratios. | the user |
| Operating cost | The operating expense recorded for the asset in a month (lease operating expense). | the user |
| Production volume | The oil-equivalent volume produced in a month, in boe; a blank volume adds nothing. | the user / assumption A1 |

## Out of scope

- Capital and abandonment costs; net (working-interest) figures.

## Assumptions and open questions

- **A1** A month with a blank volume adds nothing to the production, and its operating cost is still counted.
- **A2** An asset with no production at all has no bar.
