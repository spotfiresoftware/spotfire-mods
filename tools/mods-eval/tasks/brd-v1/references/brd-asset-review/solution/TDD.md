# TDD: Monthly asset review

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `asset-review` | skill | Maps the roles, runs **Asset review**, reports it, then runs **Add asset review page**. |
| `asset-review` | read-only script | Computes the review (`computeAssetReview` in `src/utils/assetReview.ts`): window, ranking (gross), portfolio (net to the working interest, producing assets only), shut-in list. |
| `add-asset-review-page` | action script | Adds or rebuilds the *Asset review* page with the ranking's bar chart, from the same computation. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | `asset-review` script (`ranking[].production`, `liftingCost`) | run_verification on the open analysis; figures checked against sums of the raw rows |
| R2 | `asset-review` script (sorted), page script (`SortedBars`) | run_verification: `ranking` is in descending order |
| R3 | `asset-review` script (`portfolio`: net to `workingInterestColumn`, over the assets with `producingStatus`) | run_verification: portfolio figure against the raw rows of the producing assets only, each times its working interest |
| R4 | `asset-review` script (`shutIn`, left out of `ranking`) | run_verification: the 8 shut-in assets of the register, none in the ranking |
| R5 | `add-asset-review-page` | run_verification with a render of the page; the page script finds its page by title and empties it first |
| R6 | both scripts take the tables and every column as parameters; the skill maps the roles | run_verification with the columns renamed; no column name in `src/` |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `productionTable` | monthly production and cost | data table | one row per asset and month | asset, month, volume and cost columns | `production_cost` |
| `assetColumn` | the asset identifier | text | per row | repeats once per month | `asset_id` |
| `periodColumn` | the row's month | date or integer | per row | dates a month apart, or 1..n | `month` |
| `volumeColumn` | production volume, boe | real | per row | "volume", "boe", "production" | `volume_boe` |
| `costColumn` | operating cost, $ | real | per row | "opex", "LOE", "operating" | `opex_usd` |
| `registerTable` | the asset register | data table | one row per asset | asset id, name, status | `assets` |
| `registerAssetColumn` | the asset identifier | text | per row | same values as `assetColumn` | `asset_id` |
| `statusColumn` | the asset's status | text | per row | a few values such as Producing, Shut-in | `status` |
| `shutInStatus` | the status that means shut in | text value | — | one of the status column's values | `Shut-in` |
| `producingStatus` | the status of the producing assets, the only ones the portfolio figure covers | text value | — | one of the status column's values | `Producing` |
| `workingInterestColumn` | our working interest in the asset (net share) | real, 0–1 | register, per row | "WI", "working interest", "net interest"; a fraction per asset | `WI` |

Other analyses may name every one of these differently, use a month number instead of a date, or write the shut-in
and producing statuses another way (e.g. Shut in, Active); the scripts validate each role and return `{ error }` naming it and the candidates.

## Computations

- Window: the 12 latest distinct values of the month column (A1), from the first of them on.
- Per asset, over the window: production = Σ volume; operating cost = Σ cost; lifting cost = Σ cost / Σ volume
  (empty when Σ volume is 0). Empty values count as 0. Rounded to 2 decimals when returned, never before.
- Shut-in: the register's status equals `shutInStatus`; producing: it equals `producingStatus` (case and surrounding
  spaces ignored).
- Ranking: the assets that are not shut in and have production, by lifting cost, highest first (ties by asset).
- Portfolio (BRD definition, finance's rule): Σ (cost × WI) / Σ (volume × WI) over the producing assets only, WI the
  register's working interest of the asset; shut-in, under contract and any other status (or no row in the register)
  are left out. The result lists the statuses left out (`portfolio.statusesLeftOut`) and the producing assets without
  a working interest (`portfolio.withoutWorkingInterest`, left out, BRD A5). The ranking stays gross.

## Running again

`add-asset-review-page` finds the page titled *Asset review*, removes its visuals and adds the bar chart again (on
the production table: categories `<[asset]>`, value `Sum([cost]) / Sum([volume])`, limited to the window and to the
ranked assets, sorted by value). No second page or chart; nothing is added to the user's tables.

## Verification

- `asset-review` on `production_cost` and `assets` (asset_id, month, volume_boe, opex_usd; asset_id, status,
  Shut-in, Producing, WI): 34 ranked assets (26 producing, 8 under contract), highest A-035 20.18, lowest A-021 9.76;
  portfolio 15.03 net over the 26 producing assets (gross it would be 14.94; gross over every asset not shut in 14.91);
  8 shut-in assets.
- `add-asset-review-page` with the same arguments, rendered: one *Asset review* page with one bar chart, 34 bars,
  A-035 first.
