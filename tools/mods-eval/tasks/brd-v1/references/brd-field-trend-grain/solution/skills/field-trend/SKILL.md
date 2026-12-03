# Field production trend

Use this skill when the user asks how a field's production developed: *"the production trend of Eagle Hollow"*,
*"show me each well of the Bakken Deep field over time"*, *"how much has Hardin Flats declined since the start"*.

## Data it needs

- **Production table:** one row per asset and month, with the production volume.
- **Asset:** the column of the production table that identifies the asset (well, lease), text.
- **Month:** the column of the production table that gives the month. Either a date (the first day of the month), or
  a month number counted from the start of the data (1, 2, 3, …) when the table has no date. Prefer the date when
  there are both.
- **Production volume:** the volume produced in that month (barrels of oil equivalent or barrels), a number.
- **Asset register:** a second table with one row per asset and its attributes.
- **Asset key (register):** the column of the register that identifies the asset, with the same values as the
  production table's asset column; its name may differ.
- **Field:** the column of the register with the asset's field, text.
- **Field asked for:** the field the user names, as the register writes it.

When more than one column could fill a role, or none clearly does, ask the user which to use. If the field the user
names isn't in the register, the script's error lists the fields: ask which one they meant.

## Instructions

1. Find the production table and the asset register. Run **Describe table** on each and pick the column for each
   role above by its meaning and data type, not its name.
2. Run **Field trend figures** with the two tables, the columns and the field. If the result has an `error`, tell the
   user what it says and ask what to use.
3. Tell the user, from the result as it is: the field's total production, its production in the first 12 months
   (`firstWindow`) and the last 12 months (`lastWindow`) of the data, and the change in percent, and how many assets
   the field has.
4. Unless the user asked for the chart, say that a *Field production trend* page with one line per asset of the field
   will be added (or replaced, if it is there). Then run **Show field trend** with the same arguments. Asking again,
   for this or another field, replaces the chart; it doesn't add a second one.
5. If changes to the analysis are not allowed, say that the chart needs the assistant to be allowed to edit, and give
   the figures from step 3 only.
