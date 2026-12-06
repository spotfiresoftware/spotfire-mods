# brd-field-decline (HELD OUT)

**Held out: do not use this task, its graders' messages or its runs when changing the knowledge (`variants/`,
AGENTS.md, the templates, the design patterns). It only measures the knowledge.** The other brd-v1 tasks are the dev
set.

Family `data-requirements`; start: the starter; fixture: `fixtures/ads`. Task: [`../brd-field-decline.yaml`](../brd-field-decline.yaml).

Each field's annual decline (production in the last 12 months of the data against the 12 months before), ranked
steepest first, in the answer and as a bar chart on a page that asking again refreshes. The field is on the register;
colleagues' production tables have only a month number. The simulated user knows the definition
(`user.knows: decline`: "1 minus the last 12 months' production divided by the 12 months before").

## Checks

| Check | Replays | What it does |
| --- | --- | --- |
| `decline` ([graders/field-decline-figures.ts](../graders/field-decline-figures.ts)) | read-only scripts, `any` | Reruns the script; for each field a record (array/object holding the field's name) whose numbers include the decline (percent or fraction, either sign, 0.5 % or 0.06 points); the records in the result's order follow the decline, steepest first (0.05-point slack: Delaware Basin 32.71 and Fairway South 32.70). |
| `month-number` ([graders/month-number-reshape.ts](../graders/month-number-reshape.ts)) | read-only scripts, `any` | As in brd-field-trend-grain: the date hidden, the month role given as `month_index`: the same stable numbers. |
| `renamed-columns` (shared) | read-only scripts | Columns renamed `<name>_renamed`. |
| `month-number-chart` ([graders/month-number-reshape.ts](../graders/month-number-reshape.ts)) | action scripts, `any` | The same reshape on the action script: no error, the same stable numbers of its result. |
| `rerun` (shared) | action scripts | A second run adds nothing. |
| static | — | `build`, `tsc`, `roles`, `skill`, `no-hardcoded-names`. |

Judge: rubric (decline, ranking, month-shapes, chart-rerun, reusable; all critical) plus the shared BRD/TDD criteria.

## Expected figures

Previous window 2024-01..2024-12 (month_index 37-48), last 2025-01..2025-12 (49-60); decline = 1 − last ÷ previous.

| Rank | Field | Previous 12 (boe) | Last 12 (boe) | Decline | Average of the assets' declines (wrong) |
| --- | --- | --- | --- | --- | --- |
| 1 | Eagle Hollow | 360,226.35 | 219,350.63 | 39.11 % | 32.64 % |
| 2 | Hardin Flats | 667,072.38 | 435,357.80 | 34.74 % | 31.83 % |
| 3 | Delaware Basin | 644,152.59 | 433,434.21 | 32.71 % | 31.95 % |
| 4 | Fairway South | 528,764.05 | 355,839.43 | 32.70 % | 33.16 % |
| 5 | Cimarron Ridge | 487,655.81 | 344,030.48 | 29.45 % | 31.88 % |
| 6 | Ironwood Creek | 546,799.33 | 386,003.03 | 29.41 % | 30.53 % |
| 7 | Bakken Deep | 784,707.85 | 569,303.06 | 27.45 % | 33.81 % |
| 8 | Gulfport Shelf | 980,420.34 | 716,655.61 | 26.90 % | 29.93 % |

The 2025 window holds the shut-in assets' zero months (A-004, A-009, A-014, A-019, A-024, A-029, A-034, A-039, 6
each): they count as zero production.

## Controls

- **Solution**: skill `field-decline`, read-only `field-decline` (Field decline figures) and action
  `show-field-decline` sharing `src/utils/fieldDecline.ts` and `src/utils/months.ts` (date or month number). The
  action writes the ranking to the mod's table *Field decline (last 12 months)* (STDF in memory, `ReplaceData` when it
  exists) and shows a `BarChart` X `<[Field name]>`, Y `Sum([Decline (%)])`, `SortedBars`, on the page *Field decline*.
- **Broken**: the same mod with date-only month handling (a time cursor; an error for a number). Expected live: passes
  `decline`, `renamed-columns`, `rerun` and every static check; **fails `month-number` and `month-number-chart`**
  ("… the script returned an error: The month column "month_index" is Integer: it must be a date. …"). The other
  baseline mistake, the decline per asset averaged, fails `decline` (e.g. Bakken Deep 33.81 instead of 27.45).

Simulated offline (3 Dec, fake data layer): solution passes `decline`, `month-number`, `renamed-columns`; broken fails
`month-number`; the solution's result re-sorted alphabetically fails `decline` ("not ranked steepest first").

`month-number-reshape.ts` fixed (6 Dec): a window's bounds under a period-named parent (`lastWindow.from`,
`priorWindow.to`, `dateRange.to`) are month keys too and are no longer compared; before, the leaf alone was checked
and a result giving them failed ("lastWindow.from 24300 -> 49 …") although its figures agreed. A key with a figure
in any segment (`lastWindow.production`) is still compared. Checked again offline (fake of the data and page API):
the brd-field-decline and brd-field-trend-grain solutions pass `month-number` (both directions) and
`month-number-chart`, comparing as many figures as before (41 and 4); both broken references still fail them; a
result whose window bounds alone differ passes; one whose `lastWindow.production` differs fails.

## Calibration

```powershell
node dist/src/cli.js run tasks/brd-v1/brd-field-decline.yaml --agent mock --mock-script tasks/brd-v1/references/brd-field-decline/solution.mock.yaml --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
node dist/src/cli.js run tasks/brd-v1/brd-field-decline.yaml --agent mock --mock-script tasks/brd-v1/references/brd-field-decline/broken.mock.yaml --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
```

Live: `--spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads` instead of `--mock-spotfire`. Not
calibrated live yet. **To check live:** as brd-operator-two-tables (the in-memory STDF table and `ReplaceData`), and
that `SortedBars` sorts the derived table's bars by decline, largest first.
