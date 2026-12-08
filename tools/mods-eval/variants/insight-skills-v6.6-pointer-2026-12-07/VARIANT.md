# insight-skills-v6.6-pointer-2026-12-07

`insight-skills-v6.5-pointer-2026-12-05` (test5) with one gap of FINDINGS-2026-12-06 closed, generically worded:

- **Pairing in fixes.** In bug-fix tasks the agent connected only when it verified, found its server stopped, and
  ended with "to verify, run `npm run dev` and `npm run dev:pair`" for the user to do. The user's `npm run dev` then
  failed because the agent's own server still held the project. Copilot v6.5: 5 of 27 runs had a pairing turn without
  the URL, 4 of them in ads-payback-window and ads-recording-fanout. Claude Code v6.5: none in 10.
  - `docs/coding-agent/instructions.md`, "Connect to Spotfire first": `npm run dev` saying this project's server
    already runs means the server is the agent's own (use it); the agent runs `npm run dev` and `npm run dev:pair`
    itself and never asks the user to, when it can run commands; a fix connects exactly as a new request does, when it
    verifies.
  - Verification, Level 2: also for fixes, `npm run dev:status`, restart a stopped server itself, `npm run dev:pair`,
    ask to pair with the URL and steps and wait; never end with "to verify, run …" for the user.
  - `docs/coding-agent/instructions-visualization.md`: the same, in its connect steps.

Nothing else differs from v6.5. `AGENTS.md`, `CLAUDE.md`, `.claude/skills/` are unchanged; `docs/` is
`tools/mods-sdk/knowledge` with these edits.
