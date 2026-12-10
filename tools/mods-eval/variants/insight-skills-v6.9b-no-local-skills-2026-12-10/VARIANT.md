# insight-skills-v6.9b-no-local-skills-2026-12-10

`insight-skills-v6.8-pointer-2026-12-09` with no project skills in the project: `.claude/skills/` is removed (the
experiment also removes the starter's copy), so the project holds only `AGENTS.md` (and `CLAUDE.md`) of the coding
agent's files. The four skills are read as documents from the installed SDK,
`node_modules/@spotfire/mods-sdk/knowledge/coding-agent/skills/<name>/SKILL.md`.

- `docs/coding-agent/instructions.md`, "Start with the skills": the table gives each skill's file and when to read it
  ("before any Spotfire expression", "before a script adds or changes pages, charts, …", as the skills' descriptions
  say), "read the one for the topic in full before you write code, each time its topic comes up", and where to find a
  skill another one names.
- `AGENTS.md`: "which skills and docs to read" instead of "which project skills (`.claude/skills/`, if any)".

The risk: without the skills' descriptions in front of the model, it reads them only when the instructions send it
there. Compared with `insight-skills-v6.9a-skill-pointers-2026-12-10` in `experiments/claude-v6.9-skills.yaml`.
