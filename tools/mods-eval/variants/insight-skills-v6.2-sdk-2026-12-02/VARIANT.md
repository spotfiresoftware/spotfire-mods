# insight-skills-v6.2-sdk-2026-12-02

`insight-skills-v6.2-2026-12-02` with its knowledge shipped inside the mods SDK instead of copied into the project:
`docs/` is installed by the harness as `node_modules/@spotfire/mods-sdk/knowledge/` (`sdkKnowledge: docs`), the
project gets only AGENTS.md, CLAUDE.md and `.claude/`, and every path to `docs/` points there. Against
`insight-skills-v6.1-sdk-2026-12-01` only the Level 2 verification text of AGENTS.md differs (see v6.2's VARIANT.md):
`npm run dev:status` and `dev:pair`, the `spotfire` server attaching by itself, and no reaching Spotfire from a shell.
Needs a starter snapshot with the merged dev server (`npm run snapshot` from 2 Dec on). Built with
`node scripts/build-sdk-variant.mjs variants/insight-skills-v6.2-2026-12-02 <this folder>`.

## Apply

```yaml
- name: insight-skills-v6.2-sdk-2026-12-02
  dir: ../variants/insight-skills-v6.2-sdk-2026-12-02
  include: [AGENTS.md, CLAUDE.md, .claude]
  remove: [docs]
  sdkKnowledge: docs
```
