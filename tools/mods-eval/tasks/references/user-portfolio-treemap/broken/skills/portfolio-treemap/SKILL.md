# Portfolio tree map

Use this skill when the user asks for a tree map of the portfolio, or an overview of the assets by field.

## Instructions

1. Use the production table (one row per asset and month, e.g. `production_cost`) and the asset register (one row per
   asset, e.g. `assets`) unless the user names others.
2. Tell the user what will be added: the page "Portfolio" with a tree map of fields and their assets, sized by each
   asset's total production and colored by status; and that the asset register's field, name and status are added to
   the production table, once, if they are not there yet. Running it again rebuilds the same page. Unless the user
   asked for exactly this, ask before going on.
3. Run **Add portfolio tree map** with the two tables.
4. If the result has an `error`, tell the user which columns are missing. Otherwise tell the user the name of the page
   and which columns were added to the production table, if any.
5. If changes to the analysis are not allowed, say that the tree map needs the assistant to be allowed to edit.
