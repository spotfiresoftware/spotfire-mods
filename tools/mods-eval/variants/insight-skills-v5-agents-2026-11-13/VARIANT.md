# insight-skills-v5-agents-2026-11-13

v5 (`insight-skills-v5-2026-11-12`: script first) with two subagents defined on Haiku 5.5, and **no instruction on
when to use them**: the main agent decides, as it would in a user's project. For skills-v5, where the tasks are large
enough (brownfield, debugging, rich analysis, spec-driven features) for delegation to pay.

## What changed from v5

| Change | Why |
| --- | --- |
| `.claude/agents/doc-reader.md` (`model: claude-haiku-5-5`, Read, Grep, Glob): answers one question about the docs or `api.d.ts` in at most 400 words, with exact names, a short snippet and file references. | Replaces v5-haiku-delegate's verbatim reader: in the skills-v4 smoke test it returned up to 77 KB (about 19k tokens) on what-if, which Claude Code saved to a file and the main agent read back in chunks, so the main context gained nothing and the run took 864 s. |
| `.claude/agents/project-explorer.md` (same model and tools): answers a question about the project's own code (files, call paths, what reads or writes which properties, markings, pages) in at most 400 words. | Brownfield and debugging tasks need the agent to find its way in thousands of lines of someone else's code. |
| AGENTS.md, one neutral line under "The Spotfire API": the two subagents exist, and what each is for. | The user's direction: subagents are used without the user's knowledge; the main agent assesses the task. No rule on when to delegate. |

The model id is pinned: on Vertex, Claude Code's `haiku` alias runs Haiku 4.5 (checked 2026-11-12).

## Apply

```yaml
- name: insight-skills-v5-agents-2026-11-13
  dir: ../variants/insight-skills-v5-agents-2026-11-13
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```