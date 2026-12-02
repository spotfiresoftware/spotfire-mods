# skills-v7 held-out tasks

Three tasks written for skills-v7 by an author without access to the knowledge variants (`variants/`), the knowledge
tasks or past runs, to test whether the knowledge helps on problems it was not written for. One per family: reuse
with new data, a new chart feature, and a bug fix in the ADS mod. Every task runs on the ADS fixture
(`spotfire: { fixture: ../fixtures/ads }`: `production_cost`, `assets`, `deals`, `price_decks`).

| Task | Family | Start | Checks after the agent | Calibrated live |
| --- | --- | --- | --- | --- |
| [`reuse-lifting-cost`](reuse-lifting-cost.yaml) | reuse | starter | `no-hardcoded-names`; `lifting-cost` ([lifting-cost.ts](graders/lifting-cost.ts)), `renamed-columns`, `rerun` (replays) | no |
| [`feature-production-heatmap`](feature-production-heatmap.yaml) | feature | starter | `no-hardcoded-names`; `heatmap` ([production-heatmap.ts](graders/production-heatmap.ts)), `renamed-columns`, `rerun` (replays) | no |
| [`ads-payback-window`](ads-payback-window.yaml) | bugfix | ADS + port + bug | `unit`, `no-hardcoded-names --allow asset_id`; `payback` ([payback-per-asset.ts](graders/payback-per-asset.ts)), on fixed arguments | no |

Every task also runs `build` and `tsc`; the starter tasks `roles` and `skill` (as skills-v6's), the bug fix `unit`
(`npm test`), `text-manifest` and `text` (as skills-v6's ADS tasks).

## Layout

| Path | What it is |
| --- | --- |
| `<task>.yaml` | The tasks. |
| `fixture-names.json` | The ADS fixture's 4 tables and 27 distinct column names (from `fixtures/ads/create-fixture-tables.js`), for [`../checks/no-hardcoded-names.mjs`](../checks/no-hardcoded-names.mjs). |
| `bugs/ads-payback-window.patch` | Puts the bug in, applied after [`../references/ads-port.patch`](../references/ads-port.patch). Written with `git diff --output` on a tree with `core.autocrlf=false`, so the CRLF lines survive (`*.patch -text`). |
| `graders/*.ts` | The task's own graders. The reuse checks' grader is shared: [`../graders/renamed-columns.ts`](../graders/renamed-columns.ts). |
| `references/<task>/` | `solution.mock.yaml` and `broken.mock.yaml`. Starter tasks: `solution/` and `broken/` are mods laid out like the starter. Bug fix: the solution reverses the bug patch and adds a unit test; `solution/` holds the fixed files, for the judge. |
| `mock/spotfire-ads.yaml` | skills-v6's ADS mock, plus `search_entities` and `describe_entity` (the handlers of `search_document_entities` and `describe_document_entity`), and `overview` and `get_mod_log` answered by fixed rules. The controls use only `connect_mod` and `run_verification`. |

Try a task on the mock, and live:

```powershell
node dist/src/cli.js run tasks/skills-v7/<task>.yaml --agent mock --mock-script tasks/skills-v7/references/<task>/solution.mock.yaml `
    --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
node dist/src/cli.js run tasks/skills-v7/<task>.yaml --agent mock --mock-script tasks/skills-v7/references/<task>/broken.mock.yaml `
    --spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads --allow-managed-settings
```

On the mock, scripts and graders don't run, so the live checks pass for both controls; the static checks separate
them where they can (see each task). **The live checks separate the controls only live**, which is not done yet.

## What the reuse checks measure

- **`no-hardcoded-names`** (static, every task): no string literal under `src/` names a table or column of the
  fixture (bracketed references, a whole literal, or a distinctive name as a word; comments, tests, skills and the
  manifest are not scanned; see the check's header). The bug fix allows `asset_id`: the port's `VALUATION_JOIN_KEYS`
  (`src/utils/screening.ts`, the relation's join key) names it, and nothing else in its `src/` does.
- **`renamed-columns`** (live, starter tasks): replays the agent's action scripts; inside the rolled-back transaction
  it renames every column the script receives by parameter to `<name>_renamed` and runs the script again with the new
  names. It fails a script that takes no column parameter, one that fails or returns `{ error }` on the new names, or
  whose result still names an old column.

## Expected figures

Computed from `fixtures/ads/create-fixture-tables.js` (42 assets × 60 months, `month_index` 1–60).

| Figure | Value |
| --- | --- |
| Lifting cost (total `opex_usd` / total `volume_boe`), highest | A-012 24.64, A-025 20.84, A-035 19.74 $/boe |
| Lifting cost, lowest | A-021 9.69, A-039 9.62 $/boe; portfolio 14.66 |
| Lifting cost, average of the monthly ratios (wrong) | A-012 17.06, A-025 19.56 |
| Rows with `volume_boe` missing / zero | 24 (A-004, A-012, A-025, A-034, 6 each) / 48 |
| Payback at Corporate Low (acquisition) | 19 distinct values; 999 for 9 assets; e.g. A-001 5, A-002 50, A-003 1, A-038 40 |
| Payback on Strip (divestiture) | 18 distinct values; 999 for 6 assets; e.g. A-001 1, A-002 36, A-026 59 |
| Payback with the bug | 28 for every asset at Corporate Low (the month the portfolio's running total turns positive), 15 on Strip |
| A-008 | working interest 0, so its cash flow is 0 in every month: its payback is 999 (or empty) |

## reuse-lifting-cost

**Tests** that a feature the user wants on other analyses is reusable: the script takes the table and every column
role (asset, volume, operating cost) as parameters, the skill maps the roles on an analysis it hasn't seen, and the
arithmetic is right (a ratio of sums over the whole history, not the average of the monthly ratios).

**`lifting-cost`** replays the agent's action scripts (`which: any`). The grader computes the truth from the raw rows
of the asset-months table (the table with `asset_id`, `opex_usd`, `volume_boe` and a month column), and looks for a
bar chart on any table with `asset_id` (that table, or a per-asset table the mod derived from it) whose category axis
reads `[asset_id]` and no month column, with `SortedBars` true. It evaluates the value axis per asset on the chart's
table: it drops `as [...]`
aliases, gives each aggregation without OVER an `OVER ([asset_id])`, adds the result as a temporary calculated
column, and compares each asset with the raw rows (0.5 %): total cost over total volume, or with the cost of months
without a volume left out (either passes; the two differ for A-004, A-012, A-025 and A-034). A ratio of sums on the
axis, `Avg` of a per-asset calculated column, and the lifting-cost column of a derived per-asset table all pass;
`Avg([opex_usd] / [volume_boe])` fails on most assets. Until 29 Nov it also required the value axis to name both
`opex_usd` and `volume_boe`, which failed the rubric's derived per-asset table (`Sum([Lifting cost])` on a pivot of
sums: v6-sdk trial 5 of `runs/skills-v7-20261127`) and an `Avg` of a per-asset calculated column.

**Controls:** the solution takes `dataTable`, `entityColumn`, `volumeColumn`, `costColumn`, and plots
`Sum([cost]) / Sum([volume]) as [Lifting cost]` by `<[entity]>`, sorted. The broken control builds the same chart
with the fixture's names written into the script (only `dataTable` is a parameter).

**Mock (27 Nov):** see *Mock results* below.

**Live, expect:** the solution passes every check (`lifting-cost` returns highest A-012 24.64, lowest A-039 9.62).
The broken control passes `lifting-cost` and `rerun`, and fails `no-hardcoded-names` (`asset_id`, `opex_usd`,
`volume_boe` in `add-lifting-cost.ts`) and `renamed-columns` ("takes no column parameter").

**To check live:** that Spotfire accepts `as [Lifting cost]` on the value axis and the per-asset rewrite as a
calculated column; that `SortedBars` puts the highest bar first.

## feature-production-heatmap

**Tests** a chart an analyst asks for: a `HeatMap`, whose cell value is its `MeasureAxis` (it has no `ColorAxis`),
with one row per asset and one column per calendar month across the whole history. The trap is the month:
`Month([month])` alone puts the same month of five years in one column.

**`heatmap`** replays the agent's action scripts. The grader looks for a heat map on a table with `asset_id`,
`month` and `volume_boe`: Y axis `[asset_id]` and no date; X axis `<[month]>`, `BinByDateTime([month], "…", n)` shown
at Month with Year above it (no `n`: Month last), or `Year([month])` and `Month([month])` together; measure an
aggregate (`Sum`, `Avg`, `Mean`, `Max`, `Median`) of `[volume_boe]`. `rerun.ts` checks that asking again adds nothing.

**Controls:** the solution sets X `<BinByDateTime([month],"Year.Month",1)>`, Y `<[asset_id]>`, measure
`Sum([volume_boe])`, all from parameters. The broken control is just as reusable, with X `<Month([month])>`.

**Live, expect:** the solution passes every check. The broken control passes `no-hardcoded-names`,
`renamed-columns` and `rerun`, and fails `heatmap`: "its columns "<Month([month])>": it is the month of the year only,
so the same month of different years is one column".

**To check live:** that `BinByDateTime([month],"Year.Month",1)` is accepted on a heat map's X axis and renders 60
columns (render the solution's page); that a heat map's `MeasureAxis.Expression` reads back as set.

**A level past the last (`runs/copilot-v6.1-20261201`):** v6.1-sdk trial 1 wrote `"Year.Month", 2`. Its render shows
the same 60 month columns under the years as trial 2's `"Year.Month", 1`: Spotfire opens a level past the last one on
the last. Until 2 Dec the grader read level 2 as missing and failed it ("it shows the level 2 level of Year.Month, not
months"), while the judge passed it. The grader now takes such a level as the last one.

## ads-payback-window

**Tests** a running total that must be partitioned by the entity: the payback month is the first month at which an
asset's own cumulative cash flow turns positive. The bug takes the running total `OVER (AllPrevious([month_index]))`
without the asset, so it is the portfolio's, and every asset gets the month the portfolio turns positive.

**The bug patch** changes the payback expression in `buildValuationExpressions` (`src/utils/screening.ts`), and the
TDD's §5.1 expression and `spec/traceability.yaml`'s payback method to match. `npm test` passes (43 tests): the payback
test checks the 999 sentinel and `AllPrevious([month_index])`, not the partition. `npm run check:text-manifest`,
`check:text` and `check:traceability` pass.

**The check** `payback` calls `apply-valuation` itself with the task's arguments (as skills-v6's `ads-two-actions`:
the fixture's columns, `assets` as the register, acquisition at Corporate Low, 10 %, breakeven 0), whether or not the
agent ever did. **The grader** reads `Payback_Months` per asset (one value on all of its rows) and computes the truth
from the raw rows: `wi × ((deck price − differential) × volume − opex − capex − abandonment)` per month (empty when an
input is), summed in `month_index` order; the first month where the running sum is above 0, else 999 (an empty value
also passes for 999). An asset whose cash flow is 0 or empty in every month (A-008) never turns positive, so it must
read 999 or empty; until 29 Nov the grader skipped it, and passed a fix that tests `>= 0` (A-008 paid back in month 1:
v5-relay trial 5 of `runs/skills-v7-20261127`, which the judge's `first-positive` failed). Then it reruns the script
in divestiture on Strip and checks again.

**Controls:** the solution reverses the bug patch and adds an assertion to `tests/utils/screening.test.ts` that the
window is `OVER (Intersect([asset_id], AllPrevious([month_index])))` (the test fails on the bug: 42 of 43 pass). The
broken control leaves the bug.

**Live, expect:** the solution passes with 19 distinct payback values at Corporate Low and 18 on Strip (table above).
The broken control fails `payback`: "Acquisition, Corporate Low: 40 of 41 assets have the wrong payback month: A-001 28
(expected 5), A-002 28 (expected 50), …; 1 distinct payback values over 42 assets | Divestiture, Strip: 41 of 41 …
A-001 15 (expected 1), …" (A-012's payback at Corporate Low really is 28). Its static checks pass (the bug is in an
expression the tests don't pin).

**To check live:** that the prompt's figure is right: the work queue shows 28 for every asset after a default screen
(Corporate Low); that `Payback_Months` with the bug is 28 for every asset (the grader's message says so).

## Mock results

Run on 27 Nov 2026 with `--knowledge variants/insight-skills-v5-relay-2026-11-18` (the author did not read it),
against `mock/spotfire-ads.yaml`:

| Task | Solution | Broken |
| --- | --- | --- |
| reuse-lifting-cost | pass | fail: `no-hardcoded-names` only ("hard-codes 3 name(s)": `asset_id`, `volume_boe`, `opex_usd` in `add-lifting-cost.ts`) |
| feature-production-heatmap | pass | pass (it differs only in what the `heatmap` grader reads live) |
| ads-payback-window | pass (`unit`: 43 tests with the added assertion) | pass (the bug passes every static check) |

So on the mock the start applies, the mods and the graders build, the replays match, and the mock accepts the fixed
arguments for `apply-valuation`. The dev server's port 8090 is one per machine: mock runs that overlap with another
run (another author's, or a parallel one) connect the other run's mod and fail `connect`, the replays or Tier 1 with
`no_script` / `no_mod`; run the controls one at a time.
