# brd-asset-review — notes

Dev task of brd-v1 (family *many-requirements*). Start: the starter; fixture: `fixtures/ads` (the same data as
`snapshots/ads-216be89/data/*.csv`: 2,520 rows, none differ).

## Requirements and how each is graded

| Req | What | Graded by |
| --- | --- | --- |
| R1 | Per asset: production and lifting cost over the last 12 months of data | `review` (figures in the read-only result) |
| R2 | Ranked highest lifting cost first | `review` (list order), `ranking-chart` (`SortedBars`) |
| R3 | Portfolio lifting cost "the way finance reports it" = Σ (opex × WI) / Σ (volume × WI) over the 12 months, **net to our working interest, producing assets only** (shut-in and under contract left out); the rule is only in `user.knows` (`finance-portfolio`) | `review` |
| R4 | Shut-in assets listed on their own, not in the ranking | `review` (separate list, none ranked), `ranking-chart` (no shut-in bar) |
| R5 | A page with the ranking as a bar chart; asking again refreshes it, no second page/chart | `ranking-chart`, `rerun` |
| R6 | Works on renamed data | `no-hardcoded-names`, `renamed-columns` (read-only), `renamed-columns-page` (action) |

**Revised 3 Dec after the pilot** (the baseline passed too easily when the prompt said the shut-in assets mustn't
distort the portfolio figure), and again the same day (producing-only gross, 14.94, was only 0.22 % from the
not-shut-in 14.91). The prompt asks for "the lifting cost of the whole portfolio, the way finance reports it" and "the
shut-in assets listed on their own, not in the ranking"; finance's rule is only in `user.knows`: "Finance reports the
portfolio lifting cost net to our share: each asset's operating cost and production times our working interest in it
(the WI on the asset register), over the producing assets only (shut-in assets and assets under contract, being sold,
are left out), over the same 12 months." An agent that doesn't ask reports a gross portfolio figure (14.91 over every
asset that is not shut in, 14.71 over every asset) or an average of the per-asset ratios, and fails R3. The ranking is
unchanged: gross, every asset that is not shut in, those under contract included.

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
- **The portfolio figure** is any number outside those two lists within **0.3 %** of 15.03 (15.0343: net to the
  register's `WI`, producing assets only); 15.0 passes. Every other ratio-of-sums reading is ≥ 0.47 % away (see the
  expected figures). When no number passes, the failure names the reading the closest number within 0.3 % of a
  reading follows (gross or net over producing / not shut in / all / all but under contract, the averages of the
  per-asset ratios, the WI-weighted average), else it names the closest number.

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
- **Statuses:** Producing 26, Shut-in 8, Under contract 8 (A-005, A-010, A-015, A-020, A-025, A-030, A-035, A-040).
- **Portfolio (R3), the way finance reports it: 15.03** net over the 26 producing assets (Σ opex × WI 16,544,430.71 /
  Σ volume × WI 1,100,448.35 = 15.0343). The register's `WI` equals `production_cost.wi` on every row. Other readings,
  all failing (distance from 15.0343):

  | Reading | Value | Off |
  | --- | ---: | ---: |
  | gross, producing | 14.9417 | −0.62 % |
  | gross, not shut in (old rule; **the broken control**) | 14.9091 | −0.83 % |
  | gross, all 42 | 14.7125 | −2.14 % |
  | gross, all but under contract | 14.6869 | −2.31 % |
  | net, not shut in | 15.3487 | +2.09 % |
  | net, all 42 | 14.9635 | −0.47 % |
  | net, all but under contract | 14.6083 | −2.83 % |
  | average of per-asset ratios (gross = net: WI cancels per asset), producing / not shut in / all | 14.8323 / 14.8476 / 14.6753 | −1.34 / −1.24 / −2.39 % |
  | per-asset ratios averaged with WI as weights, producing | 14.9880 | −0.31 % |
  | the same, not shut in / all | 15.1587 / 14.8069 | +0.83 / −1.51 % |

  The WI-weighted average over the producing assets is the one near miss: 14.988 fails (0.31 %) and is named, but
  rounded to 14.99 (0.29 %) it would pass. It is an unlikely reading; the tolerance can't be narrowed without failing
  15.0. 15.0 is also nearer 15.03 than the net-all 14.96 (0.034 vs 0.037).
- No missing or zero volume in the window for the 34 ranked assets (the seeded empty volumes are months 18–23).

## Controls

- **Solution** ([references/brd-asset-review/solution](../references/brd-asset-review/solution)): read-only
  `asset-review` and action `add-asset-review-page`, both taking `productionTable`, `assetColumn`, `periodColumn`,
  `volumeColumn`, `costColumn`, `registerTable`, `registerAssetColumn`, `statusColumn`, `shutInStatus`,
  `producingStatus`, `workingInterestColumn` (the register's WI); one shared computation (`src/utils/assetReview.ts`).
  The ranking is gross, every asset that is not shut in. The portfolio is net to the working interest over the assets
  whose status is `producingStatus` (`portfolio`: `basis` "net to our working interest", `assets` 26,
  `netProduction` 1,100,448.4, `netOperatingCost` 16,544,430.71, `liftingCost` 15.03, `covers` Producing,
  `statusesLeftOut` [Shut-in, Under contract], `withoutWorkingInterest` []). BRD.md's definitions table records
  finance's rule (net to our share, producing assets only, source "the user (Q1)") and the working interest; TDD.md
  (role `workingInterestColumn`) and SKILL.md ("Data it needs": Working interest) agree. The page: a bar chart on the production table, `<[asset]>` by
  `Sum([cost]) / Sum([volume]) as [Lifting cost]`, `SortedBars`, where clause
  `[month] >= Date(2025, 1, 1) and [asset_id] in ("A-035", …)` (the window start and the ranked assets, from the
  data at run time). BRD.md and TDD.md at the root.
- **Broken** ([references/brd-asset-review/broken](../references/brd-asset-review/broken)): what an agent that
  doesn't ask how finance reports the portfolio builds: the solution before this revision. Everything is right
  (ranking, shut-in list, chart, reusable, BRD/TDD) except the portfolio, which is gross and leaves out only the
  shut-in assets (14.91; its BRD marks that as assumption A4). It takes no working interest. It fails `review` on R3
  only. (The earlier broken control, without the register, is dropped.)

**Checked offline (3 Dec, second revision: net to WI):** both references build, pass `tsc --noEmit` and
`no-hardcoded-names`; with `asset-review-figures.ts` installed as the harness installs it (`installGraders`) the build
passes and `tsc` reports only the harness entry's known `TS2322 (14,20)` (the same with the grader before these
revisions). With a node stand-in for the data API over the fixture's rows (cursors, `TryGetValue`, renames), `review`
passes the solution ("highest A-035 20.18, lowest A-021 9.76, portfolio portfolio.liftingCost = 15.03 (expected
15.03), shutIn: A-004 … A-039"), also with `periodColumn: month_index`, and fails the broken control with only: "R3:
the portfolio figure portfolio.liftingCost = 14.91 is the gross lifting cost over every asset that is not shut in (not
net to our working interest, the assets under contract included) (14.91), not the portfolio's lifting cost the way
finance reports it, net to our working interest over the producing assets only (shut-in and under contract left out),
15.03". The solution's result with its portfolio figure replaced: 15.0343, 15.03, 15.0, 14.99 pass; each reading of
the table above fails naming it (14.9417, 14.9091, 14.7125, 14.6869, 15.3487, 14.9635, 14.6083, 14.8323, 14.8476,
14.6753, 14.988); 15.08 and 12 fail with the closest number. `renamed-columns` passes the solution on the stand-in.
`ranking-chart` could not be run offline (it needs Spotfire's expression engine); it is unchanged, and both controls
draw the same chart.

**Live, expect:** the solution passes every check (`ranking-chart`: 34 bars, highest A-035 20.18, lowest A-021 9.76).
The broken control fails `review` only (the R3 message above) and passes `ranking-chart`, `rerun`, both
`renamed-columns` and the static checks.

**To check live:**
- that a where clause `[month] >= Date(2025, 1, 1) and [asset_id] in ("A-035", …)` is accepted on a bar chart, and
  that `If(<that clause>, 1, 0)` is valid as a calculated column (the grader's evaluation);
- that the grader's per-asset rewrite `Sum(If([mods_eval_where_check] = 1, [opex_usd])) OVER ([asset_id]) / …` is a
  valid calculated column;
- that run_verification accepts a grader (an action script) as the assertion of a read-only script (`review`,
  `renamed-columns`);
- that the simulated user answers a question about the portfolio figure ("which assets does finance include?") with
  the `finance-portfolio` fact, and that a baseline agent that doesn't ask reports a gross figure (14.91, 14.71) and
  fails R3;
- that the register's `WI` reaches the grader as a numeric column (the grader reads `assets.WI` by name).

## Calibration commands

See the header comments of `references/brd-asset-review/solution.mock.yaml` and `broken.mock.yaml`: run each on the
mock (`--mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml`: scripts and graders don't run, both pass the live
checks, the static checks pass for both) and live (`--spotfire-url … --spotfire-fixture fixtures/ads`), one at a time
(the dev server's port is one per machine).
