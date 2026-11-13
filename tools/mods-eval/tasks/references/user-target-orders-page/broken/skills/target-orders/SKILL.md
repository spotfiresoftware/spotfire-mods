# Targets and orders

Use this skill when the user asks for a page that shows each region's target with the orders of the regions they
select, or asks to look at the orders behind the targets.

## Instructions

1. Use the Targets table (Region, Target) and the Sales table (one row per order) unless the user names others.
2. Tell the user what will be added: the page "Targets and orders" with a bar chart of the target per region and a
   table of the orders of the regions selected in it, and that the two tables are related on Region if they are not
   already. Running it again rebuilds the same page. Unless the user asked for exactly this page, ask before going on.
3. Run **Add target orders page** with the Sales table and the Targets table.
4. If the result has an `error`, tell the user which columns are missing. Otherwise tell the user the name of the page
   and that selecting regions in the chart shows their orders.
5. If changes to the analysis are not allowed, say that the page needs the assistant to be allowed to edit.