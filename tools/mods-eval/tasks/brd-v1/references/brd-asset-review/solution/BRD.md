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
- **R3** The portfolio's lifting cost over the same 12 months, the way finance reports it: net to our working interest,
  over the producing assets only (see the definitions).
- **R4** The shut-in assets are listed on their own, not in the ranking.
- **R5** A page with the ranking as a bar chart; asking again refreshes it, without a second page or chart.
- **R6** It works on colleagues' analyses whose tables and columns are named differently, without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Lifting cost | Operating cost divided by production volume, per barrel of oil equivalent, over the period: total operating cost over total production (months with more production weigh more), not an average of monthly ratios. | the user |
| Last 12 months of data | The 12 latest months that have data, whatever today's date; it moves when new months arrive. | the user; A1 |
| Production | The oil-equivalent volume produced over the 12 months. | the user |
| Shut-in asset | An asset whose status in the asset register is shut-in. | the user |
| Portfolio lifting cost | The way finance reports it: net to our share. Each asset's operating cost and production over the same 12 months are multiplied by our working interest in it; the portfolio figure is the total net operating cost over the total net production of the producing assets only. Shut-in assets and assets under contract (being sold) are left out. | the user (Q1) |
| Working interest | Our share of an asset, as recorded on the asset register (a fraction, e.g. 0.215 for 21.5 %). | the user (Q1) |
| Producing asset | An asset whose status in the asset register is producing. | the user (Q1) |

## Out of scope

- Capital and abandonment costs (lifting cost is operating cost only).
- Months before the last 12, and comparisons between periods.

## Assumptions and open questions

- **A1** "The last 12 months of data" is taken from the data, not from the calendar: the 12 latest months in the
  production table.
- **A2** An asset that is not shut in but produced nothing in the 12 months has no lifting cost; it is reported on its
  own. If it is producing, its net operating cost still counts in the portfolio figure.
- **A5** A producing asset without a working interest on the register is left out of the portfolio figure and
  reported.
- **A3** An asset with production but no row in the register counts as not shut in (it is ranked) and as not producing
  (the portfolio figure leaves it out), and is reported.
- **A4** The ranking holds every asset that is not shut in, the assets under contract included, with gross figures
  (100 % of each asset): only the portfolio figure follows finance's rule (net, producing assets only).
- **Q1** How does finance report the portfolio's lifting cost? (asked; answer: net to our share: each asset's operating
  cost and production times our working interest in it, the WI on the asset register, over the producing assets
  only: shut-in assets and assets under contract, being sold, are left out, over the same 12 months.)
