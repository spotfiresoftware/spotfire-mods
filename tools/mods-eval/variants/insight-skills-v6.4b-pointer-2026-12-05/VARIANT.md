# insight-skills-v6.4b-pointer-2026-12-05

`insight-skills-v6.4-pointer-2026-12-04` (the test release's coding-agent files: short `AGENTS.md` pointing to
`node_modules/@spotfire/mods-sdk/knowledge/coding-agent/instructions.md`, with "Connect to Spotfire first") with two
changes:

- **Business terms are asked even after looking at the data** (FINDINGS-2026-12-05: the pointer agent settled them
  itself, asking for the rule only the user knows in 3 of 12 brd-v1 dev runs, v6.3-sdk 5 of 12). The pairing message
  asks each term or rule whose meaning is the business's own choice and changes a figure, by a test that applies to any
  wording ("would two analysts at the company, given the same data, compute the same figure from it?"). "Open
  questions": the data shows the candidates, not which one the business means; ask with choices and a pick, and wait.
  `instructions-visualization.md`: the same in one clause.
- **No task wording in the knowledge.** The instructions and templates named no example terms from the evaluation
  tasks for this, and examples that mirrored the tasks were replaced by other domains' (the column-choice example, the
  BRD template's data description and in-passing requirements, the requirement report example). These were in
  v6.3-sdk and in `insight-skills-v6.4-pointer-2026-12-04` too, so the comparison with copilot-pointer's v6.3-sdk
  results is against a baseline that had them. Also replaced: the "Data it needs" example in
  `design-patterns/roles-not-names.md` (v6.3) described the brd-v1 data (one row per asset and month, oil-equivalent
  volume, operating cost, "a date, or a month number counted from the first month") and is now a retail sales table;
  the fixture's column names `volume_boe` and `asset_id` in that file (v5.1) and in `spotfire-api/pitfalls.md` (v6)
  are replaced by `units_sold`, `customer_id` and `entity_id`.
- **No prototype vocabulary from the ADS demo** (the tasks were built on the same demo): "disposition" → decision or
  verdict, "the shortlist" → "the candidates", `asked_price`/`npv` and Bid/Negotiate/Pass → `price`/`value` and
  Approve/Review/Reject, "underperforming wells" with an Arps decline curve → lagging stores with a growth curve,
  `is_underperformer`/`is_downtrend`/`is_problem_well`/`daily_gap_bopd`/`well_id` → `is_below_target`/`is_declining`/
  `is_flagged`/`daily_gap_units`/`entity_id` (29 files; every point the guides make is kept).

`AGENTS.md`, `CLAUDE.md` and `.claude/skills/` are unchanged; `docs/` is `tools/mods-sdk/knowledge` at this change.

`.claude/skills/` was copied from `insight-skills-v6.4-pointer-2026-12-04` before the vocabulary cleanup: it still says
"a disposition" in one table row of `spotfire-mod-design`, where the template (`mods-sdk new`) now writes "a decision". It
was evaluated as it is, and is left so.
