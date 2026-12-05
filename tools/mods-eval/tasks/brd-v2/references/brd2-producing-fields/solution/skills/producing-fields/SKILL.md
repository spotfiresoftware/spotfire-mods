# Producing fields

Use this skill when the user asks which fields carry the production: *"which fields carry our production"*,
*"producing assets per field"*, *"rank the fields by what their producing assets produce"*.

## Data it needs

- **Production table:** one row per asset and month, with the production volume.
- **Asset:** the column of the production table that identifies the asset (well, lease), text.
- **Month:** the column of the production table that gives the month: a date (the first day of the month), or a
  month number counted from the start of the data (1, 2, 3, …). Prefer the date when there are both.
- **Production volume:** the volume produced in that month (barrels of oil equivalent or barrels), a number.
- **Asset register:** a second table with one row per asset and its attributes.
- **Asset key (register):** the column of the register that identifies the asset, with the same values as the
  production table's asset column; its name may differ.
- **Field:** the column of the register with the asset's field (basin, area), text.
- **Status:** the column of the register with the asset's operating status: producing, shut in, under contract to be
  sold… Registers write it either spelled out (*Producing*, *Shut-in*, *Under contract*) or as a short code (*P*,
  *SI*, *UC*).
- **Producing status value:** the value of the status column that marks a producing asset, exactly as that register
  writes it: *Producing* where the status is spelled out, *P* where it is a code. Shut-in assets and assets under
  contract don't count.

When more than one column could fill a role, or none clearly does, ask the user which to use. When you can't tell
which status value means producing, ask the user.

## Instructions

1. Find the production table and the asset register. Run **Describe table** on each and pick the column for each
   role above by its meaning and data type, not its name.
2. Run **Producing fields figures** with the two tables, the columns and the producing status value. If the result has
   an `error`, tell the user what it says; when it lists the statuses the register has, pick the one that means
   producing (e.g. *P* for producing) and run it again, or ask the user if none clearly does.
3. Tell the user, from the result as it is: the months covered (`window`), then the fields in the order of `fields`
   (largest production first), each with its number of producing assets, their production over the 12 months and the
   average per producing asset; then the totals. Name any field in `fieldsWithoutProducingAssets` as having no
   producing asset.
4. Unless the user asked only for the figures, say that a *Producing fields* page with one bar per field, largest
   first, will be added (or refreshed, if it is there). Then run **Show producing fields** with the same arguments.
   Asking again refreshes the same chart; it doesn't add a second one.
5. If changes to the analysis are not allowed, say that the chart needs the assistant to be allowed to edit, and give
   the ranking from step 3 only.
