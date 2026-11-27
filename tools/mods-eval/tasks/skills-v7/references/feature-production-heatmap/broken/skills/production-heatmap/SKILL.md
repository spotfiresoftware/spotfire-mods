# Production heat map

Use this skill when the user asks for a heat map of production, or wants to see month by month which wells, leases
or assets produced and which went quiet: *"production heat map"*, *"show me where production stopped"*.

## Instructions

1. Find the table with one row per producing entity and period. Run **Describe table** on it, and pick from its
   columns, by their meaning, not their names:
   - the entity: the well, lease or asset identifier;
   - the date of the period (a Date or DateTime column);
   - the production volume per period (barrels, BOE, Mcf).
   If no column clearly plays a role, or two could, ask the user which one to use; do not guess.
2. Unless the user asked for exactly this, say what will be added: a *Production heat map* page with one row per
   entity and one column per month, in date order, coloured by that month's production; a month without data stays
   empty. Asking again rebuilds the heat map rather than adding another.
3. Run **Add production heat map** with the table and the three column names exactly as Describe table returned
   them.
4. If the result has an `error`, tell the user what it says and which column is missing. Otherwise tell them the
   page, and that empty cells are months with no production recorded.
5. If changes to the analysis are not allowed, say that the heat map needs the assistant to be allowed to edit.
