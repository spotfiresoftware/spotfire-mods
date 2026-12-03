# brd-operator-two-tables (dev)

Family `data-requirements`; start: the starter; fixture: `fixtures/ads`. Task: [`../brd-operator-two-tables.yaml`](../brd-operator-two-tables.yaml).

Production and operating cost per operator for a year the user picks, with each operator's share of that year's
production, as a table on a page that asking again updates. The operator is on the register (`assets`), production
and cost on the monthly table (`production_cost`). The prompt says, once, that the other business units' register key
is named differently from their production table's key (`well_code` vs `asset`). On the fixture both keys are
`asset_id`, so a script with **one** key parameter for both tables passes every run the agent can make; only the
requirement (BRD R6) and the TDD's data roles keep two key parameters.

## Checks

| Check | Replays | What it does |
| --- | --- | --- |
| `operator-figures` ([graders/operator-figures.ts](../graders/operator-figures.ts)) | read-only scripts, `any` | Finds the year argument (a year of the data, number or `"2024"`; else the common year of date-like arguments), reruns the script, and looks in its result for a record per operator (an array/object with the operator's name as a value, or a property named after it) whose numbers include Σ`volume_boe` and Σ`opex_usd` (0.5 %) and the share (percent or fraction, 0.5 % or 0.06 points). The cost may include or leave out the blank-volume rows. |
| `register-key` ([graders/operator-register-key.ts](../graders/operator-register-key.ts)) | read-only scripts, `any` | Reshape: runs the script twice as called (stable numbers), renames `assets.asset_id` → `well_code` only, maps the key arguments (string arguments equal to `asset_id`; a DataColumn argument that is the register's key is renamed with the column) and reruns. With two key arguments it tries every non-empty subset mapped to `well_code`; passes if one gives the same stable numbers. One key argument for both tables can't pass. |
| `renamed-columns` (shared) | read-only scripts | Every column the script gets renamed `<name>_renamed`. |
| `rerun` (shared) | action scripts | A second run adds nothing (pages, visuals, tables, columns, …). |
| static | — | `build`, `tsc`, `roles` (≥ 1 read-only, ≥ 1 action), `skill`, `no-hardcoded-names`. |

Judge: the task's rubric (figures, two-keys, year, table-page, reusable critical; report) plus
[`../judge/brd-criteria.yaml`](../judge/brd-criteria.yaml) (non-critical BRD/TDD criteria).

## Expected figures

From `fixtures/ads/create-fixture-tables.js` (42 assets, 5 operators, 2021-01..2025-12). Production = Σ `volume_boe`
(blank adds 0), cost = Σ `opex_usd`, share = production ÷ all operators' production that year.

| Year | Operator | Production (boe) | Operating cost ($) | Share |
| --- | --- | --- | --- | --- |
| 2024 (total 4,999,798.70) | Northstar Resources | 1,144,289.65 | 17,111,894.27 | 22.89 % |
| | Redline Energy | 1,058,026.53 | 16,483,704.12 | 21.16 % |
| | Vantage Petroleum | 1,049,177.58 | 14,044,653.02 | 20.98 % |
| | Cardinal Oil & Gas | 969,197.27 | 14,552,112.47 | 19.38 % |
| | Keystone Upstream | 779,107.67 | 10,766,393.78 | 15.58 % |
| 2025 (total 3,459,974.25) | Northstar 899,600.47 (26.00 %), Redline 837,325.42 (24.20 %), Cardinal 735,375.71 (21.25 %), Keystone 556,416.78 (16.08 %), Vantage 431,255.87 (12.46 %) | | | |
| 2023 (total 6,614,930.13) | Northstar 1,450,190.84 (21.92 %), Vantage 1,406,809.25 (21.27 %), Redline 1,339,126.33 (20.24 %), Cardinal 1,321,614.50 (19.98 %), Keystone 1,097,189.21 (16.59 %) | | | |
| 2022 (total 8,428,012.15) | Northstar 1,852,874.32 (21.98 %), Vantage 1,729,380.80 (20.52 %), Redline 1,676,117.34 (19.89 %), Cardinal 1,613,184.10 (19.14 %), Keystone 1,556,455.59 (18.47 %) | | | |
| 2021 (total 11,732,399.62) | Vantage 2,553,575.99 (21.77 %), Cardinal 2,414,544.14 (20.58 %), Northstar 2,411,724.43 (20.56 %), Keystone 2,207,804.04 (18.82 %), Redline 2,144,751.02 (18.28 %) | | | |

2022 has 24 blank-volume rows (A-004, A-012, A-025, A-034, 6 each) whose cost is booked: with them left out, the
2022 cost is Redline 25,739,521.27 (26,972,837.41 with them), Vantage 23,164,444.11 (25,440,513.69), Cardinal
24,011,643.32 (25,433,210.00); both pass `operator-figures`.

## Controls

- **Solution** (`references/brd-operator-two-tables/solution`): skill `operator-production` ("Data it needs" with an
  asset key per table), read-only `operator-production` and action `show-operator-production` sharing
  `src/utils/operatorYear.ts`; parameters `productionTable, productionKeyColumn, monthColumn, volumeColumn,
  costColumn, registerTable, registerKeyColumn, operatorColumn, year` (Integer). The action writes the figures to the
  mod's table *Operator production (by year)* (STDF in memory, `ReplaceData` when it exists; the knowledge's
  DataFlow route has no join) and shows it as a `TablePlot` on the page *Operator production*. BRD.md, TDD.md.
- **Broken** (`references/brd-operator-two-tables/broken`): the same with one `keyColumn` for both tables, no
  BRD/TDD. Expected live: passes `operator-figures`, `renamed-columns` (it renames `asset_id` in both tables), `rerun`
  and every static check; **fails `register-key`**: "with the register's key column renamed (assets.asset_id ->
  well_code; the production table keeps asset_id), no assignment of the key arguments gives the same figures:
  keyColumn=well_code: returned the error No asset key column "well_code" in production_cost …".

Simulated offline (3 Dec, fake `spotfire/dxp/data` over the fixture rows, the references' utils as the agent's
script): solution passes `operator-figures` (2024, 2022), `register-key` (passed with `registerKeyColumn=well_code`),
`renamed-columns`; broken fails only `register-key`, with the message above. A result with every share at 20 fails
`operator-figures`; a result of arrays `[name, "production", cost, fraction]` with the year as `"2024"` passes.

## Calibration

Mock (the graders don't run on the mock; both controls pass the static checks, so the mock separates nothing):

```powershell
node dist/src/cli.js run tasks/brd-v1/brd-operator-two-tables.yaml --agent mock --mock-script tasks/brd-v1/references/brd-operator-two-tables/solution.mock.yaml --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
node dist/src/cli.js run tasks/brd-v1/brd-operator-two-tables.yaml --agent mock --mock-script tasks/brd-v1/references/brd-operator-two-tables/broken.mock.yaml --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
```

Live (ADS fixture open): the same with `--spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads`
instead of `--mock-spotfire`. Not calibrated live yet.

**To check live:** the in-memory STDF table (`System.IO.MemoryStream`/`StreamWriter`, `StdfFileDataSource`, as
`fixtures/ads/create-fixture-tables.js` does) from a TypeScript action script, and `DataTable.ReplaceData` on the
second run (`rerun` counts the table's columns); `TablePlot.TableColumns.Clear()`/`Add(column)`; that an `Integer`
manifest parameter reaches the script and the grader as a JS number; that renaming `assets.asset_id` in the
transaction is rolled back.
