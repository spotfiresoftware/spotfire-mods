# insight-skills-v6.4-pointer-2026-12-04

The files the test release (`tools/release`, test2, `fd8d7ff8`) installs in a new AI plugin project, so that the
evaluation measures what testers get:

- **`AGENTS.md`, `CLAUDE.md`, `.claude/skills/`:** written by `mods-sdk new ai-plugin`. `AGENTS.md` is a short pointer:
  "read `node_modules/@spotfire/mods-sdk/knowledge/coding-agent/instructions.md` in full and follow it", with an empty
  "Project notes" section.
- **`docs/`:** `tools/mods-sdk/knowledge` as shipped in the SDK (installed as `sdkKnowledge`), including
  `coding-agent/instructions.md`.

Against `insight-skills-v6.3-sdk-2026-12-03` (the same instructions inline in `AGENTS.md`), it changes:

- **Pointer:** the instructions are behind one indirection in `node_modules`, which the agent must open by path.
- **Connect to Spotfire first** (`fd8d7ff8`): for a new or changed feature, start `npm run dev` without asking, give
  the exact pairing steps (Tools > Development > Mods development > Development server URL > Connect), and read the
  analysis's tables, columns and status-like values **before** writing the BRD; open questions offer the analysis's
  columns and values as choices. Level 2 verification refers to this section. The agent shows the pairing URL with its
  key in its message and waits for the answer before writing the BRD (`copilot-pointer-20261204`, first run: the
  agent withheld the key, reading "keep the URL out of … anything else you write" as covering its messages, and coded
  without Spotfire; the wording was fixed before the experiment was restarted).
- **Security section** and the `describe_entity /Skills` + `invoke_verb read` wording adopted since v6.3
  (`b83869fe`, `17eabcf9`).
