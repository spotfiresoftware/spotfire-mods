# insight-skills-v5.1-2026-11-18

v5 (`insight-skills-v5-2026-11-15`, in the template since 2026-11-18) plus what skills-v5 showed missing
(`tasks/knowledge/FINDINGS-2026-11-17.md`). Written from the skills-v5 runs only, before any skills-v6 held-out task was
seen; the held-out tasks were written by a separate author without access to `variants/`.

## What changed from v5

| Change | Why (skills-v5 evidence) |
| --- | --- |
| **Rules in AGENTS.md:** a failure reaches the AI (return `{ error }` or throw, never only a notification); fix the bug everywhere; port or retire completely; no test-only scripts for users | Our own reference port hid a failure in a notification, which `run_verification` reported as passed; `others` (same bug elsewhere) 0/3 and `retired` (port leftovers) 0/9 in every pack; a verification-only script was left in a mod |
| **Verification:** build before reading type errors after a manifest change; call `run_verification` with the defaults a skill passes and check a second run | Most of v5's wrong-name errors were the agent's own script parameters before `env.d.ts` was regenerated; the start bug hid behind one hand-picked call |
| **Routing rows** in `spotfire-mod-design`: charts from two tables and tree maps, marking rows from a script, tag columns, bookmarks (own row), failures | The tree map passed exactly when the composition pattern was read (no routing to it); bookmarks guide read in 1 of 12 runs |
| **New guides:** `guides/visualizations/chart-data-from-two-tables.md` (a visual reads only its own table; tree map axes; `ActiveVisualReference = visual.Visual!`), `guides/action/tag-columns.md`, `guides/action/marking-rows-from-a-script.md` | Tags stored in a document property in 4 of 6 runs; the tree map sized through another table in 3 of 6 |
| **Corrected guides:** `error-handling-pattern.md` (rewritten: return `{ error }`), `best-practices.md`, `diagnostic-logging.md`, `utils/notifications.ts` | They said a notification was an action script's only channel and `console.log` was lost; `run_verification` returns both |
| **Pitfalls:** `Bookmark.Name` on the wrong class, `Properties.Contains`, `Scale.Reverse`, `ScaleAxis.LabelOrientation`, `ShowNothing`, `ActiveVisualReference = treemap`, a categorical tree map color, a cross-table axis, tags in a property | The real API guesses of skills-v5 |

The guides' code type-checks against the snapshot's `api.d.ts`; the tag and tree map code was verified live in
skills-v5; `mods-eval knowledge`: 0 unknown names.

## Arms built from it (skills-v6)

- `insight-skills-v5.1-neutral-2026-11-18`: the four new AGENTS.md rules and the two verification sentences replaced
  by neutral rules of about the same length; guides, routing and pitfalls unchanged.
- `insight-skills-v5.1-caps-2026-11-18`: every Spotfire MCP tool described by what it does, no tool names.

## Apply

```yaml
- name: insight-skills-v5.1-2026-11-18
  dir: ../variants/insight-skills-v5.1-2026-11-18
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```

## 2026-11-18: the MCP relay

AGENTS.md's Level 2 item, and the notice when the Spotfire MCP server is missing, have the AI-plugin template's text
for the MCP relay (`spike/mcp-relay` `06f549cc`, merged into `dev/mods-eval`): the project's `npm run dev` starts
the development server and its relay on a free port, the user pairs it in Spotfire's Mods development panel, and the
coding client's `spotfire` server (`.mcp.json`) attaches to it; `connect_mod` takes the URL printed in that terminal.
It replaces the dev server at `http://127.0.0.1:8090/` and Spotfire's MCP server at `:47811` in `.vscode/mcp.json`.
Every skills-v6 arm has the same change; nothing else changed.
