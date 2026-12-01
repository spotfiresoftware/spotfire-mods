# insight-skills-v6.1-sdk-2026-12-01

`insight-skills-v6.1-2026-12-01` with its knowledge shipped inside the mods SDK instead of copied into the project:
`docs/` is installed by the harness as `node_modules/@spotfire/mods-sdk/knowledge/` (`sdkKnowledge: docs`), the
project gets only AGENTS.md, CLAUDE.md and `.claude/`, and every path to `docs/` points there. This is the form the
SDK ships (v6-sdk was adopted on 30 Nov); against `insight-skills-v6-sdk-2026-11-27` only the Level 2 verification
text of AGENTS.md differs (see v6.1's VARIANT.md). Built with
`node scripts/build-sdk-variant.mjs variants/insight-skills-v6.1-2026-12-01 <this folder>`.

## Apply

```yaml
- name: insight-skills-v6.1-sdk-2026-12-01
  dir: ../variants/insight-skills-v6.1-sdk-2026-12-01
  include: [AGENTS.md, CLAUDE.md, .claude]
  remove: [docs]
  sdkKnowledge: docs
```
