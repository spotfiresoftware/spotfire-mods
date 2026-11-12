# insight-skills-v4.1-2026-11-12

v4 (`insight-skills-v4-2026-11-11`, adopted after skills-v3: [FINDINGS-2026-11-12.md](../../tasks/knowledge/FINDINGS-2026-11-12.md))
with one correction: `AGENTS.md` names the starter's example files of the ai-plugin template as committed, the
`calculated-columns` skill with `describe-table` and `add-calculated-column`.

v4 named `data-completeness`, `check-completeness` and `add-incomplete-rows-page`: the snapshot of skills-v2 and
skills-v3 had been built from an uncommitted template edit that had them. The snapshot is now rebuilt from the
committed template (2026-11-12), and v4.1 describes it. Nothing else differs from v4; v4 stays as it ran in skills-v3.

This is the knowledge the ai-plugin template ships from 2026-11-12, and the control of skills-v4.

## Apply

```yaml
- name: insight-skills-v4.1-2026-11-12
  dir: ../variants/insight-skills-v4.1-2026-11-12
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```