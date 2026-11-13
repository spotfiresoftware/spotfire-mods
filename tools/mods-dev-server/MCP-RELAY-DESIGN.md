# Mods development server and MCP relay

Status: transport spike verified on 2026-11-13; direct-tool routing implemented
and automatically tested; real tools verified in rebuilt Analyst, with Web
Player real-tool validation pending.

The shared document-view tool service is implemented in
[Extract document-view tools from the AI webview (`6cf10e2`)](https://github.com/spotfire-engineering/sf-engr-dxp/commit/6cf10e224273876293a39515e1e84c7a33bbd83d).
See the [document-scoped tool-access decision](https://github.com/spotfire-engineering/sf-engr-dxp/blob/dev/AnalystMCP/src/Web.Controls/Ai/DOCUMENT-TOOL-SERVICE-DECISION.md)
for the implemented boundary and remaining policy questions. This extraction
does not itself route production tools through the relay.

## What the spike established

The same connection path reached real C# in Analyst and Web Player:

```text
VS Code / external agent
  -> MCP stdio
  -> mods dev server
  -> browser-originated WebSocket
  -> existing authenticated typed webview channel
  -> document-scoped C#
```

Two recorded probes per client returned distinct nonces, a stable view ID and
backend timestamps. C# reported `DesktopClient` in Analyst and `WebClient` in
Web Player. No manifest or AI-model setup was required. Web Player was routed
to a rebuilt native debug worker; its instance ID matched the analysis URL.

The diagnostic resource remains available. A diagnostic-only `relay_probe`
tool was added because the VS Code resource browser was difficult to use.
An optional private connection file works around hidden stderr output.
Neither is the proposed production tool API.

Automated checks cover stdio isolation, correlation, pairing/origin rejection,
timeouts, backend errors, disconnect/no replay and legacy serving/reload.
The backend is simulated in those tests; the live probes are separate evidence.
The later direct-tool evidence is recorded below. HTTPS, a remote Web Player
worker, browser permission variations, large results, production permissions
and live Web Player tool execution are **not yet proven**.

Spike implementation:
- DXP: `dev/AnalystMCP`, commit `be8bc73d0ee`.
- Mods: `spike/mcp-relay`, commit `2024d2b`.

## Product contract

- One explicit Spotfire UI connection enables MCP relay and mod development.
- Connecting works without a manifest. A manifest can appear later.
- VS Code owns the MCP-mode dev-server process. Existing terminal CLI and Node
  API remain supported; stdio cannot attach to an already-running process.
- The relay controls one explicitly paired analysis per process. No automatic
  targeting of the active analysis and no analysis-opening/switching tools.
- Keep the existing Analyst HTTP MCP endpoint working during migration.
- Production tools come from the same C# implementations as Ask Spotfire.
  Calling them directly does not send an assistant message or require an LLM.
  `ask_spotfire`, when available, is a separate way to delegate to the assistant.

## Ownership and reuse

| Layer | Owns | Must not own |
|---|---|---|
| Node dev server | MCP SDK/stdio, pairing, bounded request routing, serving and watchers | Tool schemas, document selection, permissions or execution logic |
| Browser frontend | Outgoing socket, authenticated backend forwarding, connection status, browser-side mod downloads | An alternate tool implementation or authority to bypass backend checks |
| Document-scoped C# | Catalogue, instructions, validation, authorization, execution, prompts and result conversion | A worker-global "current document" or a new inbound listener |

`DocumentToolService` now owns the shared direct-tool construction, catalogue
and document-view execution context. The root document webview owns its lifetime;
it does not depend on the AI panel being visible. Existing AI Insights licensing
and assistant initialization are unchanged. The AI webview retains its
assistant-specific contributions and Desktop-only HTTP registration.
`LocalMcpToolSource` already supplies impersonation, document-view association,
snapshot reads and progress cancellation. `LocalMcpServer` supplies MCP schema
and result conversion, progress and client elicitation. Extract/reuse these
seams; do not instantiate the HTTP-server singleton in a Web Player worker.

Source seams: [spike adapter](mcp.js), [tool construction][tool-construction],
[execution context][tool-source], [MCP conversion/dispatch][mcp-server] and
[current local mod downloads][mod-tools].

Reuse this service from the relay rather than moving or duplicating the tools
again. Expose assistant-only features only when their actual
services are available, without manufacturing an AI conversation for direct
tool calls. Preserve existing export-data/export-image, editing, trust and
license checks on every execution, not just discovery.

## End-to-end tool calling

### First routing slice

The current integration adds `tools/list`, `tools/call` and an instructions
resource at `spotfire-relay://document/instructions`. C# supplies the descriptors,
guide and results through `DocumentToolService`; Node keeps only the diagnostic
`relay_probe` tool locally.

Protocol version 2 assigns a fresh attachment generation. Short typed-webview
submissions execute on a fresh worker thread; completions use typed events.
The typed argument is named `attachmentId`: `generation` is reserved for the
typed-webview transport's numeric counter. Socket envelopes retain `generation`.
Cancellation bypasses ordinary execution. Disconnect ends the attachment,
cancels its current request and never replays it. Only one ordinary backend
request runs at a time; concurrent requests fail explicitly as busy.

Discovery notifications cover pairing, disconnection, preference changes and
tool-call completion. Lists and calls rebuild the currently permitted catalogue.
The source excludes assistant/navigation tools and all legacy local-mod tools:
worker-side localhost downloads are not a valid Web Player mod-loading path.
Existing HTTP MCP and terminal development-server behavior remain unchanged.

Limits are 64 KiB per request, 4 MiB per backend result, 16 pending transport
requests and 4096 unique requests per attachment before explicit reconnection.
The socket limit is 8 MiB. `--timeout` remains 10 seconds by default, configurable
up to 60 seconds. Cancellation, timeout or oversized-result errors can leave a
mutation's outcome unknown: inspect the document before retrying.

MCP progress and elicitation forwarding, browser-mediated mod tools and inspector
tunneling are not part of this slice. No confirmation is auto-accepted; tools
retain their existing backend prompt/trust behavior. Rebuilt-client validation
is separate from the earlier live diagnostic-probe evidence.

Automated tests exercise real C# discovery, reads and a page-title mutation,
permission withdrawal, cancellation/busy handling and duplicate-request refusal.
Transport tests cover instructions, text/image/structured content and tool
errors, stale generations, disconnect/no replay and the exact 64 KiB boundary.
Existing HTTP MCP and normal dev-server serving/reload tests still pass.

### Rebuilt Analyst evidence (2026-11-13)

The actual Node MCP stdio client paired through the Mods development UI, without
a manifest, an opened AI panel or model setup. It discovered 23 document tools
plus `relay_probe`; C# identified the client as `DesktopClient`.
`get_current_context` returned the active page and `search_document_entities`
found the disposable one-row `relay-spike` table. Both calls returned
`isError: false`. The instructions resource returned 21,707 characters.
The test client then closed its relay, ending the connection without replay.

This live check caught a typed-envelope naming collision that the isolated
transport tests could not detect. A regression test reproduces the original
failure through the real typed-webview invocation path and passes after the fix.
The final relevant Web test selection passes 47 tests on net48 and 46 with one
expected skip on net10.0. HTTP MCP tests pass 13 per framework, browser-relay
tests pass 13, and the full mods dev-server suite passes 38.

Web Player real-tool verification remains pending: a running Worker Host locks
module files needed for rebuilt-worker deployment. It was left running.
The earlier `WebClient` probes establish transport only; they are not evidence
that these real-tool calls have run in Web Player.

### Target contract, including follow-up capabilities

Use a versioned relay envelope, not arbitrary access to webview methods. Node
terminates MCP; the private relay carries an explicit allowlist of operations.
Negotiate protocol/features and bind an attachment generation to one document.

1. MCP initializes before pairing. Production document tools are absent while
   disconnected; local connection status remains accessible.
2. The browser pairs and asks its document bridge for the current tool
   descriptors, instructions and capabilities. C# is authoritative.
3. Node publishes those descriptors and sends `notifications/tools/list_changed`
   on attachment, detachment or catalogue changes. Calls always revalidate.
4. `tools/call` becomes a relay request carrying generation, request ID, tool
   name, arguments and relevant negotiated progress metadata.
5. A short typed-webview submission starts backend work. Results, progress and
   prompt requests return asynchronously through existing event mechanisms.
   Never hold the application thread while waiting for an external client.
6. C# invokes the shared source in the correct user/document context. Mutations
   use existing application-thread/transaction paths; reads use existing
   snapshots. Node and the browser do not reinterpret successful results.
7. Preserve MCP text/image blocks, structured output and tool-error status.
   Distinguish tool failure from malformed protocol, permission refusal,
   cancellation, timeout and disconnected/unknown outcome.
8. Cancellation and elicitation responses travel independently of ordinary
   execution. Use the existing Spotfire prompt fallback when the MCP client
   lacks the required elicitation capability; never silently accept a prompt.

Bound the queue and payload sizes. Start conservatively with serialized
ordinary tool execution per attachment, but keep cancellation, prompt replies,
progress and completion channels serviceable. Audit existing agent/prompt
tools before imposing serialization: a response/control tool must not queue
behind the very call waiting for it.

On disconnect or document closure, cancel outstanding work and reject pending
requests. Discard old-generation replies; never replay a mutation or silently
move a request to another analysis. Cancellation or loss of the result does not
prove that a mutation was rolled back.

Do not expose `open_analysis` or `list_recent_analyses`. Do not automatically
re-export downstream MCP/A2A tools through this relay.

## One connection, optional manifest, unchanged legacy workflows

Keep `/live-reload` and its literal `reload` message unchanged. It broadcasts
to preview/per-mod sockets and must never carry executable tool requests.
Use `/mcp-relay` on the existing HTTP port for the new protocol.

Add capability discovery to distinguish new servers from legacy servers.
Preserve path-specific manifest URLs and nondefault ports. Fall back only after
identifying a legacy server, not after authentication or protocol failure.

The connection owns relay status independently of loaded mod contributions:

- No manifest: relay-only, visibly waiting for a manifest.
- Manifest appears: notify the browser and use existing loading/trust flow.
- Invalid manifest: show a mod-loading error; keep MCP connected.
- Manifest removed: keep the installed mod; report development source missing.
- Disconnecting a mod does not disconnect the server/relay.

`connect_mod` needs special treatment: its current C# implementation fetches
localhost from the worker. In Web Player that is the wrong machine. Route local
asset reads through the paired browser's existing download/upload path, with
bounded payloads and existing trust/validation. Source-map retrieval needs the
same browser-versus-worker distinction. Do not expose a generic filesystem,
network-fetch or arbitrary backend-invocation tunnel.

## One mod can contain several contribution types

Extend the **existing mod manifest**, not a new package/catalogue format.
One mod keeps its identity, version, files and shared assets, and can declare
visualization, action, read-only-script, agent and skill contributions.

Use stable contribution IDs. Read-only scripts remain scripts, not separate
mods. Sharing assets does not merge execution contexts: visualization sandbox,
action runtime, snapshot reads and assistant discovery retain their boundaries.
Preserve existing manifests unchanged. Mixed contributions require explicit
format/API-version support and defined old-client rejection/compatibility-save
behavior; do not silently load only the supported subset.

This is a parallel design track, not a prerequisite for production relay tools.
Multiple independent mod identities and multiple paired analyses are deferred.

## Delivery order and acceptance

| Slice | Work | Acceptance |
|---|---|---|
| 1. Browser/deployment gate | HTTPS frontend with a remote worker; supported browser CSP/local-network behavior | Same real C# receipt, without security bypasses; record supported and blocked combinations |
| 2. Shared document tool source | Extract construction/context from `AiWebView`; preserve HTTP host behavior | Direct read tools available with AI panel closed and no model configured; HTTP regression tests pass |
| 3. First real tools | Relay discovery, `document_overview`, then one approved mutation using existing editing gates | Same tool schema/result in both clients; read succeeds and edit-disabled mutation is refused |
| 4. Full call lifecycle | Async completion, cancellation, progress, prompts, generation checks, bounded execution | No prompt/cancellation deadlock, no replay after lost mutation result, image/structured-result fidelity |
| 5. Unified dev connection | Capability discovery, optional-manifest notifications, browser-mediated `connect_mod` | Relay-only connects; adding a manifest loads without reconnecting; old/new compatibility matrix passes |
| 6. Release hardening | Pairing UX, diagnostics, deployment policy, payload/time limits and reconnect rules | Actionable errors and secret-free ordinary logs; documented supported browser/server matrix |

Slices 1 and 2 can proceed independently; 3 depends on 2, 4 builds on 3, 5 can
start independently but its tool acceptance depends on 3/4, and 6 closes all.
After slice 3, expand tool coverage in small groups rather than publishing every
existing tool before its thread, permission, prompt and result semantics work.

Compatibility matrix: old client/new normal server; new client/old server;
new client/new MCP-mode server; existing CLI and Node API. Keep snapshot,
reload, manifest-path and busy-port behavior intact in normal mode. MCP mode
keeps stdout exclusively protocol, diagnostics on stderr, fixed loopback
binding and explicit busy-port failure.

## Decisions still to close

- Pairing UX when stderr is hidden: dedicated local connection page or SDK/IDE
  integration versus the spike's opt-in private file. Never put secrets in
  analyses, mod metadata, source control or HTTP request URLs.
- Key lifetime/rotation, explicit reconnect and origin policy for deployed Web
  Player and changing Analyst local ports. A secret grants pairing, not rights.
- Production administrator policy for external-agent tool access and any
  difference from existing Ask Spotfire/external export permissions.
- Validate the guide resource in actual IDE use: catalogue notifications alone
  do not update initialization instructions or prove an agent reads the guide.
- Validate the first slice's conservative payload/time limits and large-image
  delivery against real analyses before settling production defaults.
- Exact concurrency classification for long-running agent and prompt tools.
- Mixed-manifest schema, signing/trust scope, partial reload and compatibility
  saves. Do not let these delay the first real document tool.

Inspector tunneling, analysis switching and multiple targets are outside v1.
The spike demonstrates transport feasibility, not production readiness.

[tool-construction]: https://github.com/spotfire-engineering/sf-engr-dxp/blob/6cf10e224273876293a39515e1e84c7a33bbd83d/src/Web.Controls/Ai/DocumentToolService.cs
[tool-source]: https://github.com/spotfire-engineering/sf-engr-dxp/blob/6cf10e224273876293a39515e1e84c7a33bbd83d/src/Web.Controls/Ai/LocalMcp/LocalMcpToolSource.cs
[mcp-server]: https://github.com/spotfire-engineering/sf-engr-dxp/blob/be8bc73d0ee/src/Framework/Ai/Mcp/LocalServer/LocalMcpServer.cs#L775
[mod-tools]: https://github.com/spotfire-engineering/sf-engr-dxp/blob/be8bc73d0ee/src/Web.Controls/Ai/LocalMcp/LocalMcpModTools.cs#L116
