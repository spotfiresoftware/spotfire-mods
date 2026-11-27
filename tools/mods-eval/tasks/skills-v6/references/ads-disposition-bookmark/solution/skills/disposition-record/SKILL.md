# Record a deal disposition

Use this skill when the user asks to record, sign or write down the decision on a deal: *"record Bid contingent on
a capex cap for the Permian package"*, *"sign the disposition for the marked assets"*.

## Rules

- **A disposition is a decision.** Record nothing without the user's explicit yes, in words, to the sentence and the
  scope as they then stand. Silence, a question or an edit is not a yes.
- **You cannot see the marking.** Read the scope with **Read deal scope**; never assume it from the conversation.
  The user can mark other assets at any time, so read it again after the yes, before recording.
- **Figures come from the data**: the number of assets and the asked price from **Read deal scope**, never from
  memory.
- If changes to the analysis are not allowed, say what would be recorded and that it needs the assistant to be
  allowed to edit.

## Steps

1. **The scope.** Run **Read deal scope** with the asset table (one row per asset, e.g. `assets`) and its asset id
   column (`asset_id`), the deal id column the asset table shares with the deal table (`deal_id`), the deal table
   (`deals`) with its deal name column (`deal_name`) and asked price column (`asked_price_musd`, empty if none), and,
   if the user named a deal, its name or id as `deal`. Run **Describe table** if you are not sure of the columns, and
   ask if a table has none of that kind.
   - `source` is `marking`: the marked assets. `deal`: the named deal's assets. `none`: say the `message`, list the
     `deals` if there are any, and ask which assets or which deal. Stop until they answer.
2. **The sentence.** Write it: the decision (Bid, Bid contingent, Pass, Divest or Retain), then the deal's name or
   "the marked assets", then the condition or reason the user gave. Add the asset count, and the asked price in $M
   to one decimal when the scope is a deal with one. Use the user's own words where they gave them; they may ask for
   another tone, length or language.
3. **The gate.** In one message show:
   - the sentence;
   - the scope: how it was chosen (`label`), `count` assets, and the ids (`assetIdsText`);
   - what will change: the assets are selected in the *Deal scope* marking; a bookmark *Deal disposition — label —
     time* saves that state; the *Deal memo* page shows the sentence, the scope and the bookmark's name; the
     `dealDisposition` property holds the record. Nothing else in the analysis changes, and one undo removes it all.

   Then ask: **Record this disposition?** Stop until they answer. If they change the sentence, show it again and ask
   again.
4. **Read the scope again.** On the yes, run **Read deal scope** again with the same arguments. If the asset ids
   differ from those you showed, show the new scope and ask again (step 3).
5. **Record.** Run **Record disposition** with the asset table and its asset id column, the approved sentence exactly as approved, the ids
   from step 4 as `assetIds` (`assetIdsText`), and the deal's name as `scopeLabel` (empty for marked assets).
6. **Report.** If the result has an `error`, say what it says; nothing was recorded. Otherwise say what was recorded:
   the sentence, the number of assets, the bookmark's name, and the *Deal memo* page. Say that applying the bookmark
   from the Bookmarks panel brings back the scope, that recording again adds a new bookmark and replaces the memo
   and the property, and that one undo removes this recording.
