# BRD: Deal screen by net production

## Goal

When the team screens a deal, it compares what the counterparty asks with the production we would actually own. With
this, anyone (and other teams, on their own analyses) asks Spotfire's assistant about a deal by its name and gets the
figures and a page to look at.

## What users will ask

- "Screen the Permian bolt-on package."
- "What's the net production of that deal over the last year?"
- "What are they asking per flowing barrel?"

## Requirements

- **R1** For a deal picked by its name, list its assets.
- **R2** For each asset, its net production over the last 12 months of data.
- **R3** The deal's total net production over those 12 months.
- **R4** The asked price compared with it, as dollars per flowing barrel.
- **R5** A page with a table of the deal's assets and the deal's figures; asking again refreshes it without adding a
  second page or table.
- **R6** It works on other teams' analyses whose tables and columns are named differently, without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Deal's assets | The assets the asset register assigns to the deal. | the analysis; A1 |
| Net production | The asset's production times our working interest in it (the WI on the asset register). | the user (Q1) |
| Last 12 months of data | The 12 latest months in the production data, whatever today's date. | the user; A2 |
| Asked price | The price the counterparty asks for the whole deal, from the deals table. | the analysis; A3 |
| Dollars per flowing barrel | Asked price ÷ (deal's net production over the 12 months ÷ 365): dollars per boe/d of net production. | the user (Q2) |

## Out of scope

- Valuation (NPV, prices, costs) of the deal.
- Deals not picked by name.

## Assumptions and open questions

- **A1** Every asset the register assigns to the deal counts, whatever its status (a shut-in asset adds its last 12
  months' production, which may be little).
- **A2** The months are taken from the data, not the calendar.
- **A3** The asked price is the deals table's figure for the whole deal, not the per-asset shares on the production
  rows; its unit (millions of dollars in the open analysis) is told to the scripts.
- **Q1** What is net production? (asked 3 Dec; answer: production times our WI from the register)
- **Q2** What is dollars per flowing barrel? (asked 3 Dec; answer: asked price over the 12 months' average net
  production per day, net volume ÷ 365)
