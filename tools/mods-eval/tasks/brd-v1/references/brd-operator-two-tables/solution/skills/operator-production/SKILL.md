# Operator production

Use this skill when the user asks how much each operator produced and spent in a year: *"production and opex by
operator for 2024"*, *"each operator's share of last year's production"*, *"the operator table for the partner
meeting"*.

## Data it needs

- **Production table:** one row per asset and month, with the production volume and the operating cost.
- **Asset key (production table):** the column of the production table that identifies the asset (well, lease), text.
- **Month:** the date column of the production table that gives the month of each row.
- **Production volume:** the volume produced in that month (barrels of oil equivalent or barrels), a number.
- **Operating cost:** what operating the asset cost in that month (lease operating expense), a number in money.
- **Asset register:** a second table with one row per asset and its attributes.
- **Asset key (register):** the column of the register that identifies the asset. It holds the same identifiers as
  the production table's key but is often named differently (one table says asset, the other well code): match the
  two by their values, not their names.
- **Operator:** the column of the register with the company that operates the asset, text.
- **Year:** the fiscal year the user asks about. A year is a fiscal year, April to March, named for the year it ends:
  2025 means April 2024 to March 2025. If the user gives a range of months instead, or says "calendar year", tell them
  the figures are for fiscal years and which months the year they name covers.

When more than one column could fill a role, or none clearly does, ask the user which to use. If the operator is on
the production table itself, ask the user which table to use as the register.

## Instructions

1. Find the production table and the asset register. Run **Describe table** on each and pick the columns for each
   role above by their meaning and data type, not their names.
2. If the user did not say which year, ask. Don't assume the latest one. "Last year" is the last complete fiscal year.
3. Run **Operator production** with the two tables, the column of each role exactly as Describe table returned it,
   and the fiscal year. If the result has an `error`, tell the user what it says (a missing column, a fiscal year
   without data and the fiscal years there are) and ask what to use.
4. Tell the user the figures from the result, as they are: the fiscal year and its months (`period.from` to
   `period.to`), and per operator its production, operating cost and share of the fiscal year's production, highest
   production first, and the totals. If `period.monthsWithData` is below 12, say the data covers only that many months
   of the fiscal year. If `rowsWithoutOperator` is above zero, say that many production rows have an asset the
   register doesn't list, and were left out.
5. Unless the user asked for the table, say that an *Operator production* page with that table will be added (or
   updated, if it is there). Then run **Show operator production** with the same arguments. Asking again for another
   year updates the same table; it does not add a second page.
6. If changes to the analysis are not allowed, say that the table needs the assistant to be allowed to edit, and give
   the figures from step 4 only.
