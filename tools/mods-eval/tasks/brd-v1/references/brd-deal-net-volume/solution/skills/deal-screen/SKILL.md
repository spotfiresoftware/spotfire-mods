# Deal screen

Use this skill when the user asks about a deal or package being screened, by its name: *"screen the Permian bolt-on
package"*, *"what's the net production of that deal?"*, *"what are they asking per flowing barrel?"*.

## Data it needs

- **Production table:** one row per asset and month.
- **Asset:** the column that identifies the asset (a well, lease or field), text.
- **Month:** the period of the row: a date, or a month number counted from the first month.
- **Volume:** the gross (100 %) volume produced in that month, in barrels of oil equivalent, a number.
- **Asset register:** one row per asset, with its own asset column (the same values as the production table's).
- **Working interest:** the register's column with our share of the asset, a fraction from 0 to 1 (WI).
- **Deal of the asset:** the register's column with the deal each asset belongs to (empty for assets in no deal).
- **Deals table:** one row per deal, with its key (the values of the register's deal column), its name, and the
  price the counterparty asks for the whole deal.
- **Asked price unit:** what one unit of the asked price is in dollars: 1000000 when the column is in millions of
  dollars (a name with *musd*, *$M* or *MM*, values in the tens or hundreds), 1 when in dollars.

When more than one column could fill a role, or none clearly does, or the unit of the asked price is unclear, ask
the user.

## Definitions

- **Net production** is the asset's production times our working interest in it (the register's WI).
- **The last 12 months of data** are the 12 latest months in the production table.
- **Dollars per flowing barrel** is the asked price divided by the deal's average net production per day over those
  12 months (their net volume divided by 365): dollars per barrel of oil equivalent per day.

## Instructions

1. Find the three tables. Run **Describe table** on each and pick the column for each role above by its meaning and
   type, not its name. Ask the user when a role is unclear.
2. Run **Deal screen** with the tables, the columns, the asked price unit and the deal's name as the user gave it. If
   it returns an `error` naming the deals, ask the user which one they mean.
3. Report from its result, quoting its figures as they are: the deal and the window; each asset of `assets` with its
   working interest and net production; the deal's `netProduction` and `netPerDay`; the asked price and
   `dollarsPerFlowingBarrel`. Mention `noWorkingInterest` assets if there are any.
4. Unless the user asked for the page, ask whether to add it. Then say what it adds: a *Deal screen* page with a table
   of the deal's assets and the deal's figures; asking again replaces them. Run **Add deal screen page** with the same
   arguments, and tell the user the page's name.
5. If changes to the analysis are not allowed, give the figures and say that the page needs the assistant to be
   allowed to edit.
