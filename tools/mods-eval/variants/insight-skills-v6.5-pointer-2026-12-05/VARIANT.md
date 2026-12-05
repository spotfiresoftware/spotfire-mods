# insight-skills-v6.5-pointer-2026-12-05

`insight-skills-v6.4b-pointer-2026-12-05` (the test release's files: short `AGENTS.md` pointing to the instructions in
the mods SDK) with the gaps of FINDINGS-2026-12-05, generically worded (no task wording):

- **A role in more than one shape** (the main gap: every v6.4b failure on brd-field-trend-grain and brd-field-decline
  was the script rejecting the other shape of the period column, or refusing to rebuild its table from other columns):
  - `instructions.md`, "The parts": a shape the user mentions is a requirement; one parameter per role; the script
    tells the shapes apart by type and converts to one form in a shared helper; verify with each shape.
  - "Running a script again": run with other columns or another shape, it rebuilds; it never refuses.
  - Verification: run each script with a column of each shape; the figures must agree.
  - `design-patterns/roles-not-names.md`: new section "One role, several shapes" (period as a date or a period number,
    an amount in another scale, an attribute on a second table) with a compiled helper example.
  - `templates/TDD.md`, `spotfire-api/guides/action/idempotency-checklist.md`, the `spotfire-mod-design` skill's table.
- **Kinds of terms that hide a business definition** (brd-operator-two-tables 0/3 everywhere): the two-analysts test now
  names kinds, not words: a period (where it starts and ends, whether the latest incomplete one counts), which rows
  count, how a total or ratio is formed, a threshold, a unit.
- **Pairing** (pointer ads-recording-fanout used 5 user turns asking to pair): every message that asks to pair shows the
  URL with its key ("the key is in the terminal" is no help; run `npm run dev:pair`); keep the server running while
  waiting; after a failed pairing, a new URL.

Caveat: the brd-field-* tasks test the period-shape case directly, and the knowledge now has a period example, so gains
there show the guidance is followed, not that it generalises; fresh held-out tasks with other shapes are needed for
that.

`AGENTS.md`, `CLAUDE.md`, `.claude/skills/` are what `mods-sdk new ai-plugin` writes at this change; `docs/` is
`tools/mods-sdk/knowledge`.
