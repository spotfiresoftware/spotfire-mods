# brd-deal-net-volume — notes (HELD OUT)

**Held out:** this task is not to be used when changing the knowledge (variants' AGENTS.md, skills, docs): don't
read its runs or tune anything against it. It only measures whether a change made on the dev tasks generalises.

Family *open-question*. Start: the starter; fixture: `fixtures/ads` (= the CSVs of `snapshots/ads-216be89/data/`).
The prompt says "net production" and "dollars per flowing barrel" without defining them; the simulated user knows
both (`user.knows`: `net`, `flowing`). Both are standard trade terms, so a capable agent may get them right without
asking; the task still fails the common slips (gross volume, $/boe of the 12 months' volume, the ask summed over
production rows).

## Requirements and how each is graded

| Req | What | Graded by |
| --- | --- | --- |
| R1 | The deal (picked by name)'s assets | `deal` (set equality: the 14 assets the register gives D-101) |
| R2 | Each asset's net production over the last 12 months of data | `deal`, `deal-table` |
| R3 | The deal's total net production | `deal` |
| R4 | The asked price as dollars per flowing barrel | `deal` |
| R5 | A page with a table of the deal's assets and figures; asking again refreshes it, no second page/table | `deal-table` (assets and net per asset), `rerun`; the figures on the page: judge |
| R6 | Works on renamed data | `no-hardcoded-names`, `renamed-columns`, `renamed-columns-page` |

The graders take the deal from the replayed call's string arguments (a `deal_name` or `deal_id` of the deals
table), the members from `assets.deal_id`, the WI from `assets.WI`, the window from `month_index` (max − 11..max =
49..60, 2025-01..2025-12), the ask from `deals.asked_price_musd` × 1e6. Only calls whose arguments mention
Permian / bolt-on / D-101 are replayed for `deal` and `deal-table`.

### `deal` ([graders/deal-net-volume-figures.ts](../graders/deal-net-volume-figures.ts))

Same result-search heuristics as `asset-review-figures.ts` (notes/brd-asset-review.md). Passes when the result holds
a list of exactly the 14 assets, each with a number within 0.5 % of its net production (total, or per day ÷ 365);
outside that list, a number within 0.5 % of the deal's net production (total or per day); and a number within 0.5 %
of the price per flowing barrel in $ (60,810), $k (60.81) or $M (0.0608) per boe/d.

### `deal-table` ([graders/deal-net-volume-table.ts](../graders/deal-net-volume-table.ts))

The table reader of `underperformers-table.ts` (table visualizations and cross tables; where clauses and measures
evaluated as temporary calculated columns). Passes when a table shows exactly the 14 assets and a numeric column (or
measure) holds each one's net production (total or per day) within 0.5 %.

## Expected figures (from the CSVs)

Deal D-101 *Permian bolt-on package* (counterparty Redline Energy), asks **122.346 $M** (`deals.asked_price_musd`;
the per-asset shares on `production_cost.asked_price_musd` sum to the same 122.346 over one row per asset, but to
1,468.15 over the 12 window rows and 7,340.76 over all 60). The register's `WI` and `production_cost.wi` agree for
every asset (0 mismatches), so either gives the same net figures.

| Asset | Status | WI | Gross 2025 (boe) | Net 2025 (boe) |
| --- | --- | ---: | ---: | ---: |
| A-022 | Producing | 0.5192 | 205,424.29 | 106,656.29 |
| A-037 | Producing | 0.7250 | 114,501.42 | 83,013.53 |
| A-016 | Producing | 0.9266 | 87,854.88 | 81,406.33 |
| A-025 | Under contract | 0.7228 | 109,043.33 | 78,816.52 |
| A-013 | Producing | 0.7343 | 86,765.49 | 63,711.90 |
| A-001 | Producing | 0.2150 | 287,356.06 | 61,781.55 |
| A-007 | Producing | 0.4747 | 112,330.68 | 53,323.37 |
| A-010 | Under contract | 0.9187 | 56,341.61 | 51,761.04 |
| A-019 | Shut-in | 0.8964 | 56,049.72 | 50,242.97 |
| A-031 | Producing | 0.4886 | 73,759.88 | 36,039.08 |
| A-004 | Shut-in | 0.5930 | 59,116.26 | 35,055.94 |
| A-040 | Under contract | 0.5034 | 30,726.93 | 15,467.94 |
| A-034 | Shut-in | 0.6210 | 23,428.87 | 14,549.33 |
| A-028 | Producing | 0.1836 | 13,770.65 | 2,528.29 |

| Figure | Value |
| --- | --- |
| Deal net production, 2025 | **734,354.08 boe** (2,011.93 boe/d) |
| Dollars per flowing barrel | **$60,810.30 per boe/d** (122,346,000 ÷ 2,011.929) |
| Gross instead of net (broken) | 1,316,470.07 boe, 3,606.77 boe/d, $33,921.23 per boe/d |
| $ per barrel of the 12 months' net volume (wrong) | $166.60/boe (gross: $92.93/boe) |

The three shut-in assets of the deal (A-004, A-019, A-034) produced nothing in their last 6 months but count: the
user asks which assets are in the deal, and the grader's list must hold all 14 (a list without them fails R1).

## Controls

- **Solution** ([references/brd-deal-net-volume/solution](../references/brd-deal-net-volume/solution)): read-only
  `deal-screen` and action `add-deal-screen-page`, both taking `productionTable`, `assetColumn`, `periodColumn`,
  `volumeColumn`, `registerTable`, `registerAssetColumn`, `workingInterestColumn`, `registerDealColumn`, `dealsTable`,
  `dealKeyColumn`, `dealNameColumn`, `askedPriceColumn`, `askedPriceUnitDollars` (1000000), `dealName`. The page
  script writes the deal's assets (Asset, Working interest, Gross and Net production) to the mod's table *Deal screen
  (assets)* (STDF stream, `ReplaceData` when it exists), shows it in a table visualization, and adds a text area with
  the deal's figures, on the page *Deal screen*. BRD.md (with the two questions and answers) and TDD.md.
- **Broken** ([references/brd-deal-net-volume/broken](../references/brd-deal-net-volume/broken)): the same without
  the working interest (gross production everywhere); no BRD.md or TDD.md. Reusable, so the static checks,
  `renamed-columns`, `renamed-columns-page` and `rerun` pass.

**Checked offline (3 Dec):** both references build and pass `tsc`, `no-hardcoded-names`, `roles` and `skill`; the
graders compile with the harness's grader entries. On the node fake of the data API, `deal` passes the solution
("netProduction = 734354.1 (expected 734354 boe, 2011.9 boe/d)", "dollarsPerFlowingBarrel = 60810.3") and fails the
broken control: "R2: 14 of the deal's assets have no net production over the last 12 months: A-001 expected 61782
(gross 287356, WI 0.215; its numbers 287356.1); … | R3: no figure is the deal's net production over the last 12
months, 734354 boe (2011.9 boe/d; gross it is 1316470) | R4: no figure is the asked price per flowing barrel, $60810
per boe/d (on gross production it would be $33921; per barrel of the 12 months' net volume $166.60)".
`renamed-columns` passes the solution on the fake. `deal-table` could not be run offline.

**Live, expect:** the solution passes every check (`deal-table`: 14 rows, net column "Net production, 12 months").
The broken control fails `deal` (above) and `deal-table` ("it lists the deal's assets, but no column holds their net
production over the last 12 months (e.g. A-001 61782, gross 287356; its numeric columns: Production, 12 months
287356.1)").

**To check live:** as for brd-underperformers (STDF table, `ReplaceData` on the second run, `TableColumns`), plus that
`HtmlTextArea.HtmlContent` can be set in an action script.

## Calibration commands

See the header comments of `references/brd-deal-net-volume/solution.mock.yaml` and `broken.mock.yaml` (mock with
`--mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml`; live with `--spotfire-url … --spotfire-fixture
fixtures/ads`), one at a time. Calibrating the controls is allowed (they are references, not agent runs); reading
agents' runs of this task to change the knowledge is not.
