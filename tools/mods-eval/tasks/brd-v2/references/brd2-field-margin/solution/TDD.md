# TDD: Field margin for the budget review

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `field-margin` | skill | When the user asks about field margins: finds the two tables and the roles, reports the ranking, then shows the table. |
| `describe-table` | read-only script | Lists a table's columns and types, to pick the roles (the starter's). |
| `field-margin` (Field margin figures) | read-only script | Per field: revenue at the budget price, operating cost, margin ($ and %), rank. |
| `show-field-margin` | action script | Writes the same figures to the mod's table *Field margin (last 12 months)* and shows it as a table on the *Field margin* page. |
| `src/utils/fieldMargin.ts` | shared code | The computation, used by both scripts. |
| `src/utils/months.ts` | shared code | Reads the month role as a date or as a month number. |
| `src/utils/columns.ts` | shared code | Finds a role's column, or an error listing the columns that could fill it. |
| `src/utils/tablePage.ts` | shared code | Writes rows to a table the mod owns (replacing its data when it exists) and the page with its table plot. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | `fieldMargin` | `run_verification` of `field-margin`, against sums of the production rows of the window |
| R2 | `fieldMargin` sorts; the table's rows in rank order | the result's order |
| R3 | `show-field-margin` | `run_verification` with an assertion: one table plot on the page, on the mod's table |
| R4 | finds its page by title and its table by name; rebuilds the plot, replaces the table's data | `show-field-margin` twice in one verification: one page, one plot, one table |
| R5 | every table and column is a parameter | review |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `productionTable` | monthly production, cost and prices | data table | one row per asset and month | an asset, a month, a volume, costs, prices | `production_cost` |
| `assetColumn` | the asset identifier | text | production table | repeats once per month | `asset_id` |
| `monthColumn` | the month of the row | date or integer | production table | first days of months, or 1, 2, 3, … | `month` |
| `volumeColumn` | volume produced in the month | real (boe) | production table | barrels, boe; may be blank or zero | `volume_boe` |
| `operatingCostColumn` | the month's operating cost | real ($) | production table | dollars, every month; not capital (one-off) or abandonment (at the end) | `opex_usd` |
| `budgetPriceColumn` | the budget deck's oil price | real ($/bbl) | production table | the lowest of the decks' oil prices, the corporate low / planning deck; not the differential | `oil_price_corp_low_usd_bbl` |
| `registerTable` | the asset register | data table | one row per asset | asset key plus attributes | `assets` |
| `registerKeyColumn` | the asset identifier | text | register | the production table's asset values; may be named differently | `asset_id` |
| `fieldColumn` | the asset's field | text | register | a few field names | `field` |

## Computations

- Month key: for a date, year × 12 + month − 1; for a number, the number. The window is the 12 largest keys of the
  whole production table. Fewer than 12 months: an error.
- Each production row of the window gets the field of its asset from the register; rows without one are counted and
  left out.
- Per field: revenue = Σ volume × budget price (no differential); cost = Σ operating cost (blank adds 0, A2);
  margin $ = revenue − cost; margin % = 100 × margin ÷ revenue (no revenue: no margin, ranked last). Sums per field,
  never an average of per-asset margins.
- Ranked by margin %, largest first; ties by field name. Rounded to 2 decimals on output only.

## Running again

`show-field-margin` finds the table *Field margin (last 12 months)* by name and replaces its data, and the page
*Field margin* by title, whose visualizations it removes before adding the table plot: one table, one page, one plot.

## Verification

- `field-margin` with `production_cost`, `asset_id`, `month`, `volume_boe`, `opex_usd`, `oil_price_corp_low_usd_bbl`,
  `assets`, `asset_id`, `field`: 8 fields; best Gulfport Shelf 79.07 % (revenue $44.93 M, cost $9.40 M), worst
  Cimarron Ridge 73.68 %.
- `show-field-margin` with the same arguments, twice, with an assertion: one page, one table plot, one table.
