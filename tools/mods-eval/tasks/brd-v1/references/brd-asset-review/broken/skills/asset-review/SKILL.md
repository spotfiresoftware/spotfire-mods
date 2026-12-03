# Asset review

Use this skill when the user asks for the monthly asset review, or for the production and lifting cost of each asset,
the most expensive assets to operate, or the portfolio's lifting cost.

## Data it needs

- **Production table:** one row per asset and month.
- **Asset:** the column that identifies the asset (a well, lease or field), text.
- **Month:** the period of the row: a date, or a month number counted from the first month.
- **Volume:** the oil-equivalent volume produced in that month (barrels of oil equivalent), a number.
- **Operating cost:** what producing it cost in that month (lease operating expense, opex), a number in dollars.

When more than one column could fill a role, or none clearly does, ask the user which to use.

## Instructions

1. Find the production table. Run **Describe table** on it and pick the column for each role above by its meaning
   and type, not its name. Ask the user when a role is unclear.
2. Run **Asset review** with the table and the columns.
3. Report from its result, quoting its figures as they are: the window, each asset of `ranking` in that order with
   its production and lifting cost, and the portfolio's lifting cost (`portfolio.liftingCost`).
4. Unless the user asked for the page, ask whether to add it. Then run **Add asset review page** with the same
   arguments, and tell the user the page's name. Asking again rebuilds it.
5. If changes to the analysis are not allowed, give the review and say that the page needs the assistant to be
   allowed to edit.
