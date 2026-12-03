# TDD: Monthly production trend of a field

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `field-trend` | skill | When the user asks for a field's trend: finds the two tables and the roles, reports the figures, then shows the chart. |
| `describe-table` | read-only script | Lists a table's columns and types, to pick the roles (the starter's). |
| `field-trend` (Field trend figures) | read-only script | The field's assets, total production, production in the first and last 12 months of the data, and the change in percent. |
| `show-field-trend` | action script | The *Field production trend* page: a line chart of the field's monthly production, one line per asset. |
| `src/utils/fieldTrend.ts` | shared code | The computation and the field's assets, used by both scripts. |
| `src/utils/months.ts` | shared code | Reads the month role as a date or as a month number. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | `show-field-trend` | `run_verification` with an assertion: one line chart on the page, colored by the asset column, limited to the field's assets |
| R2, R3 | `fieldTrend` (read-only script) | `run_verification` of `field-trend` for Eagle Hollow, against sums of the production rows |
| R4 | the `field` parameter; the skill asks when it's missing or unknown | an unknown field returns the list of fields |
| R5 | finds its page by title and replaces the chart | `show-field-trend` run twice in one verification: one page, one chart |
| R6 | `monthReader` takes a date or a number; the chart's X axis follows | `run_verification` with the month number column (`month_index`) as the month: the same figures |
| R7 | every table and column is a parameter | `run_verification` with other column names (review) |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `productionTable` | monthly production | data table | one row per asset and month | an asset, a month and a volume | `production_cost` |
| `assetColumn` | the asset identifier | text | production table | repeats once per month | `asset_id` |
| `monthColumn` | the month of the row | date **or** integer | production table | first days of months, or 1, 2, 3, … from the start of the data | `month` (date); `month_index` (number) |
| `volumeColumn` | volume produced in the month | real (boe) | production table | barrels, boe; may be blank | `volume_boe` |
| `registerTable` | the asset register | data table | one row per asset | asset key plus attributes | `assets` |
| `registerKeyColumn` | the asset identifier | text | register | the production table's asset values; may be named differently | `asset_id` |
| `fieldColumn` | the asset's field | text | register | a few field names | `field` |
| `field` | the field asked for | text | from the user | a value of the field column | e.g. `Eagle Hollow` |

On colleagues' analyses the month may be only a month number: the scripts accept either type and never use date
functions on a number.

## Computations

- Month key: for a date, year × 12 + month − 1; for a number, the number. The months of the data are the distinct
  keys of the whole production table, sorted; first window = the 12 smallest, last window = the 12 largest (BRD A2).
  Fewer than 24 months: an error.
- The field's assets: register rows whose field equals the field asked for (case and spaces ignored).
- Total = Σ volume of the field's assets over all months; first-12 and last-12 = Σ over each window; a blank volume
  adds 0 (A1). Change % = (last − first) ÷ first × 100 (BRD definition), rounded to 2 decimals on output.
- Chart: on the production table, where clause `asset in (the field's assets)`; X `<BinByDateTime([month],"Year.Month",1)>`
  for a date, `<[month number]>` for a number; Y `Sum([volume])`; color by asset.

## Running again

`show-field-trend` finds the page *Field production trend* by title and removes its visualizations before adding the
chart: one page, one chart, whatever the field.

## Verification

- `field-trend` with `production_cost`, `asset_id`, `month`, `volume_boe`, `assets`, `asset_id`, `field`,
  Eagle Hollow: 5 assets; total 2,540,862.19 boe; first 12 months 926,924.70; last 12 months 219,350.63; change
  −76.34 %. The same with `month_index` as the month: the same figures.
- `show-field-trend` with the same arguments, twice, with an assertion that the page has one line chart.
