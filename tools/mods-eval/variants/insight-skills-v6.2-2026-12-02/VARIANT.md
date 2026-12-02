# insight-skills-v6.2-2026-12-02

v6.1 (`insight-skills-v6.1-2026-12-01`) with only its Level 2 steps changed, for the mods dev server merged from
`spike/mcp-relay` on 2 Dec 2026 (`e2fd93de`): its `spotfire` MCP server waits for the dev server and reattaches by
itself, and `npm run dev:status`, `dev:pair` and `dev:stop` reach the project's server from any terminal. Everything
else is v6.1. Needs a starter snapshot with that dev server (`npm run snapshot` from 2 Dec on).

## What changed from v6.1

| Change | Why |
| --- | --- |
| **Step 1 asks `npm run dev:status` first,** and starts `npm run dev` only when it isn't running; `npm run dev:stop` to stop it, never a second one | The status names this project's server and URL. In copilot-v6.1 one agent started four dev servers |
| **Step 2 uses `npm run dev:pair`** when the agent can't read the line `npm run dev` printed, or it is more than five minutes old | 3 of 16 runs in copilot-v6.1-session (8 of 48 in copilot-v6.1) never showed the user a line to pair: the agent ran `npm run dev` where it couldn't read the output |
| **Step 3: the `spotfire` server attaches by itself;** restarting it is a fallback only when `dev:status` says Spotfire is connected and the tools are still missing | The new attach client answers the coding client at once, waits for the dev server and reattaches after restarts, so v6.1's "start or restart the server" step isn't needed |
| **Step 4 takes the server URL from `npm run dev:status`** | It is there even when the pairing line is gone |
| **Reach Spotfire only through the `spotfire` server, never from a shell** | In the copilot-v6.1-session trial an agent without its server ran `mcp.js --attach` from its shell and changed the analysis through `ask_spotfire` (FINDINGS-2026-12-02-session) |
| One sentence: `npm run dev` builds with an inline source map; build with `npm run build` before publishing | The merged SDK inlines the maps of debug builds |

## Apply

```yaml
- name: insight-skills-v6.2-2026-12-02
  dir: ../variants/insight-skills-v6.2-2026-12-02
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```

The SDK form is `insight-skills-v6.2-sdk-2026-12-02`, built with `node scripts/build-sdk-variant.mjs`.
