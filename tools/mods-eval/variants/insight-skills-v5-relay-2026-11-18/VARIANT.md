# insight-skills-v5-relay-2026-11-18

The skills-v6 baseline: `insight-skills-v5-2026-11-15` (below, as it was) with the relay's Level 2 text (see the
last section). The original folder is kept unchanged for the skills-v5 runs that used it.

## insight-skills-v5-2026-11-15

v4.1 (`insight-skills-v4.1-2026-11-12`: v4, which won skills-v3, with the starter's file names corrected) with
**script first**, also for a skill the agent changes, and **the words are the assistant's**.

It replaces `insight-skills-v5-2026-11-12`, which had only script first, and folds in the two corrections the ADS port
pilots found (tried as v5.1 and v5.2 on 2026-11-15). Those folders and `insight-skills-v5-agents-2026-11-13` (the old
v5 with Haiku subagents, which no Sonnet run used) were removed; they are in git history at `228acaff`.

## What changed from v4.1

| Change | Why |
| --- | --- |
| **Script first.** When a script and a built-in tool or verb of Spotfire's AI can both do a step, the skill runs a script: an action script for every change, even a single one ("make the bars blue"), and a read-only script for every figure and every read of the analysis (tables, columns, values, marking, charts). | Scripts are deterministic, reviewed and tested with `run_verification`, so a skill's results are reproducible. Built-in tools and verbs vary with the model's choices on each run, and their names, arguments and behaviour change between Spotfire versions. |
| **Built-ins only for what no script can do:** rendering a chart to check it, knowing whether the AI may edit, running the mod's scripts and reading skills, skill authoring. Such steps are few, described by what they do, and checked again on each Spotfire version. | v4 sent single edits, inspection and data exploration to the built-ins ("a single edit needs no script", "don't wrap a built-in in a script"). |
| **Script first holds for an existing skill, too.** When the agent changes a skill, it reviews every step, also those the request doesn't mention, and moves each step a built-in does to a script wherever a script can. | On the ADS port with the outcome-only prompt, the first v5 and v4.1 both left the playbook's data-quality steps (build the cause chart and the table, mark the rows) on built-in tools: the rule was worded for writing a skill. |
| **The words are the assistant's.** A script returns figures and facts, never a finished sentence for the user; the skill has the assistant write the text, so the user can ask for another tone, length or language. A required wording goes in the skill's references with the rule for choosing an entry; an insight agent's LLM-written text, when ported, moves to the skill, not into a script's sentence templates. | On the ADS port, every v4.1 run and the first v5 runs had a read-only script compose the disposition sentence; the assistant only presented it. |
| **The starter's example, read once:** AGENTS.md says what `calculated-columns`, `describe-table` and `add-calculated-column` show and that there is nothing else to find in them. | In skills-v3, 43 of v4's 93 folder listings were of the starter's example skill. |

Files: `AGENTS.md` (parts table and rules: script first, existing skills, words, the starter's example),
`.claude/skills/spotfire-mod-design/SKILL.md` (request table with a row for sentences, script-first paragraph),
`.claude/skills/spotfire-pages-and-charts/SKILL.md`, `docs/design-patterns/builtin-or-script.md` (rewritten: rules
including "Existing skills too", decision matrix, why scripts first), `docs/design-patterns/builtin-capabilities.md`
(rewritten: each capability with the script that replaces it, and those only a built-in can do), `skill-runbook.md`
(layers, finding the data with a read-only script, "The words are the assistant's", worked example),
`read-only-analysis.md`, `marking-roles-and-re-marking.md`, `design-patterns/README.md`,
`spotfire-api/guides/README.md`, and an error message in
`guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md` that told the AI to describe the table.

## Measured so far

- **skills-v5** (`runs/skills-v5-20261116`, 6 tasks × 3 trials against v4.1, Sonnet, judge 3 votes): 14/18 against
  7/18; ads-port 3/3 against 0/3, ads-playbook-from-spec 2/3 against 0/3 (judge 3/3 against 0/3); no task worse;
  pooled cost ratio 1.06. The adoption conditions set before the run are met. See
  `tasks/knowledge/FINDINGS-2026-11-17.md`.
- `tasks/skills-v5/ads-port.yaml` pilot (`runs/skills-v5-pilot-ads-v52-20261115-162825`, Sonnet, 3 runs each, as v5.2):
  judge 3/3 against v4.1's 0/3; `disposition` 3/3 against 0/3, `script-first` 3/3 against 1/3; median agent cost
  $4.07 against $2.46.
- `tasks/skills/skill-highlight-region.yaml` (flipped on 2026-11-12) requires an action script for a single recolor;
  v4.1 is expected to fail it.

## Apply

```yaml
- name: insight-skills-v5-2026-11-15
  dir: ../variants/insight-skills-v5-2026-11-15
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```

## 2026-11-18: the MCP relay

AGENTS.md's Level 2 item, and the notice when the Spotfire MCP server is missing, have the AI-plugin template's text
for the MCP relay (`spike/mcp-relay` `06f549cc`, merged into `dev/mods-eval`): the project's `npm run dev` starts
the development server and its relay on a free port, the user pairs it in Spotfire's Mods development panel, and the
coding client's `spotfire` server (`.mcp.json`) attaches to it; `connect_mod` takes the URL printed in that terminal.
It replaces the dev server at `http://127.0.0.1:8090/` and Spotfire's MCP server at `:47811` in `.vscode/mcp.json`.
Every skills-v6 arm has the same change; nothing else changed.