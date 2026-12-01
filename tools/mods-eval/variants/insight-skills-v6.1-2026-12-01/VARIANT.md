# insight-skills-v6.1-2026-12-01

v6 (`insight-skills-v6-2026-11-27`) with only its Level 2 verification text changed, after the Copilot checks of
1 Dec 2026 (`tasks/knowledge/GAPS-SPOT-4580.md`, gaps 5 and 6). Everything else is v6.

## What changed from v6

| Change | Why |
| --- | --- |
| **Level 2 as four ordered steps:** start `npm run dev` first; have the user pair it and wait; find the Spotfire tools, and if they're missing after pairing **ask the user to start or restart the `spotfire` MCP server and wait** (VS Code: *MCP: List Servers* → `spotfire` → *Start*); then run the scripts | In VS Code agent mode the client started the `spotfire` server before the dev server; it failed, VS Code never retried it, and the agent ended with the Level 2–3 warning instead of asking. After a manual start it verified and passed |
| **The Level 2–3 warning only as a last resort**, after the user can't pair or start the server | Same: the warning read as an acceptable way to finish |
| **End to end, optional, with the user's consent:** the tool that sends a request to Spotfire's assistant (currently `ask_spotfire`) runs a skill as a user would; it changes the analysis for real | The VS Code agent found and used it unprompted, adding a page to the open analysis without asking |

The harness doesn't offer `ask_spotfire` to agents (it would change the shared fixture), so the end-to-end step is
not measured; its absence is handled ("skip it when the tool isn't there").

## Apply

```yaml
- name: insight-skills-v6.1-2026-12-01
  dir: ../variants/insight-skills-v6.1-2026-12-01
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```

The SDK form is `insight-skills-v6.1-sdk-2026-12-01`, built with `node scripts/build-sdk-variant.mjs`.
