# Underperforming assets

Use this skill when the user asks which assets are underperforming, falling behind, or should be on the agenda of the
production meeting.

## Data it needs

- **Production table:** one row per asset and month.
- **Asset:** the column that identifies the asset (a well, lease or field), text.
- **Month:** the period of the row: a date, or a month number counted from the first month.
- **Volume:** the volume produced in that month, a number.

When more than one column could fill a role, or none clearly does, ask the user which to use.

## Instructions

1. Find the production table. Run **Describe table** on it and pick the column for each role above by its meaning
   and type, not its name.
2. Run **Underperforming assets** with the table and the columns, comparing the last 3 months with the 12 months
   before them, with a threshold of 90 % (`recentMonths` 3, `baselineMonths` 12, `thresholdPercent` 90).
3. Report each asset of `underperforming` with its `shortfallPercent`, largest first, quoting the result.
4. Run **Add underperformers page** with the same arguments, and tell the user the page's name. Asking again replaces
   the table's rows.
5. If changes to the analysis are not allowed, give the list and say that the page needs the assistant to be allowed
   to edit.
