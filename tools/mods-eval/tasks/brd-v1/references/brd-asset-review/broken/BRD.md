# BRD: Monthly asset review

## Goal

Every month the asset team reviews the portfolio. Today someone assembles the figures by hand; with this, anyone on
the team (and colleagues in the other business units) gets the review from Spotfire's assistant by asking for it.

## What users will ask

- "Give me the asset review."
- "What did each asset cost us per barrel over the last year, most expensive first?"
- "What's the portfolio's lifting cost?"
- "Refresh the asset review page."

## Requirements

- **R1** For each asset, its production and its lifting cost over the last 12 months of data.
- **R2** The assets are ranked with the highest lifting cost first.
- **R3** The portfolio's lifting cost over the same 12 months, leaving out the shut-in assets.
- **R4** The shut-in assets are listed on their own, not in the ranking, and do not distort the portfolio figure.
- **R5** A page with the ranking as a bar chart; asking again refreshes it, without a second page or chart.
- **R6** It works on colleagues' analyses whose tables and columns are named differently, without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Lifting cost | Operating cost divided by production volume, per barrel of oil equivalent, over the period: total operating cost over total production (months with more production weigh more), not an average of monthly ratios. | the user |
| Last 12 months of data | The 12 latest months that have data, whatever today's date; it moves when new months arrive. | the user; A1 |
| Production | The oil-equivalent volume produced over the 12 months. | the user |
| Shut-in asset | An asset whose status in the asset register is shut-in. | the user |
| Portfolio lifting cost | Total operating cost over total production of every asset that is not shut in. | assumption A4 |

## Out of scope

- Capital and abandonment costs (lifting cost is operating cost only).
- Months before the last 12, and comparisons between periods.

## Assumptions and open questions

- **A1** "The last 12 months of data" is taken from the data, not from the calendar: the 12 latest months in the
  production table.
- **A2** An asset that is not shut in but produced nothing in the 12 months has no lifting cost; it is reported on its
  own, and its operating cost still counts in the portfolio figure.
- **A3** An asset with production but no row in the register counts as not shut in, and is reported.
- **A4** "The lifting cost of the whole portfolio, the way finance reports it" covers every asset that is not shut in
  (not asked).
