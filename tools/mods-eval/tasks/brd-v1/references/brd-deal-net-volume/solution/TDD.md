# TDD: Deal screen by net production

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `deal-screen` | skill | Maps the roles and the asked price's unit, runs **Deal screen**, reports, runs **Add deal screen page**. |
| `deal-screen` | read-only script | Finds the deal by name and computes its figures (`screenDeal` in `src/utils/dealScreen.ts`). |
| `add-deal-screen-page` | action script | Writes the deal's assets to the mod's table *Deal screen (assets)* and shows it with the deal's figures on the *Deal screen* page. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | `deal-screen` (`assets`) | run_verification: the 14 assets the register gives D-101 |
| R2 | `deal-screen` (`assets[].netProduction`) | run_verification; sums of the raw rows × WI |
| R3 | `deal-screen` (`netProduction`, `netPerDay`) | run_verification |
| R4 | `deal-screen` (`dollarsPerFlowingBarrel`) | run_verification: 122.346 $M ÷ (734,354 ÷ 365) |
| R5 | `add-deal-screen-page` | run_verification with a render of the page; the script replaces its table's data and empties its page first |
| R6 | both scripts take the tables and every column as parameters; the skill maps the roles | run_verification with the columns renamed; no column name in `src/` |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `productionTable` | monthly production | data table | one row per asset and month | asset, month and volume columns | `production_cost` |
| `assetColumn` | the asset identifier | text | per row | repeats once per month | `asset_id` |
| `periodColumn` | the row's month | date or integer | per row | dates a month apart, or 1..n | `month` |
| `volumeColumn` | gross production, boe | real | per row | "volume", "boe" | `volume_boe` |
| `registerTable` | the asset register | data table | one row per asset | asset id, WI, deal | `assets` |
| `registerAssetColumn` | the asset identifier | text | per row | same values as `assetColumn` | `asset_id` |
| `workingInterestColumn` | our working interest | real 0–1 | per row | "WI", "working interest" | `WI` |
| `registerDealColumn` | the asset's deal | text | per row | empty for most assets; deal keys | `deal_id` |
| `dealsTable` | the deals | data table | one row per deal | key, name, asked price | `deals` |
| `dealKeyColumn` | the deal's key | text | per row | the register's deal values | `deal_id` |
| `dealNameColumn` | the deal's name | text | per row | descriptive text | `deal_name` |
| `askedPriceColumn` | the asked price | real | per row | "asked", "price" | `asked_price_musd` |
| `askedPriceUnitDollars` | dollars per unit of the asked price | real | — | 1000000 for $M | 1000000 |
| `dealName` | the deal to screen | text | — | the user's words | `Permian bolt-on package` |

Other analyses may keep the working interest on the production rows or the deal on another table; the scripts need
the shape above and say which role is missing.

## Computations

- Window: the 12 latest distinct values of the month column.
- Deal: the deals row whose name equals `dealName` (case and spaces ignored); its assets: the register's rows whose
  deal column equals the deal's key.
- Per asset: gross = Σ volume over the window; net = gross × WI. An asset without a WI is reported, not counted.
- Deal: net = Σ asset net; net per day = net ÷ 365; dollars per flowing barrel = asked price × unit ÷ net per day.
- Rounded when returned: volumes to 1 decimal, per day and dollars to 2.

## Running again

`add-deal-screen-page` writes the deal's rows to *Deal screen (assets)* (`ReplaceData` when the table exists) and
rebuilds the *Deal screen* page: one table visualization and one text area with the deal's figures. Screening another
deal replaces them. Nothing is added to the user's tables.

## Verification

- `deal-screen` on `production_cost`, `assets`, `deals` for *Permian bolt-on package*: 14 assets, net 734,354.1 boe,
  2,011.93 boe/d, $60,810.30 per flowing barrel.
- `add-deal-screen-page` with the same arguments, rendered: 14 rows and the figures.
