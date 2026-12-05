# TDD: Producing assets and production per field

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `producing-fields` | skill | When the user asks which fields carry the production: finds the two tables, the roles and the producing status value, reports the ranking, then shows the chart. |
| `describe-table` | read-only script | Lists a table's columns and types, to pick the roles (the starter's). |
| `producing-fields` (Producing fields figures) | read-only script | Per field: producing assets, their production over the last 12 months, average per producing asset, rank. |
| `show-producing-fields` | action script | Writes the same figures to the mod's table *Producing fields (last 12 months)* and shows a sorted bar chart of the production on the *Producing fields* page. |
| `src/utils/producingFields.ts` | shared code | The computation, used by both scripts. |
| `src/utils/months.ts` | shared code | Reads the month role as a date or as a month number. |
| `src/utils/columns.ts` | shared code | Finds a role's column, or an error listing the columns that could fill it. |
| `src/utils/displayTable.ts` | shared code | Writes rows to a table the mod owns, replacing its data when it exists. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1, R2 | `producingFields` | `run_verification` of `producing-fields`, against sums of the production rows of the window for the producing assets |
| R3 | `producingFields` sorts; the bar chart's sorted bars | the result's order; `SortedBars` on the chart |
| R4 | `show-producing-fields` | `run_verification` with an assertion: one bar chart on the page, on the mod's table |
| R5 | finds its page by title and its table by name; rebuilds the chart, replaces the table's data | `show-producing-fields` twice in one verification: one page, one chart, one table |
| R6 | the producing status value is a parameter, compared without case or spaces; an unknown value returns the statuses the register has | `run_verification` on a calculated column with the codes (P, SI, UC) and `producingStatus` P: the same figures |
| R7 | every table and column is a parameter | review |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `productionTable` | monthly production | data table | one row per asset and month | an asset, a month and a volume | `production_cost` |
| `assetColumn` | the asset identifier | text | production table | repeats once per month | `asset_id` |
| `monthColumn` | the month of the row | date or integer | production table | first days of months, or 1, 2, 3, … | `month` |
| `volumeColumn` | volume produced in the month | real (boe) | production table | barrels, boe; may be blank or zero | `volume_boe` |
| `registerTable` | the asset register | data table | one row per asset | asset key plus attributes | `assets` |
| `registerKeyColumn` | the asset identifier | text | register | the production table's asset values; may be named differently | `asset_id` |
| `fieldColumn` | the asset's field | text | register | a few field names | `field` |
| `statusColumn` | the asset's operating status | text | register | a few values: words (Producing, Shut-in, Under contract) or codes (P, SI, UC) | `status` |
| `producingStatus` | the value that marks a producing asset | text (a value, not a column) | — | the status value meaning producing, as this register writes it | `Producing` (`P` where coded) |

## Computations

- The producing assets: the register's rows whose status equals `producingStatus`, trimmed and without case. None: an
  error listing the register's statuses. Each keeps its field.
- Month key: for a date, year × 12 + month − 1; for a number, the number. The window is the 12 largest keys of the
  whole production table. Fewer than 12 months: an error.
- Per field: production = Σ volume of its producing assets' rows in the window (blank adds 0, A1); producing assets =
  the number of its producing assets on the register (A2); average = production ÷ producing assets.
- Ranked by production, largest first; ties by field name. Rounded to 2 decimals on output only.

## Running again

`show-producing-fields` finds the table *Producing fields (last 12 months)* by name and replaces its data, and the
page *Producing fields* by title, whose visualizations it removes before adding the bar chart: one table, one page,
one chart.

## Verification

- `producing-fields` with `production_cost`, `asset_id`, `month`, `volume_boe`, `assets`, `asset_id`, `field`,
  `status`, `Producing`: 8 fields, 26 producing assets; Bakken Deep first (4 assets, 413,049.46 boe, 103,262.37 per
  asset), Eagle Hollow last (3 assets, 88,274.43 boe).
- The same with the status as codes (a calculated column `case [status] when "Producing" then "P" …`) and `P`: the
  same figures.
- `show-producing-fields` with the same arguments, twice, with an assertion: one page, one sorted bar chart, one table.
