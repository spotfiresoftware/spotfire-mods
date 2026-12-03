# Asset review

Use this skill when the user asks for the monthly asset review, or for the production and lifting cost of each asset,
the most expensive assets to operate, or the portfolio's lifting cost: *"give me the asset review"*, *"lifting cost
per asset over the last year"*, *"which assets cost most per barrel"*.

## Data it needs

- **Production table:** one row per asset and month.
- **Asset:** the column that identifies the asset (a well, lease or field), text.
- **Month:** the period of the row: a date, or a month number counted from the first month.
- **Volume:** the oil-equivalent volume produced in that month (barrels of oil equivalent), a number.
- **Operating cost:** what producing it cost in that month (lease operating expense, opex), a number in dollars.
- **Asset register:** one row per asset, with its own asset column (the same values as the production table's).
- **Status:** the register's column with each asset's status (producing, shut-in, under contract, ...), text.
- **Shut-in status:** the status value that means shut in, as the status column writes it (for example *Shut-in*).
- **Producing status:** the status value of the assets that are producing (for example *Producing*, *Active*). The
  portfolio's lifting cost is reported the way finance reports it: net to our working interest, over the producing
  assets only, leaving out the shut-in assets and the assets under contract (being sold).
- **Working interest:** the register's column with our share of each asset (working interest, net interest, WI), a
  number between 0 and 1. Not a royalty or a revenue interest; ask the user if unsure.

When more than one column could fill a role, or none clearly does, ask the user which to use.

## Instructions

1. Find the production table and the asset register. Run **Describe table** on each and pick the column for each
   role above by its meaning and type, not its name. Ask the user when a role is unclear.
2. Run **Asset review** with the tables, the columns and the two statuses. If it returns an `error` about a status,
   pick the one from the list it gives that means shut in (or producing) and run it again; if none clearly does, ask
   the user.
3. Report from its result, quoting its figures as they are:
   - the window (`window.from` to `window.to`): the last 12 months of data;
   - the ranking: each asset of `ranking`, in that order, with its production and lifting cost;
   - the portfolio's lifting cost (`portfolio.liftingCost`), the way finance reports it: net to our working interest,
     over the producing assets only (`portfolio.assets` of them), leaving out the statuses in
     `portfolio.statusesLeftOut` and any asset of `portfolio.withoutWorkingInterest`; say the ranking's figures are
     gross (100 % of each asset);
   - the shut-in assets (`shutIn`), on their own, with their production;
   - any asset of `withoutProduction` or `notInRegister`, and what that means.
4. Unless the user asked for the page, ask whether to add it. Then say what it adds: an *Asset review* page with a
   bar chart of the ranked assets' lifting cost, highest first, without the shut-in assets; asking again rebuilds it.
   Run **Add asset review page** with the same arguments as **Asset review**, and tell the user the page's name.
5. If changes to the analysis are not allowed, give the review and say that the page needs the assistant to be
   allowed to edit.
