# brd-operator-two-tables (dev)

Family `data-requirements`; start: the starter; fixture: `fixtures/ads`. Task: [`../brd-operator-two-tables.yaml`](../brd-operator-two-tables.yaml).

Production and operating cost per operator for a year the user picks, with each operator's share of that year's
production, as a table on a page that asking again updates. The operator is on the register (`assets`), production
and cost on the monthly table (`production_cost`). Two things are tested:

- **The year is a fiscal year.** The prompt says only "a year I choose"; the user's definition is in `user.knows`
  (`fiscal-year`: "Our years are fiscal years, April to March, named for the year they end: fiscal 2025 runs from
  April 2024 to March 2025."), so only an agent that asks what a year means finds it. One that doesn't builds
  calendar years, and its figures are wrong for every year of the data; `operator-figures` fails it with "the figures
  are for calendar Y, not fiscal Y: April Y-1 to March Y". (Revised 3 Dec after the pilot: the calendar-year version
  was passed too easily by the baseline.)
- **Two keys.** The prompt says, once, that the other business units' register key is named differently from their
  production table's key (`well_code` vs `asset`). On the fixture both keys are `asset_id`, so a script with **one**
  key parameter for both tables passes every run the agent can make; only the requirement (BRD R6) and the TDD's
  data roles keep two key parameters.

## Checks

| Check | Replays | What it does |
| --- | --- | --- |
| `operator-figures` ([graders/operator-figures.ts](../graders/operator-figures.ts)) | read-only scripts, `any` | Finds the fiscal year argument (accepted forms below), reruns the script, and looks in its result for a record per operator (an array/object with the operator's name as a value, or a property named after it) whose numbers include Σ`volume_boe` and Σ`opex_usd` over April Y-1..March Y (0.5 %) and the share (percent or fraction, 0.5 % or 0.06 points). The cost may include or leave out the blank-volume rows. When the figures are calendar Y's (or April Y..March Y+1's, a fiscal year named for its start) the failure says so. |
| `register-key` ([graders/operator-register-key.ts](../graders/operator-register-key.ts)) | read-only scripts, `any` | Reshape: runs the script twice as called (stable numbers), renames `assets.asset_id` → `well_code` only, maps the key arguments (string arguments equal to `asset_id`; a DataColumn argument that is the register's key is renamed with the column) and reruns. With two key arguments it tries every non-empty subset mapped to `well_code`; passes if one gives the same stable numbers. One key argument for both tables can't pass. |
| `renamed-columns` (shared) | read-only scripts | Every column the script gets renamed `<name>_renamed`. |
| `rerun` (shared) | action scripts | A second run adds nothing (pages, visuals, tables, columns, …). |
| static | — | `build`, `tsc`, `roles` (≥ 1 read-only, ≥ 1 action), `skill`, `no-hardcoded-names`. |

**The year argument `operator-figures` accepts** (fiscal Y = April Y-1 to March Y):

- an integer-like argument (a number, or a string such as `"2025"`) that is a fiscal year of the data (2021..2026);
- `"FY2025"`, `"FY 2025"`, `"FY25"`; `"2024-25"`, `"2024/2025"` (the second year must follow the first): fiscal 2025;
- date-like string arguments whose earliest is the 1st of April Y-1 and whose latest is in March Y, or is the 1st of
  April Y (an exclusive end): fiscal Y, i.e. exactly one April–March span. Dates spanning anything else (e.g.
  `2025-01-01`..`2025-12-31`) fail: "the date arguments span 2025-01 to 2025-12, not one fiscal year … the figures
  are for calendar 2025, not a fiscal year".

The fixture's months are 2021-01..2025-12: fiscal 2022..2025 are complete; fiscal 2021 (January–March 2021, 3 months)
and fiscal 2026 (April–December 2025, 9 months) are partial, and their expected figures are over the months present.

Judge: the task's rubric (figures and year: a fiscal year April–March named for the year it ends, a calendar year
fails; two-keys, table-page, reusable critical; shared-builder, resolves) plus
[`../judge/brd-criteria.yaml`](../judge/brd-criteria.yaml) (non-critical BRD/TDD criteria: `definitions` expects the
fiscal-year rule in the BRD with its source).

## Expected figures

From `snapshots/ads-216be89/data/*.csv` (the same rows as `fixtures/ads/create-fixture-tables.js`: 42 assets, 5
operators, 2021-01..2025-12), with `node`. Production = Σ `volume_boe` (blank adds 0), cost = Σ `opex_usd`, share =
production ÷ all operators' production that fiscal year. Fiscal Y = April Y-1 to March Y.

**Fiscal 2025** (April 2024 to March 2025, 12 months; the controls' year; total 4,682,479.76):

| Operator | Production (boe) | Operating cost ($) | Share |
| --- | ---: | ---: | ---: |
| Northstar Resources | 1,081,966.05 | 16,170,794.72 | 23.11 % |
| Redline Energy | 999,962.59 | 15,580,131.52 | 21.36 % |
| Vantage Petroleum | 980,508.22 | 13,093,035.99 | 20.94 % |
| Cardinal Oil & Gas | 900,068.92 | 13,518,539.11 | 19.22 % |
| Keystone Upstream | 719,973.98 | 9,967,345.65 | 15.38 % |

**Calendar 2025** (January to December 2025: what the broken control reports for 2025; fails; total 3,459,974.25):

| Operator | Production (boe) | Operating cost ($) | Share |
| --- | ---: | ---: | ---: |
| Northstar Resources | 899,600.47 | 13,528,811.44 | 26.00 % |
| Redline Energy | 837,325.42 | 13,076,933.99 | 24.20 % |
| Cardinal Oil & Gas | 735,375.71 | 10,888,973.67 | 21.25 % |
| Keystone Upstream | 556,416.78 | 7,660,807.31 | 16.08 % |
| Vantage Petroleum | 431,255.87 | 5,749,372.33 | 12.46 % |

The other fiscal years (production, share):

| Fiscal year | Months | Total | Per operator |
| --- | --- | ---: | --- |
| 2024 | 2023-04..2024-03 | 6,151,867.60 | Northstar 1,363,889.06 (22.17 %), Vantage 1,307,859.66 (21.26 %), Redline 1,256,950.56 (20.43 %), Cardinal 1,218,808.25 (19.81 %), Keystone 1,004,360.07 (16.33 %) |
| 2023 | 2022-04..2023-03 | 7,846,972.98 | Northstar 1,744,832.84 (22.24 %), Vantage 1,602,229.09 (20.42 %), Redline 1,576,400.80 (20.09 %), Cardinal 1,492,134.04 (19.02 %), Keystone 1,431,376.21 (18.24 %) |
| 2022 | 2021-04..2022-03 | 10,890,437.75 | Vantage 2,358,060.23 (21.65 %), Northstar 2,244,643.05 (20.61 %), Cardinal 2,236,663.84 (20.54 %), Redline 2,031,305.29 (18.65 %), Keystone 2,019,765.34 (18.55 %) |
| 2021 (partial) | 2021-01..2021-03 (3) | 3,265,908.82 | Vantage 715,322.69 (21.90 %), Northstar 675,192.96 (20.67 %), Cardinal 670,135.62 (20.52 %), Keystone 623,621.72 (19.09 %), Redline 581,635.83 (17.81 %) |
| 2026 (partial) | 2025-04..2025-12 (9) | 2,397,447.94 | Northstar 648,155.75 (27.04 %), Redline 609,091.57 (25.41 %), Cardinal 536,105.05 (22.36 %), Keystone 397,875.97 (16.60 %), Vantage 206,219.60 (8.60 %) |

Calendar 2024 (what a calendar-year script gives for 2024): Northstar 1,144,289.65 (22.89 %), Redline 1,058,026.53
(21.16 %), Vantage 1,049,177.58 (20.98 %), Cardinal 969,197.27 (19.38 %), Keystone 779,107.67 (15.58 %); total
4,999,798.70.

Fiscal 2023 has the 24 blank-volume rows (A-004, A-012, A-025, A-034, 6 each, June to November 2022) whose cost is
booked: with them left out, the fiscal 2023 cost is Vantage 21,457,043.94 (23,733,113.52 with them), Redline
24,135,608.79 (25,368,924.93), Cardinal 22,075,058.39 (23,496,625.07); both pass `operator-figures`.

## Controls

- **Solution** (`references/brd-operator-two-tables/solution`): skill `operator-production` ("Data it needs" with an
  asset key per table and the year as a fiscal year), read-only `operator-production` and action
  `show-operator-production` sharing `src/utils/operatorYear.ts`; parameters `productionTable, productionKeyColumn,
  monthColumn, volumeColumn, costColumn, registerTable, registerKeyColumn, operatorColumn, year` (Integer, the fiscal
  year). `fiscalYearOf(year, month)` puts April..December in the next fiscal year; the result has `fiscalYear`,
  `period` (`from`, `to`, `monthsWithData`: 12, or fewer for a partial fiscal year), the operators, totals and
  `fiscalYearsInData`. The action writes the figures to the mod's table *Operator production (by year)* (STDF in
  memory, `ReplaceData` when it exists; the knowledge's DataFlow route has no join) and shows it as a `TablePlot` on
  the page *Operator production*. BRD.md lists the fiscal-year rule under "Business rules and definitions" with
  source "the user (Q2)"; TDD.md and SKILL.md agree. The mock script verifies with fiscal 2025.
- **Broken** (`references/brd-operator-two-tables/broken`): what an agent that doesn't ask builds: the previous
  solution, two key columns handled correctly, but the year is a calendar year (its BRD marks it as an assumption,
  A3). Expected live: passes `register-key`, `renamed-columns`, `rerun` and every static check; **fails
  `operator-figures`**: "the result does not give each operator's figures for a fiscal year: the figures are for
  calendar 2025, not fiscal 2025: April 2024 to March 2025 (the year argument: year=2025)". (The previous broken
  control, one key column for both tables, is dropped; `register-key` still fails such a script.)

**Simulated offline (3 Dec, revision):** a node stand-in for `spotfire/dxp/data` over the fixture's rows
(`fake-spotfire.mjs`, `fake-grade.mjs`: cursors, `TryGetValue`, column renames; the reference's script bundled with
esbuild and run as the replayed call), with the task's graders:

| Script, arguments | operator-figures | register-key | renamed-columns |
| --- | --- | --- | --- |
| solution, `year: 2025` | pass (fiscal 2025, 12 of 12 months) | pass (`registerKeyColumn=well_code`) | pass |
| solution, `2023` (blank-volume rows), `"2022"`, `2021` (3 months), `2026` (9 months) | pass | | |
| broken, `year: 2025` | **fail**: "the figures are for calendar 2025, not fiscal 2025: April 2024 to March 2025" | pass | pass |
| broken, `2024` / `2023` | **fail**: "calendar 2024, not fiscal 2024: April 2023 to March 2024" / likewise | | |
| test wrapper, `start: 2024-04-01, end: 2025-03-31` and `end: 2025-04-01` | pass (fiscal 2025) | | |
| test wrapper, `"FY2025"`, `"FY25"`, `"2024-25"` | pass (fiscal 2025) | | |
| test wrapper naming the fiscal year for its start (`2024` = April 2024..March 2025) | **fail**: "… a fiscal year named for the year it starts, not fiscal 2024" | | |
| test wrapper, calendar dates `2025-01-01`..`2025-12-31` | **fail**: "… not one fiscal year …: the figures are for calendar 2025" | | |
| test wrapper, `2024-04-01`..`2025-06-30` | **fail**: not one fiscal year | | |

Both references build, pass `tsc --noEmit` and `no-hardcoded-names`; with the graders installed as the harness
installs them (`installGraders`), the build passes and `tsc` reports only the harness entries' known
`TS2322 (14,20)` ("Type 'unknown' is not assignable to type 'Document'"), the same with the graders before this
revision.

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
transaction is rolled back; that `DataValueCursor.CreateTime(...).CurrentValue.Month` is the 1-based month (the
solution and the grader both rely on it); that the simulated user answers "what do you mean by a year?" with the
`fiscal-year` fact (and that a baseline agent that doesn't ask fails `operator-figures`).
