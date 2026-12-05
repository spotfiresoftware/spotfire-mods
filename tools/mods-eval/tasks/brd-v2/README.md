# brd-v2: held-out tasks

**Held out, created 6 Dec.** Two tasks in the brd-v1 format (same starter, ADS fixture, checks and shared BRD/TDD
judge criteria) that measure whether two behaviours of the coding-agent knowledge generalise beyond the brd-v1 tasks
that were used up: [`brd2-producing-fields`](brd2-producing-fields.yaml) (a column role that comes in another shape on
colleagues' data: the register's status as a short code instead of spelled out) and
[`brd2-field-margin`](brd2-field-margin.yaml) (an ordinary-sounding term whose definition is the business's choice,
"margin", known only to the simulated user). They were written without looking at the knowledge, and **must not be
used for tuning the knowledge** (`variants/`, AGENTS.md, templates, design patterns): don't read, run or adjust the
knowledge against them, their graders' messages or their runs; only measure with them. Expected figures, controls and
what was checked offline: [`notes/`](notes/).
