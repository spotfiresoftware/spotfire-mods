# insight-skills-v5.1-neutral-2026-11-18

v5.1 (`insight-skills-v5.1-2026-11-18`) with its new rules replaced by neutral ones of about the same length
(AGENTS.md 9,241 characters against v5.1's 9,393 and v5's 8,048). Everything else is v5.1's: the routing rows, the new
and corrected guides, the pitfalls.

| v5.1 rule | Replaced by |
| --- | --- |
| A failure reaches the AI | Name files in kebab-case |
| Fix the bug everywhere | Comment the reason |
| Port or retire completely | Keep imports tidy |
| No test-only scripts for users | Prefer small functions |
| Build before reading type errors after a manifest change (Level 1) | Each `SKILL.md` step on one numbered line, examples at the end |
| Verify with the defaults a skill passes, and a second run (Level 3) | Name an assertion script after the script it checks |

**Why:** random rules have been found to improve a coding agent as much as curated ones (Zhang et al., "Guardrails Beat
Guidance", arXiv 2604.11088). If v5.1 ≈ this arm, v5.1's gain comes from its guides and routing, not its rules'
content; if v5.1 > this arm, the rules' content matters. The corrected error-handling guide stays in both, so the
"failure reaches the AI" content is still in the guides here; only the rule in AGENTS.md is gone.

The neutral rules are plausible style rules that no skills-v6 rubric criterion checks (checked when the tasks were
wired in).

## Apply

```yaml
- name: insight-skills-v5.1-neutral-2026-11-18
  dir: ../variants/insight-skills-v5.1-neutral-2026-11-18
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```

## 2026-11-18: the MCP relay

AGENTS.md's Level 2 item, and the notice when the Spotfire MCP server is missing, have the AI-plugin template's text
for the MCP relay (`spike/mcp-relay` `06f549cc`, merged into `dev/mods-eval`): the project's `npm run dev` starts
the development server and its relay on a free port, the user pairs it in Spotfire's Mods development panel, and the
coding client's `spotfire` server (`.mcp.json`) attaches to it; `connect_mod` takes the URL printed in that terminal.
It replaces the dev server at `http://127.0.0.1:8090/` and Spotfire's MCP server at `:47811` in `.vscode/mcp.json`.
Every skills-v6 arm has the same change; nothing else changed.
