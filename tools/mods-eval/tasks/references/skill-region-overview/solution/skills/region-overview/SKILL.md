# Region overview

Use this skill when the user asks for an overview of sales by region, or a page to explore how regions sell over time.

## Instructions

1. Find the sales data: a data table with one row per order and the columns Region, OrderDate and Sales, usually the
   Sales table. If more than one table could be meant, ask the user which to use.
2. Tell the user you will add a page named "Region overview" with a bar chart of sales by region and a line chart of
   the monthly sales of the regions they mark in it, replacing an earlier Region overview page. Unless their request
   already asked for exactly this, ask them to confirm.
3. Run **Add region overview** with that data table.
4. Tell the user the page was added, and that marking regions in the bar chart shows their monthly sales in the line
   chart. They can undo the whole page in one step.
5. If the script returns an error, tell the user which columns are missing. If changes to the analysis are not
   allowed, say that the page needs the assistant to be allowed to edit.
