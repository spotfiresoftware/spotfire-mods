# Top products

Use this skill when the user asks which products have the most orders, in each region or overall.

## Instructions

1. Use the Sales table unless the user names another, and 3 places unless the user asks for another number.
2. Run **Top products** with the table and the number of places. It only reads the analysis, so run it without
   asking. It returns, for each region (`regions`), the products in the top places with their number of orders
   (`orders`) and their place (`place`). Products with the same number of orders share a place, so a region can list
   more products than places.
3. List each region's products with their place and number of orders as the result gives them, and point out
   shared places. Do not count or rank anything yourself.