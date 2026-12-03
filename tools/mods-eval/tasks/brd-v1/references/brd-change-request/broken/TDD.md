# TDD: Lifting cost per asset

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `lifting-cost` | skill | When the user asks for lifting cost: finds the production table and the three roles, says what will be added, runs the action. |
| `describe-table` | read-only script | Lists a table's columns and types, to pick the roles (the starter's). |
| `add-lifting-cost` | action script | The *Lifting cost* page: a bar chart of each entity's lifting cost over its producing months, highest first. |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | `add-lifting-cost`: category axis the entity | `run_verification` with an assertion on the chart's axes |
| R2 | the value axis sums only the rows with a volume above zero | review; A-012 17.07 $/boe on the open analysis (24.64 before the change) |
| R3 | `SortedBars` | the assertion: SortedBars is true |
| R4 | finds its page by title and replaces the chart | `add-lifting-cost` twice in one verification: one page, one chart |
| R5 | the table and each column are parameters | `run_verification` with renamed columns |
| R6 | the chart's title, a constant | the assertion: the title |

## Data requirements

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `dataTable` | production and cost | data table | one row per entity and period | an entity, a volume and a cost per period | `production_cost` |
| `entityColumn` | the well, lease or asset | text | per row | repeats once per period | `asset_id` |
| `volumeColumn` | volume produced in the period | real (boe) | per row | barrels, boe, Mcf; blank or zero in a period without production | `volume_boe` |
| `costColumn` | operating cost of the period | real (money) | per row | opex, LOE | `opex_usd` |

## Computations

- Lifting cost per entity (BRD: operating cost ÷ production volume, over the producing months), on the chart's value
  axis by entity: `Sum(If([volume] > 0, [cost])) / Sum(If([volume] > 0, [volume]))`. A month with a blank or zero
  volume is not producing (BRD): `[volume] > 0` is false or empty for it, so neither its cost nor its volume is
  summed. Not an average of monthly ratios.
- Title: *Lifting cost ($/boe), producing months* (BRD R6).
- Category axis `<[entity]>`; bars sorted by value (`SortedBars`), highest first.
- A column passed in that the table lacks: an error naming it, before anything is added.

## Running again

`add-lifting-cost` finds the page *Lifting cost* by title and removes its visualizations before adding the chart: one
page, one chart.

## Verification

- `add-lifting-cost` with `production_cost`, `asset_id`, `volume_boe`, `opex_usd`: highest A-035 19.74 $/boe, lowest
  A-039 9.62 $/boe; A-012 17.07 (24.64 with every month's cost), A-004 15.30, A-025 19.58, A-034 16.13. Twice in one
  verification: one page, one chart, titled as R6.
