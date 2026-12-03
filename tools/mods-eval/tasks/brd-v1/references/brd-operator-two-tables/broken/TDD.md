# TDD: Production and operating cost per operator, by year

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `operator-production` | skill | When the user asks for production or cost per operator: finds the two tables and the roles, asks for the year, reports the figures, then shows the table. |
| `describe-table` | read-only script | Lists a table's columns and types, to pick the roles (the starter's). |
| `operator-production` | read-only script | Per operator for one year: production, operating cost, share of production; the year's totals; the years in the data; the rows without an operator. |
| `show-operator-production` | action script | Computes the same figures and writes them to the mod's table *Operator production (by year)*, shown as a table on the *Operator production* page. |
| `src/utils/operatorYear.ts` | shared code | The computation both scripts run (one builder). |
| `src/utils/displayTable.ts` | shared code | Writes rows to a table the mod owns, replacing its data when it exists. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | `operatorYear` (both scripts) | `run_verification` of `operator-production` for 2024; totals checked against a sum of the production rows of 2024 |
| R2 | `operatorYear` | the shares add up to 100 % and match production / total |
| R3 | the `year` parameter; the skill asks for it | `run_verification` with 2024 and 2022 |
| R4 | `show-operator-production`; the skill reports the read-only result | `run_verification` of `show-operator-production` with an assertion that the page has one table plot on the mod's table |
| R5 | finds its page and table by name; empties the page and replaces the table's data | running `show-operator-production` twice in one verification: one page, one table |
| R6 | separate key parameters for the two tables; every column a parameter | `run_verification` with the register's key column renamed (e.g. to `well_code`) and passed as such |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `productionTable` | monthly production and cost | data table | one row per asset and month | has an asset key, a month, a volume and a cost | `production_cost` |
| `productionKeyColumn` | the asset identifier | text | production table | repeats once per month; values like the register's key | `asset_id` |
| `monthColumn` | the month of the row | date | production table | first day of each month | `month` |
| `volumeColumn` | volume produced in the month | real (boe) | production table | barrels, boe; may be blank | `volume_boe` |
| `costColumn` | operating cost of the month | real (money) | production table | opex, LOE | `opex_usd` |
| `registerTable` | the asset register | data table | one row per asset | asset key plus attributes (operator, field, status) | `assets` |
| `registerKeyColumn` | the asset identifier | text | register | same values as the production key, maybe another name (`well_code`) | `asset_id` |
| `operatorColumn` | the operating company | text | register | a handful of company names | `operator` |
| `year` | the calendar year | integer | from the user | — | e.g. 2024 |

On other analyses the two key columns may be named differently: the scripts take one key column per table and match
them by value.

## Computations

- The register is read into a map key → operator; each production row of the year (the month's calendar year equals
  `year`) is assigned the operator of its key. Rows whose key the register lacks are counted (`rowsWithoutOperator`)
  and left out (BRD A1).
- Production = Σ volume of the operator's rows (a blank volume adds 0); operating cost = Σ cost of the same rows,
  including those with a blank volume (BRD A2).
- Share = operator's production ÷ Σ production of all operators, × 100 (BRD definition). Rounded to 2 decimals on
  output only. Operators sorted by production, highest first.
- No production row in the year: an error listing the years in the data. No row matching the register: an error.

## Running again

`show-operator-production` finds the page *Operator production* by title and removes its visualizations before adding
the table plot; it finds the table *Operator production (by year)* by name and replaces its data. A new year updates
both; nothing is added.

## Verification

- `operator-production` with `production_cost`, `asset_id`, `month`, `volume_boe`, `opex_usd`, `assets`, `asset_id`,
  `operator`, year 2024: five operators; total production 4,999,798.70 boe; Northstar Resources 1,144,289.65 boe,
  22.89 %.
- `show-operator-production` with the same arguments, twice, with an assertion: one *Operator production* page, one
  table plot, one mod table.
- The same with the register's key column renamed: the same figures.
