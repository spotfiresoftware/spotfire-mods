# insight-skills-v3-2026-11-09

The lean variant (`insight-skills-lean-2026-11-08`, 12/12 on the skill tasks) with the gaps that the 2026-11-07 and
2026-11-08 runs exposed filled, and its entry points moved into Claude Code project skills. The evidence is in
[tasks/knowledge/FINDINGS-2026-11-09.md](../../tasks/knowledge/FINDINGS-2026-11-09.md).

## What changed from lean

| Change | Why (finding) |
| --- | --- |
| `docs/spotfire-api/expression-language.md`: functions that exist and don't (`IsNull`, `Coalesce`), nulls, dates, `OVER`, binning, axis expressions, document properties in expressions, checking an expression with `IsValid` and the MCP function catalog. Every example checked live on the fixture. | Fixed and lean still wrote `IsNull`/`Coalesce` in skill-gap-table; no variant documented the function set, `SN`, `Year`/`DateDiff` or the catalog tools. |
| `docs/spotfire-api/guides/action/text-area-property-controls.md`: a text area that explains a document property, found again on rerun; scripts cannot create bound input controls (checked live), so the guide says what to do instead. | No variant covered text areas or property controls; the editable-property pattern pointed to a guide that did not exist. |
| `.claude/skills/` with four short entry points: `spotfire-mod-design` (from the user's words to the parts), `spotfire-expressions`, `spotfire-pages-and-charts` (rerun safety, drill-down marking, the empty-selection message), `spotfire-document-properties`. Claude Code lists them and loads one when its description matches. | The knowledge that would have prevented the failures was in the docs but not read: `idempotency-checklist.md`, the detail-table and editable-property guides were rarely opened. Knowledge was 22–24% of the context in fixed and lean; short topic entry points load only what a task needs. |
| `AGENTS.md`: a table of the topic skills; a rule that a second run changes nothing more; read `expression-language.md` before any expression. | Rerun duplicates (baseline region-overview 0/3) and expression errors were the most frequent critical failures. |
| `docs/spotfire-api/README.md` and `guides/README.md` link the two new guides. | |

Everything else is lean as it was. The variant is not tailored to the tasks in `tasks/skills-v2`: the guides were
written without reading them, and the skills' wording is general.

## Apply

```yaml
- name: insight-skills-v3-2026-11-09
  dir: ../variants/insight-skills-v3-2026-11-09
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```

`.claude` must be included: the starter has no `.claude/`, and without it the project skills are missing.
Agents other than Claude Code don't load `.claude/skills/` by themselves; `AGENTS.md` lists them as files to read.
