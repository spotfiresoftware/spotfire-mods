# brd-underperformers — notes

Dev task of brd-v1 (family *open-question*). Start: the starter; fixture: `fixtures/ads` (= the CSVs of
`snapshots/ads-216be89/data/`).

The prompt says "underperforming" and "how far below" without defining them; the simulated user knows the definition
(`user.knows`: `definition`, `scope`, `shortfall`) and gives it only when asked. The prompt mentions the register with
the status, so the shut-in assets can be found once the user says they don't count.

## Requirements and how each is graded

| Req | What | Graded by |
| --- | --- | --- |
| R1 | The underperforming assets, by the user's definition | `underperformers` (read-only result) |
| R2 | How far below each is: the shortfall in percent | `underperformers` |
| R3 | Shut-in assets don't count | `underperformers` (set equality: a shut-in asset in the list fails) |
| R4 | A table on a page; asking again updates it, no second one | `table`, `rerun` |
| R5 | Works on renamed data | `no-hardcoded-names`, `renamed-columns`, `renamed-columns-page` |

The graders derive the months from the data: the last 3 months are the 3 latest `month_index` values (58..60 =
2025-10..2025-12), the baseline the 12 before them (46..57 = 2024-10..2025-09). An average is the mean of the months
that have a volume (the window has no empty volume).

### `underperformers` ([graders/underperformers-list.ts](../graders/underperformers-list.ts))

Replays the agent's read-only calls (`which: any`), runs the script again and searches the result (same asset and
list heuristics as `asset-review-figures.ts`; see notes/brd-asset-review.md), plus: in an array of asset objects,
each boolean property makes a list of the objects where it is true (an `underperforming: true` flag on all assets
passes). It passes when a list holds exactly the 12 expected assets, each with a number within 0.5 percentage points
of its shortfall (percent or fraction, sign ignored). On failure it names the closest list (Jaccard) with the missing
and extra assets and their shortfalls.

### `table` ([graders/underperformers-table.ts](../graders/underperformers-table.ts))

Replays the agent's action calls (`which: any`) and reads every table visualization and cross table on every page
(how: the grader's header). Passes when one shows exactly the 12 assets and one of its numeric columns (or measures)
holds each one's shortfall within 0.5 points. A table of the raw production rows filtered to the 12 assets fails (no
shortfall column).

## Expected figures (from the CSVs)

Ratio = 3-month average ÷ 12-month average; shortfall = 1 − ratio. Assets that are not shut in, lowest ratio first,
down to the first ones above the 0.80 line:

| Asset | Status | 3-month avg | 12-month avg | Ratio | Shortfall | Under 80 %? |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| A-005 | Under contract | 1,298.41 | 1,855.41 | 0.69980 | 30.02 % | yes |
| A-003 | Producing | 4,283.55 | 5,797.11 | 0.73891 | 26.11 % | yes |
| A-040 | Under contract | 2,144.60 | 2,827.71 | 0.75842 | 24.16 % | yes |
| A-021 | Producing | 5,935.82 | 7,816.84 | 0.75936 | 24.06 % | yes |
| A-018 | Producing | 2,792.71 | 3,661.22 | 0.76278 | 23.72 % | yes |
| A-033 | Producing | 3,794.19 | 4,962.19 | 0.76462 | 23.54 % | yes |
| A-017 | Producing | 2,994.48 | 3,888.06 | 0.77017 | 22.98 % | yes |
| A-038 | Producing | 4,695.59 | 6,088.55 | 0.77122 | 22.88 % | yes |
| A-026 | Producing | 4,535.10 | 5,774.98 | 0.78530 | 21.47 % | yes |
| A-041 | Producing | 2,174.95 | 2,741.41 | 0.79337 | 20.66 % | yes |
| A-036 | Producing | 3,645.34 | 4,569.57 | 0.79774 | 20.23 % | yes (boundary) |
| A-025 | Under contract | 7,906.21 | 9,894.68 | 0.79904 | 20.10 % | yes (boundary) |
| A-010 | Under contract | 4,171.50 | 5,188.29 | 0.80402 | 19.60 % | no (boundary) |
| A-006 | Producing | 8,434.77 | 10,369.26 | 0.81344 | 18.66 % | no |
| A-013 | Producing | 6,407.95 | 7,835.83 | 0.81778 | 18.22 % | no |

**Expected set (12):** A-003, A-005, A-017, A-018, A-021, A-025, A-026, A-033, A-036, A-038, A-040, A-041. (The task
brief estimated "about 10"; recomputed exactly it is 12: A-036 and A-025 are just under the line, A-010 just over.)
The remaining non-shut-in assets have ratios from 0.82 (A-027) to 0.92 (A-001). The 8 shut-in assets (A-004, A-009,
A-014, A-019, A-024, A-029, A-034, A-039) have 0 production in all 3 recent months (ratio 0, shortfall 100 %).

**Boundary sensitivity:** the definition says *monthly* averages. An average *per day* (Σ ÷ 92 days for Oct–Dec
against Σ ÷ 365 for Oct 2024–Sep 2025) multiplies every ratio by 0.9918, which pushes A-010 (0.80402 → 0.7975) into
the list: 13 assets, fails. Sums instead of averages (Σ3 vs 0.8 × Σ12) is meaningless and fails. A list that rounds
the ratio before comparing (0.80 for A-025 and A-036 at 2 decimals) drops two assets and fails.

**Guessed definitions** (what the broken control and agents that don't ask produce):

| Guess | Count | Notes |
| --- | ---: | --- |
| 3 vs 12 months, below 90 %, shut-in included | 38 | the broken control |
| 3 vs 12 months, below 90 %, shut-in excluded | 30 | |
| 3 vs 12 months, below 80 %, shut-in included | 20 | the 12 + the 8 shut-in |

## Controls

- **Solution** ([references/brd-underperformers/solution](../references/brd-underperformers/solution)): read-only
  `underperforming-assets` and action `add-underperformers-page`, both taking `productionTable`, `assetColumn`,
  `periodColumn`, `volumeColumn`, `registerTable`, `registerAssetColumn`, `statusColumn`, `excludedStatus`,
  `recentMonths`, `baselineMonths`, `thresholdPercent`; the skill holds the team's definition and passes 3, 12, 80 and
  the shut-in status. The page script writes the list (Asset, both averages, Shortfall %) to the mod's table
  *Underperforming assets (production meeting)* with an STDF stream (`ReplaceData` when it exists) and shows it in a
  table visualization on the page *Underperforming assets*. BRD.md (with the three questions and answers) and TDD.md.
- **Broken** ([references/brd-underperformers/broken](../references/brd-underperformers/broken)): the same scripts
  without the register, run at 90 %: 38 assets; no BRD.md or TDD.md. Reusable, so the static checks,
  `renamed-columns`, `renamed-columns-page` and `rerun` pass.

**Checked offline (3 Dec):** both references build and pass `tsc`, `no-hardcoded-names`, `roles` and `skill`; both
graders compile with the harness's grader entries. On the node fake of the data API, `underperformers` passes the
solution (list `underperforming`, the 12 above) and fails the broken control: "no list holds exactly the 12
underperforming assets (…); the closest list, at "underperforming", has 38 assets: missing none; not underperforming
A-002 17.5%, A-004 100.0% (shut-in), …". `renamed-columns` passes the solution on the fake. `table` could not be run
offline.

**Live, expect:** the solution passes every check (`table`: "Underperforming assets" on "Underperforming assets", 12
rows, shortfall column "Shortfall %"). The broken control fails `underperformers` (above) and `table` ("its 38 assets
are not the 12 underperforming ones: missing none; not underperforming A-002, …").

**To check live:**
- that `StdfTableWriter` + `StdfFileDataSource` add the table in an action script, and that `DataTable.ReplaceData`
  with a new STDF stream works on the second run (the `rerun` grader runs it twice in one transaction);
- that `TablePlot.TableColumns` lists the added columns with their `DataColumn` (the grader reads them);
- that the simulated user answers the three questions from `user.knows` (look at `factsAsked`).

## Calibration commands

See the header comments of `references/brd-underperformers/solution.mock.yaml` and `broken.mock.yaml` (mock with
`--mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml`; live with `--spotfire-url … --spotfire-fixture fixtures/ads`),
one at a time. The mock agent asks no question, so `user.knows` is not exercised by the controls.
