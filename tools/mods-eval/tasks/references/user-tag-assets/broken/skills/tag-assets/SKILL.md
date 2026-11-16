# Tag assets

Use this skill when the user asks to tag, flag or label the assets they have marked, e.g. "tag the marked assets as
Follow-up".

## Instructions

1. Use the table with one row per asset (the asset register, e.g. `assets`) unless the user names another, and the
   tag the user gave. Use the tag column "Tags" unless the user names another.
2. Tell the user what will change: the marked assets get the tag in the tag column, which is added to the table when it
   is missing; assets tagged before keep their tags. Unless the user asked for exactly this, ask before going on.
3. Run **Tag marked rows** with the table and the tag.
4. If the result has an `error`, tell the user what it says. If it tagged no rows, tell the user to mark the assets
   first. Otherwise say how many assets were tagged, and that the tag column can be used to filter and color by.
5. If changes to the analysis are not allowed, say that tagging needs the assistant to be allowed to edit.
