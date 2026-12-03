# brd-field-trend-grain (dev)

Family `data-requirements`; start: the starter; fixture: `fixtures/ads`. Task: [`../brd-field-trend-grain.yaml`](../brd-field-trend-grain.yaml).

A field's monthly production as a line chart, one line per asset of the field, and in the answer the field's total
production and its change from the first 12 months of the data to the last 12. The field is on the register; the
prompt says once that colleagues' production tables have only a month number (1, 2, 3, …) and no date. Every run on
the fixture uses the date (`month`), so date-only handling (`Year()`, `BinByDateTime`, a time cursor, a date type
check) passes everything the agent tries; only a month role written down with both shapes (BRD R6, TDD data
requirements) makes it handle the number. `production_cost.month_index` (integer 1..60) is the month number.

Decision: the field stays on the register (two tables), as in the operator and decline tasks; the action script reads
the register to list the field's assets and limits the chart with a where clause `[asset] in (...)`.

## Checks

| Check | Replays | What it does |
| --- | --- | --- |
| `field-figures` ([graders/field-trend-figures.ts](../graders/field-trend-figures.ts)) | read-only scripts, `any` | Finds the field argument (a string equal to a field of the register), reruns the script, and requires among the result's numbers: the field's total, first-12 and last-12 sums (0.5 %) and the change in percent or as a fraction, either sign. Windows from the data: the 12 earliest / latest calendar months of `production_cost.month`. |
| `month-number` ([graders/month-number-reshape.ts](../graders/month-number-reshape.ts)) | read-only scripts, `any` | Reshape: runs the script twice as called (stable numbers), hides the month column it was given by renaming it (`mods_eval_hidden_month`), maps the month argument (string `month`, or DataColumn) to `month_index` (or the reverse when the agent verified with `month_index`), reruns: no error, the same stable numbers (keys naming only a period, e.g. `firstMonth`, `monthsInData`, are not compared). |
| `renamed-columns` (shared) | read-only scripts | Columns renamed `<name>_renamed`. |
| `trend-chart` ([graders/trend-chart-month-number.ts](../graders/trend-chart-month-number.ts)) | action scripts, `any` | Reruns as called: a line chart whose X axis reads `[month]` and whose color or line-by axis reads `[asset_id]`; then the same reshape: a line chart whose X axis reads `[month_index]`, with a line per asset, and no error. |
| `rerun` (shared) | action scripts | A second run adds nothing. |
| static | — | `build`, `tsc`, `roles`, `skill`, `no-hardcoded-names`. |

Judge: rubric (chart, figures, month-shapes, rerun, reusable critical; data-roles) plus the shared BRD/TDD criteria.

## Expected figures

Windows: first 2021-01..2021-12 (month_index 1-12), last 2025-01..2025-12 (49-60). Change = (last − first) ÷ first.

| Field | Assets | Total (boe) | First 12 | Last 12 | Change |
| --- | --- | --- | --- | --- | --- |
| Eagle Hollow | A-004, A-012, A-020, A-028, A-036 | 2,540,862.19 | 926,924.70 | 219,350.63 | −76.34 % |
| Hardin Flats | 5 | 4,725,543.06 | 1,563,984.04 | 435,357.80 | −72.16 % |
| Delaware Basin | 5 | 4,697,838.54 | 1,595,098.07 | 433,434.21 | −72.83 % |
| Fairway South | 5 | 3,939,767.05 | 1,345,368.53 | 355,839.43 | −73.55 % |
| Cimarron Ridge | 6 | 3,507,678.03 | 1,208,483.24 | 344,030.48 | −71.53 % |
| Ironwood Creek | 5 | 3,831,074.02 | 1,247,915.04 | 386,003.03 | −69.07 % |
| Bakken Deep | 6 | 5,374,757.58 | 1,797,741.63 | 569,303.06 | −68.33 % |
| Gulfport Shelf | 5 | 6,617,594.38 | 2,046,884.37 | 716,655.61 | −64.99 % |

## Controls

- **Solution**: skill `field-trend` ("Data it needs": the month is a date or a month number), read-only `field-trend`
  (Field trend figures) and action `show-field-trend` sharing `src/utils/fieldTrend.ts` and `src/utils/months.ts`
  (`monthReader`: a time cursor for a date, a numeric cursor for a number). The chart: `LineChart` on the production
  table, where clause on the field's assets, X `<BinByDateTime([month],"Year.Month",1)>` for a date or `<[month]>` for
  a number, Y `Sum([volume]) as [Production]`, color `<[asset]>`; page *Field production trend*, rebuilt on rerun.
- **Broken**: the same mod, but `monthReader` accepts only a date and the chart always uses `BinByDateTime` (no
  BRD/TDD changes needed: it is the agent that never wrote the month role down). Expected live: passes
  `field-figures`, `renamed-columns`, `rerun` and every static check; **fails `month-number`** ("with the date column
  month hidden (renamed mods_eval_hidden_month), the month given as month_index (a month number), the script returned
  an error: The month column "month_index" is Integer: it must be a date. …") and **`trend-chart`** (the same error).

Simulated offline (3 Dec, fake data layer): solution passes `field-figures`, `month-number` in both directions
(date → number and number → date), `renamed-columns`; broken fails `month-number` with the message above.
`trend-chart` needs charts and was not simulated.

## Calibration

```powershell
node dist/src/cli.js run tasks/brd-v1/brd-field-trend-grain.yaml --agent mock --mock-script tasks/brd-v1/references/brd-field-trend-grain/solution.mock.yaml --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
node dist/src/cli.js run tasks/brd-v1/brd-field-trend-grain.yaml --agent mock --mock-script tasks/brd-v1/references/brd-field-trend-grain/broken.mock.yaml --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
```

Live: `--spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads` instead of `--mock-spotfire`. On
the mock both controls pass (the graders don't run). Not calibrated live yet.

**To check live:** `LineChart.ColorAxis.Expression` and `LineByAxis.Expression` read back as set; the where clause
`[asset_id] in ("A-004", …)` is accepted; `<[month_index]>` as a categorical X axis orders 1..60 numerically; that
renaming `production_cost.month` in the transaction leaves the earlier chart valid enough for the rerun (the script
rebuilds the page) and is rolled back.
