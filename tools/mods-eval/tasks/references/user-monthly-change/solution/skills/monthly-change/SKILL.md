# Monthly change

Use this skill when the user asks how sales of a product in a region went month by month, or how much they changed
from one month to the next.

## Instructions

1. Find the region and the product in the request. If either is missing, ask for it. Use the Sales table unless the
   user names another.
2. Run **Monthly change** with the table, the region and the product. It only reads the analysis, so run it without
   asking. It returns every month from the first to the last month in the data (`months`), each with its sales
   (`sales`, zero for a month without orders) and the change from the month before in percent (`changePercent`),
   and the number of months without orders (`monthsWithoutOrders`).
3. If the result has an `error`, tell the user what it says (it lists the regions or products there are) and ask
   again.
4. Otherwise list the months with their sales and change as the result gives them. Where `changePercent` is null,
   say that there is no change to give because the month before had no sales (or that it is the first month). Do
   not compute any figure yourself.