# insight-skills-v5-haiku-delegate-2026-11-12

v5 (`insight-skills-v5-2026-11-12`) with delegated reading on a smaller model: a project subagent `doc-reader`
(`.claude/agents/doc-reader.md`, `model: claude-haiku-5-5`, tools Read, Grep and Glob) reads the guides and returns the rules and
code verbatim. The agent delegates only when the routing table in `spotfire-mod-design` lists three or more files for
what it builds; otherwise it reads them itself.

## What changed from v5

| Change | Why (skills-v3, v4-delegate) |
| --- | --- |
| `.claude/agents/doc-reader.md`: a reader on Haiku 5.5, read-only tools, verbatim rules and code. The model id is pinned: on Vertex, Claude Code's `haiku` alias runs Haiku 4.5 (checked 2026-11-12). | v4-delegate's Explore subagent inherited Sonnet: the reading cost as much as before, plus the report (43% more per run than v4). |
| `spotfire-mod-design`: delegate to `doc-reader` for three or more files, read directly for fewer. | Tasks that route to one or two guides gain nothing from a subagent; order bands and what-if route to many. |
| AGENTS.md's skill table mentions the subagent. | So the agent knows of it before loading the skill. |

## Apply

```yaml
- name: insight-skills-v5-haiku-delegate-2026-11-12
  dir: ../variants/insight-skills-v5-haiku-delegate-2026-11-12
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```