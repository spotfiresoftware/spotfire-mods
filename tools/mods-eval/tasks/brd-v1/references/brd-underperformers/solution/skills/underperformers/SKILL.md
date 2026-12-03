# Underperforming assets

Use this skill when the user asks which assets are underperforming, falling behind, or should be on the agenda of the
production meeting: *"which assets are underperforming?"*, *"what should we look at on Monday?"*, *"update the
underperformers table"*.

## Data it needs

- **Production table:** one row per asset and month.
- **Asset:** the column that identifies the asset (a well, lease or field), text.
- **Month:** the period of the row: a date, or a month number counted from the first month.
- **Volume:** the volume produced in that month (barrels of oil equivalent or another unit), a number.
- **Asset register:** one row per asset, with its own asset column (the same values as the production table's).
- **Status:** the register's column with each asset's status (producing, shut-in, ...), text.
- **Shut-in status:** the status value that means shut in, as the status column writes it (for example *Shut-in*).

When more than one column could fill a role, or none clearly does, ask the user which to use.

## The team's definition

An asset is **underperforming** when its average monthly production over the **last 3 months** of data is below
**80 %** of its average monthly production over the **12 months before** those. Shut-in assets don't count: they are
reviewed in another meeting. **How far below** is the shortfall: 1 minus the 3-month average divided by the 12-month
average, in percent. Pass these as `recentMonths` 3, `baselineMonths` 12, `thresholdPercent` 80 and the shut-in
status as `excludedStatus`. If the user gives another definition for one request, use theirs for that request and
say so.

## Instructions

1. Find the production table and the asset register. Run **Describe table** on each and pick the column for each
   role above by its meaning and type, not its name. Ask the user when a role is unclear.
2. Run **Underperforming assets** with the tables, the columns and the definition. If it returns an `error` about the
   status, pick the status from the list it gives that means shut in and run it again; if none does, ask the user.
3. Report from its result, quoting its figures as they are: the months compared (`recent`, `baseline`), how many
   assets were checked (`assetsChecked`), and each asset of `underperforming` with its `shortfallPercent`, largest
   first. If the list is empty, say that no asset is underperforming. Mention `noBaseline` assets if there are any.
4. Add the table for the meeting: say that the *Underperforming assets* page shows one row per underperforming asset
   with its averages and shortfall, and that asking again replaces its rows. Run **Add underperformers page** with the
   same arguments, and tell the user the page's name.
5. If changes to the analysis are not allowed, give the list and say that the page needs the assistant to be allowed
   to edit.
