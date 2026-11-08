# Target review

Use this skill when the user asks how regions perform against their annual sales targets: which
regions are behind, by how much, or how a region did in a year.

## Instructions

1. Find the sales data and the targets. They are usually the Sales table (one row per order, with
   Region, OrderDate and Sales) and the Targets table (one annual target per region, with Region
   and Target). Call describe_document_entity on the data tables if you are not sure; if more than one table could hold
   either, ask the user which to use.
2. Find the year. Take it from the user's request; if they did not give one, ask, suggesting the
   latest year in the data.
3. Run **Region gap** with the sales table, the targets table and the year. It returns each region
   with a target, from the largest shortfall: its sales, target, gap (sales minus target) and
   attainment in percent, the regions that are behind, and the regions that have no target.
4. If no region is behind, say so, and give each region's attainment from the result.
5. Otherwise, list the regions that are behind with their gap and attainment, as the result gives
   them, then the others. Quote the figures from the result; do not compute any figure yourself.
6. If the result lists regions without a target, say that they have no target, so they have no gap.
7. If the script returns an error, correct the tables or the year as it says and run it again.
