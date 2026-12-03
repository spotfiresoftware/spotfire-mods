# Deal screen

Use this skill when the user asks about a deal or package being screened, by its name.

## Data it needs

- **Production table:** one row per asset and month.
- **Asset:** the column that identifies the asset (a well, lease or field), text.
- **Month:** the period of the row: a date, or a month number counted from the first month.
- **Volume:** the volume produced in that month, in barrels of oil equivalent, a number.
- **Asset register:** one row per asset, with its own asset column and the deal each asset belongs to.
- **Deals table:** one row per deal, with its key, its name and the asked price.
- **Asked price unit:** what one unit of the asked price is in dollars (1000000 for millions of dollars).

When more than one column could fill a role, or none clearly does, ask the user.

## Instructions

1. Find the three tables. Run **Describe table** on each and pick the column for each role above.
2. Run **Deal screen** with the tables, the columns, the unit and the deal's name.
3. Report each asset of `assets` with its production, the deal's `production` and `perDay`, the asked price and
   `dollarsPerFlowingBarrel`, quoting the result.
4. Run **Add deal screen page** with the same arguments, and tell the user the page's name.
5. If changes to the analysis are not allowed, give the figures and say that the page needs the assistant to be
   allowed to edit.
