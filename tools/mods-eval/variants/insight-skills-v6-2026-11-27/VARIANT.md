# insight-skills-v6-2026-11-27

v5 (`insight-skills-v5-relay-2026-11-18`) with what skills-v6 showed missing in every arm
(`tasks/knowledge/FINDINGS-2026-11-27.md`), the redesigned rule against hard-coded table and column names, and the
tool naming policy. Built on v5, not v5.1: v5.1's additions showed no gain on skills-v6, so this arm isolates these
changes. Written after the skills-v6 runs, so skills-v6 is a dev set for it; skills-v7 is held out (written by a
separate author without access to `variants/`, after this variant was frozen).

## What changed from v5

| Change | Why (skills-v6 evidence) |
| --- | --- |
| **Roles, not names** (AGENTS.md rule; `docs/design-patterns/roles-not-names.md` with `resolveColumn`): no table or column of the user's data in the code; the table and each column role are script parameters the skill fills in; a find-columns script; ask when ambiguous; fixed names only for what the mod creates | The mod must be reusable with new data. Redesigned from insight-agent-skills' dynamic resolution: kept the rule and the "created columns" exception; dropped LLM resolution inside scripts, BRS/TDD bookkeeping and data-function plumbing, which action mods with skills don't need |
| **Drillable time axis** guide (`guides/visualizations/drillable-time-axis.md`: `<BinByDateTime([d],"Year.Quarter.Month",2)>`), a routing row, a pitfall, and a note in `utils/axes.ts` (which taught NEST for "hierarchical" axes) | user-date-hierarchy 0/12: every agent nested `Year() NEST Quarter() NEST Month()` |
| **Pitfall: an aggregate inside an aggregate fails on an axis**; put the weight in a calculated column; render to see it | ads-npv-double-count: 7 of 12 runs used `Sum(x / Count() OVER ([id]))` on an axis |
| **Level 1 runs the project's tests** and updates a test that pins the old behaviour | 2 of 3 v5.1 runs (and others) left the mod's unit tests failing after a fix |
| **Level 2 for any client:** run `npm run dev` in a visible terminal or as a background command, show the user the whole pairing line, key included | 0 of 72 agents started it themselves; all asked the user. (The skills-v7 trial: "show the line" next to "keep the URL and key private" made both v6 agents redact the key, so nothing could pair.) |
| **Tool names:** `connect_mod` and `run_verification` by name; the other Spotfire tools (entity search and description, the function catalog) described by what they do, "currently `search_entities`"; no client-specific names (no `mcp__spotfire__…` prefix or `.mcp.json`); tables as `/Analysis/Data/Tables[...]` | v5.1-caps (no names) reached Spotfire less often; v5's `search_document_entities` and `/Data/Tables[...]` are stale, and every arm got `bad_arguments` first |

## Apply

```yaml
- name: insight-skills-v6-2026-11-27
  dir: ../variants/insight-skills-v6-2026-11-27
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```
