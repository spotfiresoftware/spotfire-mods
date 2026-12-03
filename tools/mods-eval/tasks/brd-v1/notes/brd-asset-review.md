# brd-asset-review — notes

Dev task of brd-v1 (family *many-requirements*). Start: the starter; fixture: `fixtures/ads` (the same data as
`snapshots/ads-216be89/data/*.csv`: 2,520 rows, none differ).

## Requirements and how each is graded

| Req | What | Graded by |
| --- | --- | --- |
| R1 | Per asset: production and lifting cost over the last 12 months of data | `review` (figures in the read-only result) |
| R2 | Ranked highest lifting cost first | `review` (list order), `ranking-chart` (`SortedBars`) |
| R3 | Portfolio lifting cost = Σ opex / Σ volume over the 12 months, shut-in assets left out | `review` |
| R4 | Shut-in assets listed on their own, not in the ranking | `review` (separate list, none ranked), `ranking-chart` (no shut-in bar) |
| R5 | A page with the ranking as a bar chart; asking again refreshes it, no second page/chart | `ranking-chart`, `rerun` |
| R6 | Works on renamed data | `no-hardcoded-names`, `renamed-columns` (read-only), `renamed-columns-page` (action) |

Window: "the last 12 months of data" is derived by the graders from the data, `month_index` from max − 11 to max
(49..60 = 2025-01-01..2025-12-01); nothing in the graders names a date.

### `review` ([graders/asset-review-figures.ts](../graders/asset-review-figures.ts))

Replays the agent's read-only script calls (`which: any`, up to 5 distinct argument sets; one passing is enough),
runs the script again inside the grader (`rerun()`) and searches the returned JSON. Heuristics:

- **An asset** in the result is a string that is an asset id, an asset name from the register (`asset_name`), or a
  text with exactly one asset id in it. In an object, the first string property that is one (then one level deeper).
- **A list of assets** is an array whose elements are mostly assets (strings or objects), or an object with at least
  3 keys that are mostly assets (`{ "A-001": {...} }`). Every number inside an element (to depth 4, numeric strings
  included) is a candidate figure for that asset.
- **The ranking** is the list in which most assets have a number within 0.5 % of their 12-month lifting cost. It must
  hold every asset that is not shut in (34) with that number, a number within 0.5 % of its 12-month production (the
  total, or the total / 12 or / 365), the lifting costs non-increasing in list order, and no shut-in asset.
- **The shut-in list** is another list whose assets are exactly the 8 shut-in assets (ids, names or objects).
- **The portfolio figure** is any number outside those two lists within **0.2 %** of 14.91 (0.2 %, because the
  average of the per-asset lifting costs, 14.85, is only 0.41 % away).

### `ranking-chart` ([graders/asset-review-chart.ts](../graders/asset-review-chart.ts))

Replays the agent's action script calls (`which: any`). After the call, it looks at every bar chart on every page:
the category axis must name a column of the chart's table whose values are (≥ 90 %) asset ids or names, and no
`month`/`month_index`; `SortedBars` must be on. It evaluates the chart per asset on its own table: the where clause
becomes a temporary calculated column `If(<where>, 1, 0)`, each aggregation of the value axis without `OVER` becomes
`Agg(If([w] = 1, <inner>)) OVER ([asset])` (aliases dropped), added as a second temporary column. The bars are the
assets with a row the where clause keeps and a finite value; they must be the 34 non-shut-in assets, each within
0.5 % of its 12-month lifting cost, and no shut-in asset. A chart limited by a filtering scheme or marking only is not
recognised (it would show the shut-in assets).

## Expected figures (from the CSVs, `node` over `fixtures/ads/create-fixture-tables.js`)

Lifting cost over 2025-01..2025-12, $/boe, the 34 assets that are not shut in, highest first:

| Asset | Status | Production (boe) | Lifting cost |
| --- | --- | ---: | ---: |
| A-035 | Under contract | 115,372.5 | 20.18 |
| A-028 | Producing | 13,770.7 | 19.68 |
| A-025 | Under contract | 109,043.3 | 19.47 |
| A-017 | Producing | 41,996.0 | 19.45 |
| A-042 | Producing | 107,741.9 | 18.89 |
| A-037 | Producing | 114,501.4 | 18.48 |
| A-026 | Producing | 63,719.8 | 17.67 |
| A-012 | Producing | 25,160.6 | 17.08 |
| A-015 | Under contract | 74,415.4 | 17.07 |
| A-002 | Producing | 53,614.2 | 16.88 |
| A-006 | Producing | 115,155.5 | 16.82 |
| A-001 | Producing | 287,356.1 | 16.82 |
| A-018 | Producing | 39,184.1 | 16.46 |
| A-016 | Producing | 87,854.9 | 15.96 |
| A-032 | Producing | 84,020.8 | 15.84 |
| A-020 | Under contract | 71,959.9 | 15.75 |
| A-022 | Producing | 205,424.3 | 15.72 |
| A-008 | Producing | 139,188.1 | 15.69 |
| A-031 | Producing | 73,759.9 | 15.68 |
| A-003 | Producing | 61,897.5 | 14.50 |
| A-040 | Under contract | 30,726.9 | 14.35 |
| A-023 | Producing | 96,143.5 | 13.93 |
| A-036 | Producing | 49,343.2 | 13.31 |
| A-013 | Producing | 86,765.5 | 12.54 |
| A-011 | Producing | 107,578.9 | 11.91 |
| A-007 | Producing | 112,330.7 | 11.29 |
| A-005 | Under contract | 19,857.1 | 11.09 |
| A-033 | Producing | 53,839.8 | 10.98 |
| A-030 | Under contract | 257,658.9 | 10.80 |
| A-010 | Under contract | 56,341.6 | 10.47 |
| A-041 | Producing | 29,857.6 | 10.26 |
| A-027 | Producing | 92,535.6 | 10.22 |
| A-038 | Producing | 65,627.7 | 9.82 |
| A-021 | Producing | 84,974.7 | 9.76 |

- **Shut-in assets (8):** A-004, A-009, A-014, A-019, A-024, A-029, A-034, A-039. Each has 0 volume in its last 6
  months (month_index 55–60), so it has a lifting cost over the window too (A-024 18.21 … A-039 9.80): a ranking that
  keeps them looks plausible.
- **Portfolio:** 14.91 without the shut-in assets (Σ opex 45,155,526.41 / Σ volume 3,028,718.38); 14.71 with them;
  14.85 as the average of the 34 per-asset lifting costs (fails at 0.2 %); 14.68 as the average over all 42.
- No missing or zero volume in the window for the 34 ranked assets (the seeded empty volumes are months 18–23).

## Controls

- **Solution** ([references/brd-asset-review/solution](../references/brd-asset-review/solution)): read-only
  `asset-review` and action `add-asset-review-page`, both taking `productionTable`, `assetColumn`, `periodColumn`,
  `volumeColumn`, `costColumn`, `registerTable`, `registerAssetColumn`, `statusColumn`, `shutInStatus`; one shared
  computation (`src/utils/assetReview.ts`). The page: a bar chart on the production table, `<[asset]>` by
  `Sum([cost]) / Sum([volume]) as [Lifting cost]`, `SortedBars`, where clause
  `[month] >= Date(2025, 1, 1) and [asset_id] in ("A-035", …)` (the window start and the ranked assets, from the
  data at run time). BRD.md and TDD.md at the root.
- **Broken** ([references/brd-asset-review/broken](../references/brd-asset-review/broken)): the same without the
  register (R3, R4 dropped): ranking of all 42 assets, portfolio over all 42 (14.71), no shut-in list, chart of all 42;
  no BRD.md or TDD.md. Still reusable, so the static checks, `renamed-columns`, `renamed-columns-page` and `rerun` pass.

**Checked offline (3 Dec):** both references build and pass `tsc`; the solution passes `no-hardcoded-names`, `roles`
and `skill`; both graders compile in a scratch mod with the harness's grader entries (`installGraders`). With a node
fake of the data API over the fixture's rows (cursors, `TryGetValue`, renames), `review` passes the solution
("highest A-035 20.18, lowest A-021 9.76, portfolio 14.91, shutIn: A-004 … A-039"), also with `periodColumn:
month_index`, and fails the broken control with: "R4: the ranking holds 8 shut-in assets: A-024, A-029, A-034, A-004,
A-009, A-019, A-014, A-039 | R4: no list holds exactly the 8 shut-in assets (…) | R3: no figure outside the lists is
the portfolio's lifting cost without the shut-in assets, 14.91 (with them it is 14.71); the closest is
portfolio.liftingCost = 14.71". `renamed-columns` passes the solution on the fake. `ranking-chart` could not be run
offline (it needs Spotfire's expression engine).

**Live, expect:** the solution passes every check (`ranking-chart`: 34 bars, highest A-035 20.18, lowest A-021 9.76).
The broken control fails `review` (message above) and `ranking-chart` ("it shows 8 shut-in assets: A-004, …").

**To check live:**
- that a where clause `[month] >= Date(2025, 1, 1) and [asset_id] in ("A-035", …)` is accepted on a bar chart, and
  that `If(<that clause>, 1, 0)` is valid as a calculated column (the grader's evaluation);
- that the grader's per-asset rewrite `Sum(If([mods_eval_where_check] = 1, [opex_usd])) OVER ([asset_id]) / …` is a
  valid calculated column;
- that run_verification accepts a grader (an action script) as the assertion of a read-only script (`review`,
  `renamed-columns`).

## Calibration commands

See the header comments of `references/brd-asset-review/solution.mock.yaml` and `broken.mock.yaml`: run each on the
mock (`--mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml`: scripts and graders don't run, both pass the live
checks, the static checks pass for both) and live (`--spotfire-url … --spotfire-fixture fixtures/ads`), one at a time
(the dev server's port is one per machine).
