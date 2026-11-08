# minimal-2026-11-08

A variant with no knowledge for the coding agent: how a bare agent does on the starter project, without instructions.

It applies nothing from this folder. The experiment config gives it `include: []` and removes the starter's own
knowledge from the workspace:

```yaml
- name: minimal-2026-11-08
  dir: ../variants/minimal-2026-11-08
  include: []
  remove: [AGENTS.md, CLAUDE.md, docs]
```

What the agent still has:
- **The project:** `README.md`, the starter skill (`skills/calculated-columns/SKILL.md`), its two example scripts,
  `mod-manifest.json`, `package.json` and `.vscode/mcp.json`. The README is kept because every project created from
  the template has it. It mentions `AGENTS.md` and `docs/spotfire-api/`, which are absent here.
- **The SDK:** the type declarations in `node_modules/@spotfire/mods-api`, and the `mods-sdk` commands.
- **Spotfire's MCP server:** its tools and their descriptions.

Without `docs/`, the starter's `postinstall` (`npm run api-index`, which runs `docs/spotfire-api/generate-index.mjs`)
has nothing to run. The harness skips it and records why in `run.json` (`postinstallSkipped`), so there is no API
index either.

Never add files to this folder that a run should see: write them in the config's `include` instead.
