# Lifting cost

Use this skill when the user asks what it costs to produce from each well, lease or asset: *"lifting cost per
asset"*, *"which wells are most expensive to operate per barrel"*, *"opex per BOE by lease"*.

## Data it needs

- **Production table:** one row per producing entity and period (month, day).
- **Entity:** the column that identifies the well, lease or asset, text.
- **Production volume:** the volume produced in the period (barrels, BOE, Mcf), a number; blank or zero for a period
  without production, which the lifting cost leaves out.
- **Operating cost:** what operating the entity cost in the period (lease operating expense, opex), a number in money.

When more than one column could fill a role, or none clearly does, ask the user which to use.

## Instructions

1. Find the production table. Run **Describe table** on it, and pick the column for each role above by its meaning
   and data type, not its name. If no column clearly plays a role, or two could, ask the user; do not guess.
2. Unless the user asked for exactly this, say what will be added: a *Lifting cost* page with one bar per entity,
   its operating cost over its production for the months it produced (months with a blank or zero volume left out:
   their cost is standby cost), highest first, titled *Lifting cost ($/boe), producing months*. Asking again
   rebuilds the chart rather than adding another.
3. Run **Add lifting cost** with the table and the three column names exactly as Describe table returned them.
4. If the result has an `error`, tell the user what it says and which column is missing. Otherwise tell them the
   page, and that an entity with no production has no bar.
5. If changes to the analysis are not allowed, say that the chart needs the assistant to be allowed to edit.
