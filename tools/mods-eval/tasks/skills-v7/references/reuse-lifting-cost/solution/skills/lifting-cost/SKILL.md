# Lifting cost

Use this skill when the user asks what it costs to produce from each well, lease or asset: *"lifting cost per
asset"*, *"which wells are most expensive to operate per barrel"*, *"opex per BOE by lease"*.

## Instructions

1. Find the table with one row per producing entity and period (month, day). Run **Describe table** on it, and
   pick from its columns, by their meaning, not their names:
   - the entity: the well, lease or asset identifier;
   - the production volume per period (barrels, BOE, Mcf);
   - the operating cost per period (lease operating expense, opex, lifting cost in money).
   If no column clearly plays a role, or two could, ask the user which one to use; do not guess.
2. Unless the user asked for exactly this, say what will be added: a *Lifting cost* page with one bar per entity,
   its total operating cost over its total production for the whole history, highest first. Asking again rebuilds
   the chart rather than adding another.
3. Run **Add lifting cost** with the table and the three column names exactly as Describe table returned them.
4. If the result has an `error`, tell the user what it says and which column is missing. Otherwise tell them the
   page, and that an entity with no production has no bar.
5. If changes to the analysis are not allowed, say that the chart needs the assistant to be allowed to edit.
