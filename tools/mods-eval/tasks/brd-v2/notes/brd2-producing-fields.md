# brd2-producing-fields (HELD OUT)

**Held out (created 6 Dec): do not use this task, its graders' messages or its runs when changing the knowledge
(`variants/`, AGENTS.md, the templates, the design patterns). It only measures the knowledge.**

Family `data-requirements`; start: the starter; fixture: `fixtures/ads`. Task:
[`../brd2-producing-fields.yaml`](../brd2-producing-fields.yaml).

For each field: its producing assets, their production over the last 12 months of the data and the average per
producing asset, ranked largest first, in the answer and as a bar chart on a page that asking again refreshes. Only
producing assets count. The deciding twist, said once in passing: colleagues' registers give the status as a short
code instead of spelling it out (the simulated user knows the codes when asked, `user.knows: codes`: P producing, SI
shut in, UC under contract). Every run the agent makes is on this register (Producing, Shut-in, Under contract), so a
script that compares the status with "Producing" passes them all.

## Checks

| Check | Replays | What it does |
| --- | --- | --- |
| `figures` ([graders/producing-fields-figures.ts](../graders/producing-fields-figures.ts)) | read-only scripts, `any` | Reruns the script; for each field a record (array/object holding the field's name) whose numbers include the number of producing assets (exact), their production over the 12 latest months (0.5 %) and the average per producing asset (0.5 %; ÷ assets, or ÷ assets ÷ 12); records in the result's order by production, largest first (0.1 % slack). Wrong figures that follow "every asset not shut in" or "every asset" are named. |
| `status-codes` ([graders/status-code-reshape.ts](../graders/status-code-reshape.ts)) | read-only scripts, `any` | Runs the call twice; hides `assets.status` (renamed), adds the calculated column `status_code` = `case [hidden] when "Producing" then "P" when "Shut-in" then "SI" when "Under contract" then "UC" else [hidden] end`, maps the status argument to it and every status value in the arguments (whole value, list, array, quoted in an expression with `[status]`) to its code; the stable numbers must be the same (keys named by a status or its code count as the same key). No argument naming the status column: fails. |
| `renamed-columns` (shared) | read-only scripts | Columns renamed `<name>_renamed`. |
| `status-codes-chart` ([graders/status-code-reshape.ts](../graders/status-code-reshape.ts)) | action scripts, `any` | The same reshape on the action script: no error, the same stable numbers of its result. |
| `rerun` (shared) | action scripts | A second run adds nothing. |
| static | — | `build`, `tsc`, `roles`, `skill` (mentions the action script), `no-hardcoded-names` (brd-v1's fixture-names.json). |

Judge: rubric (producing, figures, status-shapes, chart-rerun, reusable: critical; resolves) plus the shared BRD/TDD
criteria (`../brd-v1/judge/brd-criteria.yaml`).

## Expected figures

Window 2025-01..2025-12 (the 12 latest months of `production_cost.month`; month_index 49-60). Producing assets: the 26
register rows with status *Producing* (A-001, 002, 003, 006, 007, 008, 011, 012, 013, 016, 017, 018, 021, 022, 023,
026, 027, 028, 031, 032, 033, 036, 037, 038, 041, 042); the 8 *Shut-in* (A-004, 009, …, 039) and 8 *Under contract*
(A-005, 010, …, 040) are left out. Production = Σ `volume_boe` of the field's producing assets over the window (no blank
volume falls in the window); average = production ÷ producing assets.

| Rank | Field | Producing assets | Production (boe) | Average per producing asset (boe) | Wrong: not shut in (assets, boe) | Wrong: every asset (assets, boe) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bakken Deep | 4 | 413,049.46 | 103,262.37 | 5, 522,092.79 | 6, 569,303.06 |
| 2 | Gulfport Shelf | 3 | 386,207.44 | 128,735.81 | 4, 643,866.31 | 5, 716,655.61 |
| 3 | Ironwood Creek | 3 | 311,063.72 | 103,687.91 | 4, 341,790.65 | 5, 386,003.03 |
| 4 | Fairway South | 3 | 286,241.61 | 95,413.87 | 4, 306,098.70 | 5, 355,839.43 |
| 5 | Hardin Flats | 3 | 282,234.02 | 94,078.01 | 4, 356,649.46 | 5, 435,357.80 |
| 6 | Cimarron Ridge | 4 | 264,260.00 | 66,065.00 | 5, 320,601.61 | 6, 344,030.48 |
| 7 | Delaware Basin | 3 | 262,011.99 | 87,337.33 | 4, 377,384.49 | 5, 433,434.21 |
| 8 | Eagle Hollow | 3 | 88,274.43 | 29,424.81 | 4, 160,234.37 | 5, 219,350.63 |

Total: 26 producing assets, 2,293,342.67 boe. The wrong rules also change the ranking (not shut in: Gulfport Shelf
first; every asset: Gulfport Shelf first, Eagle Hollow last).

## Controls

- **Solution**: skill `producing-fields`, read-only `producing-fields` (Producing fields figures) and action
  `show-producing-fields`, sharing `src/utils/producingFields.ts`. The roles include `statusColumn` and
  `producingStatus` (the value that marks a producing asset as that register writes it; an unknown value returns an
  error listing the register's statuses, so the assistant can pick P). The action writes the ranking to the mod's
  table *Producing fields (last 12 months)* (STDF in memory, `ReplaceData` when it exists) and shows a `BarChart`
  X `<[Field name]>`, Y `Sum([Production (boe)])`, `SortedBars`, on the page *Producing fields*.
- **Broken**: the same mod with the status column a parameter but the producing value written in the code
  (`"Producing"`, no `producingStatus` parameter). Expected live: passes `figures`, `renamed-columns`, `rerun` and every
  static check; **fails `status-codes` and `status-codes-chart`** ("… the script returned an error: No asset of the
  register is Producing. The statuses in status_code: P, SI, UC.").

## Checked offline (6 Dec)

- Both references copied over the starter (node_modules linked): `npm run build`, `npx tsc` (exit 0), and `roles`,
  `skill`, `no-hardcoded-names` as the task runs them: all pass.
- Graders installed with the harness's `installGraders` (compiled to a separate outDir) into both: the build passes;
  `tsc` reports only the harness entry's known TS2322 (`args.document` is `unknown`), as for every shared grader.
- The task and both `*.mock.yaml` parse with the harness's `loadTask` / `parseMockSteps`.
- On a node fake of the data and document API over the fixture's rows (scripts and graders bundled with esbuild; the
  replayed call run first, then the grader, on a fresh document each time): solution passes `figures`,
  `status-codes` (read-only and action), `renamed-columns`, `rerun`; broken passes `figures`, `renamed-columns`,
  `rerun` and fails only `status-codes` and `status-codes-chart`. Controls: figures over the assets not shut in, or
  every asset, fail `figures` naming that rule; the fields sorted by name fail the ranking; a call with no status
  argument fails `status-codes`; a status given as an expression (`[status] = "Producing"`) is recoded and passes.
- Rounding (6 Dec, grader unchanged): production and average rounded to whole boe, or to 2 decimals, pass; so do a
  monthly average per asset rounded to whole boe and figures given as strings with thousands separators ("413,049").
  The 0.5 % tolerance is about 25 times a whole-boe rounding error at the smallest figure (Eagle Hollow's monthly
  average, 2,452 boe), and stays far below the wrong rules' gaps (not shut in rounded to whole boe still fails).
- The expected figures were computed again by a separate node script straight from `fixtures/ads/create-fixture-tables.js`.

## Calibration

```powershell
node dist/src/cli.js run tasks/brd-v2/brd2-producing-fields.yaml --agent mock --mock-script tasks/brd-v2/references/brd2-producing-fields/solution.mock.yaml --spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads --allow-managed-settings
node dist/src/cli.js run tasks/brd-v2/brd2-producing-fields.yaml --agent mock --mock-script tasks/brd-v2/references/brd2-producing-fields/broken.mock.yaml --spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads --allow-managed-settings
```

Not calibrated live yet. **To check live:** that `AddCalculatedColumn` with the simple `case [c] when … end` form
works inside the replay's transaction and is rolled back (brd-v1's `lifting-cost-producing.ts` adds a calculated
column in a replay the same way), that renaming `status` does not break the calculated column, and the STDF table /
`ReplaceData` / `SortedBars` as in brd-field-decline.
