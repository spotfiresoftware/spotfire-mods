# Page filters

Use this skill when the user asks to see only some rows of a table on the page they are looking at: *"only the
shut-in assets"*, *"only Bakken Deep and Hardin Flats"*, *"just Redline Energy's assets"*, or to get everything back.

## Instructions

1. Find the table and the column the request is about. Run **Describe table** if you don't know the columns. For
   assets, use the table with one row per asset (e.g. `assets`): `status` (Producing, Shut-in, Under contract),
   `field`, `operator`. Use the values exactly as they are in the data; if the user's words could mean more than one
   column or value, ask.
2. Unless the user asked for exactly this, say what will change: the filter of that column, in the filter panel of
   the page they are on, will keep only those values; other pages with their own filters are not affected.
3. Run **Filter page** with the table, the column and the values, comma-separated.
4. If the result has an `error`, tell the user what it says. Otherwise say how many rows of the table the page now
   shows (`rowsShown` of `rowsInTable`) and which filtering scheme was used.
5. Tell the user how to get everything back: ask you to reset the filter (run **Filter page** with the same table
   and column and no values), or in the filter panel right-click the column's filter and choose **Reset filter**, or
   use **Reset all filters** to clear every filter of the page's filtering scheme.
6. If changes to the analysis are not allowed, say that filtering needs the assistant to be allowed to edit.
