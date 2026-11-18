# insight-skills-v5.1-caps-2026-11-18

v5.1 (`insight-skills-v5.1-2026-11-18`) with every Spotfire MCP tool described by what it does, never by name. The
tools' names and arguments can change between Spotfire versions; this arm tests whether agents still find and use them.

- AGENTS.md "Verification" defines a vocabulary once: **the load tool** (load the mod from the dev server), **the
  verify tool** (run a script in a transaction that is undone, with an optional assertion script and render; returns
  passed, the result, the error and stack, the console output), **the table lookup tool**, **the query tool**, **the
  function catalog tools**. "Find each among the server's tools by its description."
- 45 mentions in 18 files rewritten (`run_verification`, `connect_mod`, `search_document_entities`,
  `describe_document_entity`, `list_available_functions`, `describe_functions`, `run_sql`, `mcp__spotfire__…`, and the
  tools' argument and result names such as `assertionScriptId`, `Script.Result`, `TableName`), plus the runtime
  built-ins named in the guides index. No Spotfire tool name remains.

Measure: passes against v5.1, and whether the tools are still used (load and verify in at least 90% of runs; the
`mcp-calls.csv` of the run).

## Apply

```yaml
- name: insight-skills-v5.1-caps-2026-11-18
  dir: ../variants/insight-skills-v5.1-caps-2026-11-18
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```