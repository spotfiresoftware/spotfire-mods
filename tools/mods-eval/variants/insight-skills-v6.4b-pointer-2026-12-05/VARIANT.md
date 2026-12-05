# insight-skills-v6.4b-pointer-2026-12-05

`insight-skills-v6.4-pointer-2026-12-04` (the test release's coding-agent files: short `AGENTS.md` pointing to
`node_modules/@spotfire/mods-sdk/knowledge/coding-agent/instructions.md`, with "Connect to Spotfire first") with one
change, from FINDINGS-2026-12-05: after looking at the data, the pointer agent settled business terms itself (asked for
the rule only the user knows in 3 of 12 brd-v1 dev runs, v6.3-sdk 5 of 12).

- **Connect to Spotfire first, step 2:** the pairing message asks what only the user can define: each business term or
  rule in the request that changes a figure or what is built ("underperforming", "the way finance reports it", "our
  year", a threshold). Questions about which tables and columns to use come after looking.
- **Open questions:** looking at the data doesn't settle a business term or rule the user used; the data shows the
  candidates, not which one the business means. Ask, offering the candidates as choices with a pick, and wait; don't
  record the pick as an assumption.
- `instructions-visualization.md`: the same in one clause.

`AGENTS.md`, `CLAUDE.md` and `.claude/skills/` are unchanged; `docs/` is `tools/mods-sdk/knowledge` at this change.
