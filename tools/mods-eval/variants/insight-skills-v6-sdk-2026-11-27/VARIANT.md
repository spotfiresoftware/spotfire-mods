# insight-skills-v6-sdk-2026-11-27

`insight-skills-v6-2026-11-27` with its knowledge shipped inside the mods SDK instead of copied into the project:
`docs/` is installed by the harness as `node_modules/@spotfire/mods-sdk/knowledge/` (`sdkKnowledge: docs`), the
project gets only AGENTS.md, CLAUDE.md and `.claude/`, and every path to `docs/` points there. AGENTS.md says where the
knowledge is and that searches respecting `.gitignore` skip `node_modules`. The API index generator writes next to
itself. Built with `node scripts/build-sdk-variant.mjs variants/insight-skills-v6-2026-11-27 <this folder>`.

Question: does reading the knowledge from the SDK (so a new SDK version brings new knowledge) cost passes or reads
against v6?

## Apply

```yaml
- name: insight-skills-v6-sdk-2026-11-27
  dir: ../variants/insight-skills-v6-sdk-2026-11-27
  include: [AGENTS.md, CLAUDE.md, .claude]
  remove: [docs]
  sdkKnowledge: docs
```
