# Mods development server and MCP relay

Status: transport spike verified on 2026-11-13; direct-tool routing implemented
and automatically tested; real tools and unified mod development verified in
rebuilt Analyst and a local native Web Player worker on 2026-11-14.
Remote-worker/HTTPS and production-policy validation remain open.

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
The pairing URL is printed to stderr rather than written to a connection file.
Neither is the proposed production tool API.

Automated checks cover stdio isolation, correlation, pairing/origin rejection,
timeouts, backend errors, disconnect/no replay and legacy serving/reload.
The backend is simulated in those tests; the live probes are separate evidence.
The later direct-tool evidence is recorded below. HTTPS, a remote Web Player
worker, browser permission variations, large results, production permissions
and multi-user isolation are **not yet proven**.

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
  `ask_spotfire`, when the paired view has an assistant, delegates to that same
  assistant and returns the completed answer and structured execution report.
  The existing export-data gate and assistant cancellation apply in both Analyst
  and Web Player. The relay does not create another assistant or require the
  Analyst HTTP MCP endpoint.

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

The current integration adds `tools/list` and `tools/call`. C# supplies the descriptors
and results through `DocumentToolService`; Node keeps only the diagnostic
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
The socket limit is 8 MiB. `--timeout` is 120 seconds by default, configurable
up to 600 seconds. Cancellation, timeout or oversized-result errors can leave a
mutation's outcome unknown: inspect the document before retrying.

MCP progress and elicitation forwarding, browser-mediated mod tools and inspector
tunneling are not part of this slice. No confirmation is auto-accepted; tools
retain their existing backend prompt/trust behavior. Rebuilt-client validation
is separate from the earlier live diagnostic-probe evidence.

Automated tests exercise real C# discovery, reads and a page-title mutation,
permission withdrawal, cancellation/busy handling and duplicate-request refusal.
Transport tests cover text/image/structured content and tool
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

At this stage, Web Player real-tool verification was blocked by a running
Worker Host locking deployment files. The earlier `WebClient` probes established
transport only. The rebuilt-worker check below subsequently verified real tools.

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

Implemented discovery extends the existing `GET /@spotfire/api/info` response
with `capabilities.developmentConnection: 1`, and `capabilities.mcpRelay: 2` only
in MCP mode. A valid older response without capabilities, or a missing info
endpoint (404), identifies a legacy server. Authentication failures, invalid
responses and unsupported protocol versions are errors, not fallback triggers.
A private, single-use pairing fragment is required in MCP mode. It expires
after five minutes; disconnecting issues a new URL, and the development
terminal can replace an unused key. The default workflow is to start the
server for a project and paste its fresh key-bearing URL into Spotfire,
without configuring the Spotfire browser origin. The server remains
loopback-bound; a missing, expired or incorrect key cannot claim the single
analysis slot. Spotfire retains document authorization. `--origin` is an optional,
explicit additional restriction, preserved for existing configurations.

Clients opt into manifest notifications in the version-2 attachment with
`developmentConnection: 1` and the original `manifestPath`. The attached reply
includes `{ state: "missing" | "present" | "invalid", revision?, error? }`.
`manifestChanged` notifications carry that state and the attachment generation;
the revision hashes the manifest content. These notifications use `/mcp-relay`,
never `/live-reload`. The directory watcher handles creation, removal and atomic
replacement even when no preview or per-mod reload socket is connected.

The browser automatically attempts the first available manifest through the
existing trust/loading flow. Later manifest edits retain the existing manual
reload policy. Manifest notification handlers are serialized and stale
attachment loads are rejected before changing the document.

`connect_mod` needs special treatment: its current C# implementation fetches
localhost from the worker. In Web Player that is the wrong machine. Route local
asset reads through the paired browser's existing download/upload path, with
bounded payloads and existing trust/validation. Source-map retrieval needs the
same browser-versus-worker distinction. Do not expose a generic filesystem,
network-fetch or arbitrary backend-invocation tunnel.

The implemented relay reader downloads a strictly validated manifest and its
declared files through the paired browser, then uses the ordinary authenticated
Spotfire upload path. It accepts only the paired origin and files within the
manifest directory, rejects redirects, and bounds the manifest at 1 MiB,
the declared file list at 256 files and aggregate files at 32 MiB. C# correlates the
upload to one pending download in the attached view, rechecks permissions,
validates the limits, and reuses `ConnectForClient`. Cancellation ends the wait;
a late upload cannot resume it. No mod bytes cross the MCP WebSocket.
`get_mod_status` and `get_mod_log` are safe to share as well. `run_verification`
uses the paired browser for external source maps, rather than worker-local HTTP.
Debugger project-root mapping remains follow-up work. The Analyst HTTP adapter
keeps its existing behavior.

### Unified Analyst evidence (2026-11-14)

The matching browser/C# implementation is
[`45e9676`](https://github.com/spotfire-engineering/sf-engr-dxp/commit/45e96762d3b952ca1ab88cf0063882736b6f7291).

A rebuilt Analyst paired through the real stdio MCP adapter with the AI panel
unopened, a nondefault port and a nested manifest URL. With no manifest it
displayed the waiting state; creating the manifest automatically loaded the
disposable action mod without reconnecting. A real `connect_mod` then downloaded
its manifest and assets through the browser, uploaded them through the ordinary
authenticated channel and returned `Connected: true` from C#.

Discovery exposed 23 document tools, `connect_mod`, `get_mod_status`,
`get_mod_log` and the diagnostic probe. Invalid JSON showed an error while MCP
remained connected. Removing the manifest showed the waiting state and retained
the loaded mod. Context reads succeeded after both changes. No fixture script
was invoked, and the bounded relay closed after the check.

The check found a null-argument typed-RPC annotation bug; a regression test
first reproduced the failure, then passed with the corrected annotations.
The dev-server suite passes 39 tests, including atomic manifest replacement;
28 focused browser tests pass, including the exact 32 MiB payload boundary.

### Unified Web Player evidence (2026-11-14)

After the reboot, the existing local server and database were restored and the
native net10.0 worker was rebuilt and deployed. Its deployed Web.Controls
assembly matched the built assembly, and the analysis URL's worker instance ID
matched the running worker. This check used an HTTP localhost frontend and a
local native worker, not a Linux container or remote-worker/HTTPS deployment.

The actual Node MCP stdio adapter paired through the Mods development UI using
a nondefault port and a nested manifest URL, initially without a manifest.
The AI panel remained unopened and no model setup was needed. C# identified the
client as `WebClient`; discovery returned 23 document tools, three mod tools and
the diagnostic probe (27 total).

Verified through the live relay:

- `get_current_context`, `search_document_entities` and
  `describe_document_entity` returned the paired analysis's content.
- The instructions resource returned 21,707 characters. `run_sql` returned the
  disposable table's one row (`Category=relay-webplayer`, `Value=42`), with
  `Ok: true`, one matched row and no truncation.
- Creating the manifest automatically loaded the action mod. A real
  `connect_mod` browser-download/authenticated-upload round trip returned
  `Connected: true`; `get_mod_status` confirmed the installed mod.
- `configure_document_entity` renamed the page to
  `Web Player relay verified`, reporting one applied change and no failures.
  A subsequent context read and the UI confirmed the title.
- Explicitly pairing again with the manifest missing showed the waiting state
  and retained the installed mod. Invalid JSON showed an actionable error
  without disconnecting MCP; a context read still succeeded. Removing that
  invalid manifest restored the waiting state; context and mod-status reads
  succeeded, with the installed mod retained.
- After browser disconnection, opening a second analysis did not silently
  retarget the relay: calls failed with `No Spotfire analysis is connected`.
  Re-pairing the original analysis restored access. Finally, the UI's explicit
  Disconnect produced the same error and removed all document/mod tools from
  discovery, leaving only `relay_probe`.

No fixture script was invoked. The bounded test relay was closed after the
check. This proves local Web Player reads, a mutation, mod loading and explicit
disconnect/reconnect. The subsequent isolation check is recorded below.
Cancellation of in-flight work on document closure, Web Player live permission
withdrawal and remote-worker/browser security policy remain unproven.

### Two-analysis isolation and closure (2026-11-14)

Two independent MCP stdio relay processes were simultaneously paired to two
different analyses in the same native worker, using the same logged-in user.
Both remained connected while browser-tab focus changed. Each returned only
its own page in context and entity search. Mod status returned the installed
fixture in analysis A and no mods in analysis B.

Each relay was given the other analysis's page reference: description returned
`unknown_ref`, and attempted page-title mutations reported zero applied changes
and one failure. An authorized rename in B succeeded while A retained its
original title and catalogue.

Closing disposable analysis B through File > Close, discarding its test changes,
opened a new empty analysis without re-pairing the relay. B's next context call
failed with `No Spotfire analysis is connected`; discovery retained only the
diagnostic probe. A's context read still succeeded. Both bounded test relays
then closed cleanly. This proves these same-user, two-analysis cases, not
cross-user isolation or cancellation during an in-flight mutation.

### Analyst live license withdrawal (2026-11-14)

A rebuilt Analyst was paired to the real MCP stdio relay with a disposable
one-row analysis. The native Debug License Manager changed current-process
licenses while the relay remained attached, without browser reload, re-pairing,
an AI model or a conversation:

- Disabling AI-assisted authoring reduced discovery from 27 tools to 17.
  A stale `configure_document_entity` call was rejected and the page title
  remained unchanged; context explained the license denial. SQL still worked.
- Restoring authoring and disabling Export data exposed 24 tools, excluding
  query tools. A stale `run_sql` call was rejected while a page-title mutation
  succeeded. Restoring Export data restored SQL and the full catalogue.
- With a real table visualization, `render_page` initially returned one PNG.
  Disabling Export image retained render tools and text-only page metadata,
  but returned no image content blocks and `ImageCount=0` for that same
  visualization. SQL remained available. Restoring the license returned one
  PNG again. This text-only fallback is intended, not a missing tool.

All three licenses were observed enabled afterward, the original page title
was restored, all 27 tools returned, and the same document-view identity was
confirmed. The bounded test relay closed cleanly. This verifies Analyst license
withdrawal, not the separate authoring preference or Web Player permission
changes.

The remaining preference check is environment-blocked: no AI model is
registered, so the existing Ask Spotfire settings UI disables that control.
The frontend also has no HTTPS listener, the existing localhost development
certificate is not trusted, and no separate worker environment is available.
No model was registered, certificate trusted, or server restarted to work
around those prerequisites.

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
- Key lifetime/rotation and explicit reconnect for deployed Web Player.
  Default key-based pairing needs no changing Analyst-port configuration;
  an explicitly configured origin restriction remains enforced. A secret
  grants pairing, not rights.
- Production administrator policy for external-agent tool access and any
  difference from existing Ask Spotfire/external export permissions.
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
