# insight-skills-v5-review-2026-11-16

v5 (`insight-skills-v5-2026-11-15`) plus one Claude Code subagent, `.claude/agents/convention-reviewer.md`: a
read-only reviewer (Read, Grep, Glob; Sonnet 5.5) that checks the changed files against the project's rules in a fresh
context and returns at most 300 words of violations. Nothing else differs: AGENTS.md, the project skills and the docs
are v5's, and nothing tells the agent to delegate. Whether to call it is the main agent's decision, from the
subagent's description ("Use proactively when you have written or changed a skill… before you report the work as
done"), the way Claude Code's documentation recommends encouraging delegation.

## Why a reviewer, not a reader

- In earlier runs, reading through a subagent didn't pay: Sonnet never used a reader on its own (v5-agents, 0 runs),
  and when told to (v4-delegate) runs cost 43% more and took 84% longer, without a quality gain; saved context is
  cheap cache reads.
- The failures that remain are missed conventions (all failures in 216 runs; on the ADS port v4.1 left built-in
  steps and script-written sentences). A check in a fresh context, against the rules only, may catch what the main
  agent, deep in a long port, overlooks.
- Read-only work that returns a short answer is what subagents do well in coding (Cognition, "Don't Build
  Multi-Agents", 2025; Anthropic, "Effective context engineering for AI agents", 2025); it writes no code, so it makes
  no conflicting decisions.

## Measured so far

- `runs/skills-v5-review-20261116` (Sonnet, ads-port and ads-playbook-from-spec × 3): 6/6 passed. The reviewer was
  called in all 6 runs, unprompted. Against skills-v5's v5 runs: ads-port 3/3 against 3/3 at $5.45 against $4.40 mean
  agent cost (+24%); spec 3/3 against 2/3 (that failure was a grading artifact) at $3.86 against $3.83. No measurable
  quality gain: v5 alone already passes every critical criterion here. The non-critical `retired` (leftovers of the
  port) failed 0/3 with and without the reviewer. See `tasks/knowledge/FINDINGS-2026-11-17.md`.
- Probe: `runs/skills-v5-review-probe-20261116` (Sonnet, 1 run per task): the agent called the reviewer once in each run,
  unprompted, after implementing. Both runs passed every check and the judge (3 votes). On ads-port the review listed
  a bookmark named with the record time (a new one on every run), read-only scripts returning finished sentences, and
  SKILL.md steps that don't pass an argument the script needs. Agent cost $4.49 (ads-port) and $4.27
  (ads-playbook-from-spec), against v5's $4.07 median on ads-port and $3.44 on the spec task; 30 and 42 minutes.

## Measures

`subagents_spawned`, `subagent_types`, `subagent_input_cost_usd`, `subagent_gathered_tokens`,
`subagent_returned_tokens` in `runs.csv`; criteria passes against v5 on the long tasks (ads-port,
ads-playbook-from-spec).

## Apply

```yaml
- name: insight-skills-v5-review-2026-11-16
  dir: ../variants/insight-skills-v5-review-2026-11-16
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```