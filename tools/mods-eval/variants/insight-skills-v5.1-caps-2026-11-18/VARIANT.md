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

## 2026-11-18: the MCP relay

AGENTS.md's Level 2 item, and the notice when the Spotfire MCP server is missing, have the AI-plugin template's text
for the MCP relay (`spike/mcp-relay` `06f549cc`, merged into `dev/mods-eval`): the project's `npm run dev` starts
the development server and its relay on a free port, the user pairs it in Spotfire's Mods development panel, and the
coding client's `spotfire` server (`.mcp.json`) attaches to it; `connect_mod` takes the URL printed in that terminal.
It replaces the dev server at `http://127.0.0.1:8090/` and Spotfire's MCP server at `:47811` in `.vscode/mcp.json`.
Every skills-v6 arm has the same change; nothing else changed.
