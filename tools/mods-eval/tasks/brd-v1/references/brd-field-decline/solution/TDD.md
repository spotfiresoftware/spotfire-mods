# TDD: Annual production decline per field

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `field-decline` | skill | When the user asks about field decline: finds the two tables and the roles, reports the ranking, then shows the chart. |
| `describe-table` | read-only script | Lists a table's columns and types, to pick the roles (the starter's). |
| `field-decline` (Field decline figures) | read-only script | Per field: production in the 12 months before and the last 12 months, decline %, rank. |
| `show-field-decline` | action script | Writes the same figures to the mod's table *Field decline (last 12 months)* and shows a sorted bar chart of the decline on the *Field decline* page. |
| `src/utils/fieldDecline.ts` | shared code | The computation, used by both scripts. |
| `src/utils/months.ts` | shared code | Reads the month role as a date or as a month number. |
| `src/utils/displayTable.ts` | shared code | Writes rows to a table the mod owns, replacing its data when it exists. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | `fieldDecline` | `run_verification` of `field-decline`, against sums of the production rows of the two windows |
| R2 | `fieldDecline` sorts; the bar chart's sorted bars | the result's order; `SortedBars` on the chart |
| R3 | `show-field-decline` | `run_verification` with an assertion: one bar chart on the page, on the mod's table |
| R4 | finds its page by title and its table by name; rebuilds the chart, replaces the table's data | `show-field-decline` twice in one verification: one page, one chart, one table |
| R5 | `monthReader` takes a date or a number | `run_verification` with the month number column (`month_index`): the same figures |
| R6 | every table and column is a parameter | review |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `productionTable` | monthly production | data table | one row per asset and month | an asset, a month and a volume | `production_cost` |
| `assetColumn` | the asset identifier | text | production table | repeats once per month | `asset_id` |
| `monthColumn` | the month of the row | date **or** integer | production table | first days of months, or 1, 2, 3, … from the start of the data | `month` (date); `month_index` (number) |
| `volumeColumn` | volume produced in the month | real (boe) | production table | barrels, boe; may be blank or zero | `volume_boe` |
| `registerTable` | the asset register | data table | one row per asset | asset key plus attributes | `assets` |
| `registerKeyColumn` | the asset identifier | text | register | the production table's asset values; may be named differently | `asset_id` |
| `fieldColumn` | the asset's field | text | register | a few field names | `field` |

## Computations

- Month key: for a date, year × 12 + month − 1; for a number, the number. The months of the data are the distinct keys
  of the whole production table, sorted; last window = the 12 largest, previous window = the 12 before them (BRD A2).
  Fewer than 24 months: an error.
- Each production row gets the field of its asset from the register; rows without one are counted and left out.
- Per field: previous = Σ volume over the previous window, last = Σ volume over the last window (blank adds 0, A1);
  decline % = (1 − last ÷ previous) × 100 (BRD definition); previous = 0 gives no decline (ranked last). Per field,
  never an average of per-asset declines.
- Ranked by decline, largest first; ties by field name. Rounded to 2 decimals on output only.

## Running again

`show-field-decline` finds the table *Field decline (last 12 months)* by name and replaces its data, and the page
*Field decline* by title, whose visualizations it removes before adding the bar chart: one table, one page, one chart.

## Verification

- `field-decline` with `production_cost`, `asset_id`, `month`, `volume_boe`, `assets`, `asset_id`, `field`: 8 fields;
  steepest Eagle Hollow 39.11 % (360,226.35 → 219,350.63 boe), least Gulfport Shelf 26.90 %. The same with
  `month_index`: the same figures.
- `show-field-decline` with the same arguments, twice, with an assertion: one page, one sorted bar chart, one table.
