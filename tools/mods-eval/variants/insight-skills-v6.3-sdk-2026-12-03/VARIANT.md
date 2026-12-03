# insight-skills-v6.3-sdk-2026-12-03

`insight-skills-v6.2-sdk-2026-12-02` (the template's knowledge since `fa30df56`, plus the `--allow-changes` line of
`a5b819dc`) with a lighter BRD/TDD step and data requirements (GAPS-SPOT-4580 gaps 1–2):

- **Templates:** `docs/templates/BRD.md` (goal, what users will ask, numbered requirements, rules and definitions, out of
  scope, assumptions and open questions) and `docs/templates/TDD.md` (parts, requirements → parts, data requirements,
  computations, running again, verification), about a page each.
- **AGENTS.md, "Requirements and design":** on every request, check BRD.md against it (write it if missing), ask only
  the open questions that change what is built or a figure, record other decisions as assumptions, update TDD.md, keep
  the documents, skills and scripts consistent, and report each requirement at the end. Existing design documents
  (e.g. `spec/`) are kept up to date instead of new ones.
- **Data requirements at run time:** each SKILL.md gets a "Data it needs" section (roles in plain words), from the
  TDD's data requirements (`design-patterns/roles-not-names.md`, `skill-runbook.md`).
- **`spotfire-mod-design`:** starts with the BRD/TDD step.
- **Clean-up:** the prototype's BRS/TDD references in the knowledge are rewritten; the `dynamic-resolution` guides are
  reorganised (insight-agent-only ones grouped and labelled; the general ones moved into their topics).

## Apply

```yaml
- name: insight-skills-v6.3-sdk-2026-12-03
  dir: ../variants/insight-skills-v6.3-sdk-2026-12-03
  include: [AGENTS.md, CLAUDE.md, .claude]
  remove: [docs]
  sdkKnowledge: docs
```
