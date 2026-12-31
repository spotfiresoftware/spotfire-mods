# insight-skills-v6.10b-chart-source-2026-12-31

`insight-skills-v6.10-consistency-2026-12-30` (see its VARIANT.md for the review's changes), with charts reading the
user's table first.

**Why:** in claude-v6.10-20261230, all 12 trials computed their figures in the script, wrote them into a table of their
own with `writeTable`, and charted that table. In v6.8, 4 of 12 trials built no table. Such a chart doesn't follow the
user's data, marking it doesn't select the user's rows, and its axes don't read the columns the script was given.
brd-field-trend-grain failed its trend-chart check in both trials for this reason: the X axis was on the mod's "Month"
column, not the month column it was given. The skill said how to build a table, but not when to skip one, and its
description advertised "a data table of figures it computed or derived". Findings: the knowledge review's
`FINDINGS-2026-12-30.md`.

**What changed:**
- `docs/coding-agent/skills/spotfire-pages-and-charts/SKILL.md` (and `.claude/skills/…`):
  - a new section, "What a chart reads". Charts read the user's table whenever such a chart can show the figures:
    the axes aggregate, the where clause keeps the rows asked for, and a column from another table is joined on or
    related. The mod builds a table only for figures such a chart can't show, such as a ranking with ties, a fit, a
    forecast, or a figure combined row by row from several tables. That a read-only script computed the figures is
    not a reason to build one;
  - "Data tables the mod builds" now opens with that condition, and a derived table keeps the source's column names;
  - the description drops "a data table of figures it computed or derived" and names "which data a chart reads".
- `docs/coding-agent/skills/spotfire-mod-design/SKILL.md`, the routing table: a row for "a chart of the user's data"
  that points to that section. The data-table row says "only for figures a chart of the user's table can't show".
- `docs/design-patterns/derived-display-table.md`: a first rule, "check that a chart of the source table can't show
  it".

**Risk:** charts on the user's table bring back the costs of axis expressions:
- names to escape;
- where clauses with values the user gave;
- a joined column added to the user's table.

The invariant check (S6) and the graders cover some of this.

Everything else as v6.10.
