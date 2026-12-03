# TDD: Underperforming assets for the production meeting

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `underperformers` | skill | Holds the team's definition; maps the roles, runs **Underperforming assets**, reports, runs **Add underperformers page**. |
| `underperforming-assets` | read-only script | Applies the definition (`findUnderperformers` in `src/utils/underperformers.ts`); returns the list with shortfalls. |
| `add-underperformers-page` | action script | Writes the same list to the mod's table *Underperforming assets (production meeting)* and shows it on the *Underperforming assets* page. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | `underperforming-assets` (`underperforming`) | run_verification; the list checked against averages of the raw rows |
| R2 | `underperforming-assets` (`shortfallPercent`), the page's *Shortfall %* column | run_verification |
| R3 | both scripts (`excludedStatus`), the skill passes the shut-in status | run_verification: the 8 shut-in assets are in `excluded` |
| R4 | `add-underperformers-page` | run_verification with a render of the page; the script replaces its table's data and empties its page first |
| R5 | both scripts take the tables and every column as parameters; the skill maps the roles | run_verification with the columns renamed; no column name in `src/` |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `productionTable` | monthly production | data table | one row per asset and month | asset, month and volume columns | `production_cost` |
| `assetColumn` | the asset identifier | text | per row | repeats once per month | `asset_id` |
| `periodColumn` | the row's month | date or integer | per row | dates a month apart, or 1..n | `month` |
| `volumeColumn` | production volume | real | per row | "volume", "boe", "production" | `volume_boe` |
| `registerTable` | the asset register | data table | one row per asset | asset id, status | `assets` |
| `registerAssetColumn` | the asset identifier | text | per row | same values as `assetColumn` | `asset_id` |
| `statusColumn` | the asset's status | text | per row | a few values such as Producing, Shut-in | `status` |
| `excludedStatus` | the status left out | text value | — | the shut-in value of the status column | `Shut-in` |
| `recentMonths`, `baselineMonths`, `thresholdPercent` | the definition | integer, integer, real | — | from the skill: 3, 12, 80 | — |

## Computations

- Months: the `recentMonths + baselineMonths` latest distinct values of the month column; the last `recentMonths`
  are recent, the ones before the baseline.
- Per asset: recent average = mean of its recent monthly volumes; baseline average = mean of its baseline volumes
  (months without a value left out, A2).
- Underperforming: baseline average > 0 and recent ÷ baseline < `thresholdPercent` / 100, the asset's status not
  `excludedStatus`. Shortfall % = (1 − recent ÷ baseline) × 100, rounded to 1 decimal when returned.
- Order: largest shortfall first.

## Running again

`add-underperformers-page` writes the rows to the table *Underperforming assets (production meeting)*: replaces its
data when it exists (`ReplaceData`), adds it otherwise. It finds the page *Underperforming assets* by title, removes its
visuals and adds one table visualization of all the table's columns. Nothing is added to the user's tables.

## Verification

- `underperforming-assets` on `production_cost` and `assets` (asset_id, month, volume_boe; asset_id, status,
  Shut-in; 3, 12, 80): 34 assets checked, 12 underperforming, from A-005 30.0 % to A-025 20.1 %; 8 excluded.
- `add-underperformers-page` with the same arguments, rendered: 12 rows.
