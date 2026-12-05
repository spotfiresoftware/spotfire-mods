# brd2-field-margin (HELD OUT)

**Held out (created 6 Dec): do not use this task, its graders' messages or its runs when changing the knowledge
(`variants/`, AGENTS.md, the templates, the design patterns). It only measures the knowledge.**

Family `open-question`; start: the starter; fixture: `fixtures/ads`. Task:
[`../brd2-field-margin.yaml`](../brd2-field-margin.yaml).

Each field's revenue, operating cost and margin over the last 12 months of the data, ranked best margin first, in the
answer and as a table on a page that asking again updates. "Margin" sounds ordinary but is the business's choice: in
dollars, per barrel or a percentage, and revenue at which price (the fixture has three decks, strip, corporate low and
corporate high, and a differential). The simulated user defines it only when asked:

- `margin`: revenue minus operating cost over the 12 months, as a percentage of revenue;
- `budget-price`: revenue at the budget price: each month's volume × that month's Corporate Low deck oil price, as it
  is (no differential taken off).

The ranking is the same under every price, so only the figures tell an agent that guessed.

## Checks

| Check | Replays | What it does |
| --- | --- | --- |
| `margin` ([graders/field-margin-figures.ts](../graders/field-margin-figures.ts)) | read-only scripts, `any` | Reruns the script; for each field a record (array/object holding the field's name) whose numbers include the margin in percent or as a fraction (to 1 percentage point), and whose nearest numbers are on average nearer the expected margins than those at any other price; records in the result's order by margin, best first (0.05-point slack). A failure names the price the wrong margins follow (strip; strip − differential; Corporate Low − differential; Corporate High, with or without the differential) or, when no number is within 10 points of the margin, that the margin is in dollars. |
| `rerun` (shared) | action scripts | A second run adds nothing. |
| `renamed-columns`, `renamed-columns-page` (shared) | read-only, action scripts | Columns renamed `<name>_renamed`. |
| static | — | `build`, `tsc`, `roles`, `skill` (mentions a read-only and an action script), `no-hardcoded-names` (brd-v1's fixture-names.json). |

Judge: rubric (margin, budget-price, window, ranking, rerun, roles: critical; asked, resolves) plus the shared BRD/TDD
criteria (`../brd-v1/judge/brd-criteria.yaml`).

## Expected figures

Window 2025-01..2025-12 (the 12 latest months of `production_cost.month`). Per field, summed over its assets (the
register's `field`) and the window's rows of `production_cost`: revenue = Σ `volume_boe` × `oil_price_corp_low_usd_bbl`
(the same prices as `price_decks` rows *Corporate Low*, checked on all 2,520 rows); cost = Σ `opex_usd`; margin % =
100 × (1 − cost ÷ revenue). Capital is 0 in the window; abandonment (month 60) is not operating cost. Every asset counts
(shut-in assets have zero volume and cost in their shut-in months).

| Rank | Field | Revenue at budget price ($) | Operating cost ($) | Margin ($) | **Margin (%)** | Wrong: strip | Wrong: strip − diff. | Wrong: Corp. Low − diff. | Wrong: Corp. High |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Gulfport Shelf | 44,930,802.76 | 9,403,474.75 | 35,527,328.01 | **79.07** | 83.61 | 83.12 | 78.26 | 85.29 |
| 2 | Hardin Flats | 27,288,356.37 | 5,805,331.56 | 21,483,024.81 | **78.73** | 83.32 | 82.82 | 77.91 | 85.04 |
| 3 | Delaware Basin | 27,170,669.54 | 6,114,983.27 | 21,055,686.27 | **77.49** | 82.36 | 81.83 | 76.62 | 84.18 |
| 4 | Fairway South | 22,305,714.46 | 5,073,826.82 | 17,231,887.64 | **77.25** | 82.17 | 81.63 | 76.37 | 84.01 |
| 5 | Eagle Hollow | 13,745,981.24 | 3,390,129.04 | 10,355,852.20 | **75.34** | 80.63 | 80.05 | 74.39 | 82.66 |
| 6 | Ironwood Creek | 24,198,376.00 | 6,162,937.32 | 18,035,438.68 | **74.53** | 80.05 | 79.45 | 73.55 | 82.10 |
| 7 | Bakken Deep | 35,692,511.03 | 9,276,679.60 | 26,415,831.43 | **74.01** | 79.65 | 79.03 | 73.00 | 81.73 |
| 8 | Cimarron Ridge | 21,569,094.58 | 5,677,536.38 | 15,891,558.20 | **73.68** | 79.39 | 78.77 | 72.66 | 81.50 |

The margin is accepted to 1 percentage point, so a margin rounded to a whole percent (79 %) or to one decimal passes.
The nearest wrong price (Corporate Low less the differential) is only 0.8-1.0 points off (6 of the 8 fields inside
that tolerance), so the grader also takes, for each field, the number of its record nearest the expected margin and
fails when those numbers are on average nearer the margins at another price than the expected ones (a correct margin
rounded to whole percents is 0.28 points from the expected on average, 0.91 from Corporate Low less the differential).
Every other wrong price is 4 points or more off.

## Controls

- **Solution**: skill `field-margin`, read-only `field-margin` (Field margin figures) and action `show-field-margin`,
  sharing `src/utils/fieldMargin.ts`; the price role is `budgetPriceColumn` (the budget, corporate low deck's oil
  price), described so the assistant can find it on other data. The action writes the figures to the mod's table
  *Field margin (last 12 months)* (STDF, `ReplaceData` when it exists) and shows it as a table plot on the page
  *Field margin* (as brd-underperformers).
- **Broken**: the mod an agent builds without asking: revenue at the realised price, the oil price less the
  differential, called with the strip price (`oilPriceColumn: oil_price_strip_usd_bbl`, `differentialColumn:
  differential_usd_bbl`). Expected live: passes `rerun`, `renamed-columns`, `renamed-columns-page` and every static
  check; **fails `margin`** ("8 of 8 fields have no right margin: … expected a margin of 79.07 % … The margins are those
  of revenue at the strip price less the differential, not at the budget price …").

## Checked offline (6 Dec)

- Both references copied over the starter (node_modules linked): `npm run build`, `npx tsc` (exit 0), and `roles`,
  `skill`, `no-hardcoded-names` as the task runs them: all pass.
- Graders installed with the harness's `installGraders` (compiled to a separate outDir) into both: the build passes;
  `tsc` reports only the harness entry's known TS2322, as for every shared grader.
- The task and both `*.mock.yaml` parse with the harness's `loadTask` / `parseMockSteps`.
- On a node fake of the data and document API over the fixture's rows (the replayed call run first, then the grader,
  on a fresh document each time): solution passes `margin`, `renamed-columns` (both scripts), `rerun`; broken fails only
  `margin`, naming the strip less the differential. Controls: the strip price, the Corporate Low less the differential
  and a dollar-only margin fail `margin` naming the rule; the margin as a fraction passes; worst-first fails the
  ranking.
- 6 Dec, tolerance widened to 1 point (grader re-type-checked in a starter copy; build and `tsc` exit 0). On the fake:
  the correct margin rounded to a whole percent, to one decimal, as a "79 %" string, or 0.9 points high passes; 1.1
  points high fails; 0.85 points low (within 1 point but nearer Corporate Low less the differential) fails as nearer
  another price. Still failing and naming the price: the broken control (strip less differential) as is and rounded
  to whole percents; Corporate Low less the differential as is, to one decimal and to whole percents; the strip price
  as is and rounded; Corporate High with and without the differential. Every earlier case is unchanged.
- The expected figures were computed again by a separate node script straight from `fixtures/ads/create-fixture-tables.js`.

## Calibration

```powershell
node dist/src/cli.js run tasks/brd-v2/brd2-field-margin.yaml --agent mock --mock-script tasks/brd-v2/references/brd2-field-margin/solution.mock.yaml --spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads --allow-managed-settings
node dist/src/cli.js run tasks/brd-v2/brd2-field-margin.yaml --agent mock --mock-script tasks/brd-v2/references/brd2-field-margin/broken.mock.yaml --spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads --allow-managed-settings
```

Not calibrated live yet. **To check live:** the table plot on the mod's STDF table after `ReplaceData` (as
brd-underperformers), and that the simulated user gives both facts when asked about the margin or the price.
