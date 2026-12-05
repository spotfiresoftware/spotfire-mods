# Field margin

Use this skill when the user asks how the fields compare on margin: *"each field's margin"*, *"which fields have the
best margin"*, *"rank the fields by margin"*.

## Data it needs

- **Production table:** one row per asset and month, with the production volume, the operating cost and the month's
  oil prices.
- **Asset:** the column of the production table that identifies the asset (well, lease), text.
- **Month:** the column of the production table that gives the month: a date (the first day of the month), or a
  month number counted from the start of the data (1, 2, 3, …). Prefer the date when there are both.
- **Production volume:** the volume produced in that month (barrels of oil equivalent or barrels), a number.
- **Operating cost:** the month's operating cost (lease operating expense) in dollars, a number. Not capital
  spending, not abandonment cost.
- **Budget oil price:** the month's oil price of the budget deck, in dollars per barrel: the corporate low (planning)
  deck. Not the strip, market or futures price, not a high case, and not the differential (a small number, a few
  dollars, taken off the benchmark price elsewhere: it is not used here).
- **Asset register:** a second table with one row per asset and its attributes.
- **Asset key (register):** the column of the register that identifies the asset, with the same values as the
  production table's asset column; its name may differ.
- **Field:** the column of the register with the asset's field (basin, area), text.

When more than one column could fill a role, or none clearly does (e.g. the table has several oil prices and none
is clearly the budget deck), ask the user which to use.

## How the figures are formed

- Revenue: each month's volume times that month's budget oil price, as it is (no differential taken off), summed
  over the field's assets and the last 12 months of the data.
- Margin: revenue minus operating cost, in dollars and as a percentage of revenue. The fields are ranked by the
  percentage, best first.

## Instructions

1. Find the production table and the asset register. Run **Describe table** on each and pick the column for each
   role above by its meaning and data type, not its name.
2. Run **Field margin figures** with the two tables and the columns. If the result has an `error`, tell the user what
   it says and ask what to use.
3. Tell the user, from the result as it is: the months covered (`window`), that revenue is at the budget price, then
   the fields in the order of `fields` (best margin first), each with its revenue, operating cost and margin in
   percent. If `rowsWithoutField` or `rowsWithoutPrice` is above zero, say how many production rows were left out of
   the fields or had no price.
4. Unless the user asked only for the figures, say that a *Field margin* page with that table will be added (or
   refreshed, if it is there). Then run **Show field margin** with the same arguments. Asking again refreshes the
   same table; it doesn't add a second one.
5. If changes to the analysis are not allowed, say that the table needs the assistant to be allowed to edit, and give
   the figures from step 3 only.
