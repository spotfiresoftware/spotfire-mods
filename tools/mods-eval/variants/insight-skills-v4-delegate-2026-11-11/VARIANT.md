# insight-skills-v4-delegate-2026-11-11

`insight-skills-v4-2026-11-11` with one change, so an experiment arm isolates it: the agent has an **Explore
subagent read the guides** and return the applicable rules and exact code verbatim, instead of reading them itself.

- `.claude/skills/spotfire-mod-design/SKILL.md`: the section "What to read: send a subagent" (one Explore subagent
  with the request, the parts, the routed files, and a verbatim-return instruction); the agent reads a file itself
  only for what the subagent did not return, or for small files.
- `AGENTS.md`: the two mentions of reading docs point to that.

Why: in the skills-v2 run, knowledge read cost v3 about $0.20 per run on order bands and $0.24 on what-if; read
knowledge stays in the main context and is resent with every request. A subagent's reading stays in its own context.
The risk: v3's drill-down win came from exact guide text (separate marking, the empty-selection message); a summary
could drop such rules, hence the verbatim instruction.

Measure against v4: main-session knowledge cost, subagent cost (`subagent_input_cost_usd`, `other_models_cost_usd`),
pass rate, and the rule criteria (drill-down marking, empty message, rerun).

```yaml
- name: insight-skills-v4-delegate-2026-11-11
  dir: ../variants/insight-skills-v4-delegate-2026-11-11
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```
