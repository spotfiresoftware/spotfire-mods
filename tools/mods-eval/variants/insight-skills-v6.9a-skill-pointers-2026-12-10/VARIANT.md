# insight-skills-v6.9a-skill-pointers-2026-12-10

`insight-skills-v6.8-pointer-2026-12-09` with each project skill in `.claude/skills/` reduced to a pointer: the same
name and description (so the coding client still lists it and loads it by its description), and one instruction to
read the skill's full text from the installed SDK,
`node_modules/@spotfire/mods-sdk/knowledge/coding-agent/skills/<name>/SKILL.md`. The goal: the skills' text updates
with the SDK, without `npx mods-sdk coding-agent update`; only a change of a skill's name or description would need it.

`docs/` and the instructions are unchanged from v6.8. Compared with `insight-skills-v6.9b-no-local-skills-2026-12-10`
(no local skills at all) in `experiments/claude-v6.9-skills.yaml`.
