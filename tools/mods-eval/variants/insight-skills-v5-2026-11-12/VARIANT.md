# insight-skills-v5-2026-11-12

v4.1 (`insight-skills-v4.1-2026-11-12`: v4, which won skills-v3, with the starter's file names corrected) with
**script first** and a note on the starter's example. Measured against v4.1 in skills-v4.

## What changed from v4.1

| Change | Why |
| --- | --- |
| **Script first.** When a script and a built-in tool or verb of Spotfire's AI can both do a step, the skill runs a script: an action script for every change, even a single one ("make the bars blue"), and a read-only script for every figure and every read of the analysis (tables, columns, values, marking, charts). | Scripts are deterministic, reviewed and tested with `run_verification`, so a skill's results are reproducible. Built-in tools and verbs vary with the model's choices on each run, and their names, arguments and behaviour change between Spotfire versions. |
| **Built-ins only for what no script can do:** rendering a chart to check it, knowing whether the AI may edit, running the mod's scripts and reading skills, skill authoring. Such steps are few, described by what they do, and checked again on each Spotfire version. | v4 sent single edits, inspection and data exploration to the built-ins ("a single edit needs no script", "don't wrap a built-in in a script"). |
| **The starter's example, read once:** AGENTS.md says what `calculated-columns`, `describe-table` and `add-calculated-column` show and that there is nothing else to find in them. | In skills-v3, 43 of v4's 93 folder listings were of the starter's example skill. |

Files: `AGENTS.md` (parts table and rules, the starter's example), `.claude/skills/spotfire-mod-design/SKILL.md`
(request table, script-first rule), `.claude/skills/spotfire-pages-and-charts/SKILL.md`,
`docs/design-patterns/builtin-or-script.md` (rewritten: rules, decision matrix, why scripts first),
`docs/design-patterns/builtin-capabilities.md` (rewritten: each capability with the script that replaces it, and
those only a built-in can do), `skill-runbook.md` (layers, finding the data with a read-only script, worked example),
`read-only-analysis.md`, `marking-roles-and-re-marking.md`, `design-patterns/README.md`,
`spotfire-api/guides/README.md`, and an error message in
`guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md` that told the AI to describe the table.

The task that measures the rule is `tasks/skills/skill-highlight-region.yaml`, flipped on 2026-11-12: it requires an
action script for a single recolor. v4.1 is expected to fail it.

## Apply

```yaml
- name: insight-skills-v5-2026-11-12
  dir: ../variants/insight-skills-v5-2026-11-12
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```