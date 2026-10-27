# Calculated columns

Use this skill when the user asks for a new column computed from the data in a data table, for
example a ratio, a flag or a category.

## Instructions

1. Run the **Describe table** script on the data table, to learn its column names and data types.
   It only reads the analysis, so run it without asking.
2. Write a Spotfire expression for the column. Put column names in brackets, e.g.
   `[Sales] / [Quantity]`, and use only the columns that Describe table returned.
3. Tell the user the column name and expression you are about to add, then run the
   **Add calculated column** script.
4. If the script returns an error, fix the expression and run it again. Tell the user the name
   of the column it added, which may differ from the one you asked for.
