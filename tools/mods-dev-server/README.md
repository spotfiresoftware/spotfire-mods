# Mods development server by Spotfire®

With [Spotfire Mods](https://spotfiresoftware.github.io/spotfire-mods/), you can include custom visualizations in your Spotfire® applications much faster by integrating JavaScript visualizations. Create your own visualizations that look and feel like the native Spotfire visualizations, and that leverage the built-in capabilities of Spotfire.

This package is a simple web server with the aim to speed up mod development. It mimics the behavior of the Spotfire Mods sandbox. It is the default server used by the developer examples in the [Spotfire Mods GitHub repository](https://github.com/spotfiresoftware/spotfire-mods).

Invoke the following command from a `package.json` script to start the server:

```bash
mods-dev-server <source folder name>
```

## Configuration

- `--port 8091` sets the server port. Defaults to `8090`.
- `--host 0.0.0.0` sets the host/interface to bind to. Defaults to `127.0.0.1`.
- `--open false` sets wether or not to open a web page on server startup. Defaults to `true`.
- `--path /sub-folder/mod-manifest.json` sets the path to open. Defaults to `/mod-manifest.json`.
- `--help` lists all available options.
- `--version` lists the current package version.
- `--allow-project-root` expose an endpoint at `modProjectRoot` in the folder of each mod for retrieving the path to its project root, necessary for debugging action mods.

## Serving several mods

One server can serve several mods, each in a folder of its own:

```bash
mods-dev-server ./mods
```

On startup, the server lists the URL of each mod it finds up to three folders down, such as `http://127.0.0.1:8090/my-mod/`. In Spotfire, connect to that URL, or to the server's own URL: when the served folder has no `mod-manifest.json` of its own, `GET /` and `GET /mod-manifest.json` answer with the manifest URLs of the mods, such as `{ "mods": ["/my-mod/mod-manifest.json"] }`. With no mods they answer 404, except with the MCP relay (`npm run dev`), where they answer `{ "mods": [] }`: Spotfire reads that address before it pairs, so a workspace whose mods aren't made yet can still pair. Each file is served with the content security policy of the nearest `mod-manifest.json` above it, and the snapshot and project root endpoints answer per mod folder. Live reload is shared: a change to any mod reloads every connected mod. The same list, `{ "mods": [...] }`, is sent on `/live-reload` to each client when it connects, and to every client before `reload` when a mod is added or removed (`capabilities.modsChanged: 1` in `GET /@spotfire/api/info`).

`npm run dev` in such a folder (a workspace of mods, as `@spotfire/mods-sdk` sets up) serves every mod with one relay, and starts a build and a type-check watcher in the folder of each mod it finds at start, each line of their output preceded by the mod's folder, such as `[my-mod] Build succeeded!`. `npm run dev:status` lists the URL of each mod. Restart it after adding a mod.

## Node.js API

Here is an example of how to use the package from Node.js:

```javascript
const modsDevServer = require("@spotfire/mods-dev-server");
modsDevServer.start({root: "./dist"});
```

## Experimental MCP document relay

The experimental `mods-dev-server-mcp` entrypoint reserves stdout for MCP JSON-RPC
and sends all server diagnostics to stderr. The existing CLI, HTTP endpoints and
live-reload protocol are unchanged.
Until Spotfire is paired, tool discovery lists no tools. After pairing a
Spotfire client using relay protocol version 2, tool discovery lists that
document view's direct C# tools. Version 1 clients get no document tools.
Direct tools require no AI conversation; existing license and permission gates
still apply. When the paired view has Ask Spotfire available, `ask_spotfire`
delegates a `message` to that assistant and waits for its response. The result
contains the answer and structured execution report, not just an acknowledgment.
The caller must also pass a `description` (up to 200 characters) saying who is
asking and why, for example `Eval: test 12`. The assistant's model never sees it;
the user sees it above the message, and it is returned in the report. The calls
share one thread of their own, which is locked while a call runs. It requires
permission to export data. Cancellation requests stop the assistant turn. Analysis navigation remains
excluded.
Mod downloads use the browser-mediated connection described below.

For an AI-plugin starter project, run `npm run dev`. It starts the watchers and relay and prints the private pairing URL in the terminal, e.g. `http://127.0.0.1:61263/#a56b-12ca`: the server's address, then its pairing key after the `#` (Spotfire builds before 3 Dec 2026 need the older `#key=` form). It also copies the URL to the clipboard, when the machine has one (`clip`, `pbcopy`, `wl-copy` or `xclip`), so it can be pasted straight into Spotfire; set `SPOTFIRE_MODS_NO_CLIPBOARD=1` to turn that off, e.g. to keep pairing URLs out of clipboard history or in unattended runs. The project's MCP configuration attaches the agent to that same server. The URL is valid for one connection and expires after five minutes; after five refused pairings (a wrong key) it stops working. On disconnect a new URL is printed; press R in the terminal, or run `npm run dev:pair` in any terminal, to replace an unused, expired or refused URL. Stop the command with Ctrl+C, or with `npm run dev:stop` from any terminal.

**Which Spotfire tools the relay offers.** By default, Spotfire's read-only tools and the mod development tools (`connect_mod`, `run_verification`, whose changes are undone, `get_mod_status`, `get_mod_log`). Tools that change the open analysis for good, such as `invoke_verb` or `configure_entity`, are offered only when the server is started with `npm run dev -- --allow-changes`; otherwise a call to one is refused, even from a client that never listed the tools. This is because any program of the same user can attach to the relay, including an agent's shell, which the coding client's tool approvals never see. The terminal says which mode it runs in, and logs each MCP client that attaches or detaches, each refused call and, with `--allow-changes`, each call that changes the analysis. Requests to Spotfire are queued: Spotfire runs one at a time, and a coding client's parallel calls wait their turn.

**End-to-end tests with `ask_spotfire`.** When Spotfire can undo what came through the relay (its `get_undo_state` and `undo_to_state` tools), `ask_spotfire`, which sends a request to Spotfire's assistant, is offered by default as a test. The server notes the analysis's undo state, runs the assistant's turn and leaves its changes for the agent to inspect with the read-only tools. The test ends when the agent calls the server's `end_test` tool, when the next `ask_spotfire` starts, after `--test-minutes` (10 by default), when the agent's MCP client disconnects or when the server stops; then the changes are undone. While a test is open the terminal reminds you that the analysis has test changes: if you edit the analysis meanwhile, Spotfire refuses to undo them, so your edits are never lost, and the terminal says so. Press K in the terminal to keep the changes of the open test. What undo can't take back, such as a saved skill or reloaded data, is listed to the agent and in the terminal. With `--allow-changes`, `ask_spotfire` keeps its changes and isn't a test. A Spotfire without the undo tools offers `ask_spotfire` only with `--allow-changes`.

Each project has its own development server, on port 8090 when it's free and on a free port otherwise. To find it from any terminal in the project:

| Command | Does |
| --- | --- |
| `npm run dev:status` | Says whether this project's server is running, its process and URL, and whether Spotfire is connected |
| `npm run dev:pair` | Prints a new pairing URL, when Spotfire is not connected |
| `npm run dev:stop` | Stops this project's server and its watchers |

These run `mcp.js --status`, `--pair` and `--stop`. A second `npm run dev` for the same project exits and says where the first one runs.

The MCP client (`--attach`) starts whether or not the server is running. Until it is, it lists no tools and answers calls with a message to run `npm run dev`. It attaches when the server starts and again after the server restarts, and tells the coding client the tools changed; the MCP server does not need restarting.

The local adapter authenticates with a separate random token stored under
`~/.spotfire-mods-relay`, outside the served project. On Unix the directory and
file must be private to the current user; on Windows they inherit the user's
profile directory ACL. The state is removed on normal shutdown and when the terminal closes. State
left by a server that was killed is detected by connecting to it, not by its process ID, which
the system may have given to another process, and is removed.

For other projects, start the relay with `node node_modules/@spotfire/mods-dev-server/mcp.js --dev` and add a **stdio** MCP client that attaches to it in `.mcp.json` at the project root:

```json
{
    "mcpServers": {
        "spotfire": {
            "type": "stdio",
            "command": "node",
            "args": [
                "node_modules/@spotfire/mods-dev-server/mcp.js",
                "--attach"
            ],
            "tools": ["*"]
        }
    }
}
```

Open the mod project as the workspace. The server uses its working directory
as the root; it must contain the manifest and referenced files. For SDK
starter projects this is the project folder, not `build/`.
Start the server and paste its private pairing URL into Spotfire; no Spotfire
browser origin or Analyst port configuration is required. The fresh URL key
is required to attach, and Spotfire still checks document permissions.

With `--dev`, the server uses port 8090, the address Spotfire's connect page offers, when it is free; when another
project's server has it, the operating system selects a free port. The terminal prints the port either way.
`SPOTFIRE_MODS_DEV_PORT` sets another preferred port.
The original stdio server defaults to port 8090. An explicit `--port` fails if busy;
`--timeout` defaults to 120000 milliseconds. For an
additional restriction, `--origin <exact Spotfire browser origin>` remains
optional and repeatable; when supplied, only those origins may connect.
Wildcards are not supported. Existing configurations with `--origin` retain
their restriction; omit it for key-only pairing.

For slower tools, `--timeout` can be increased up to 600000 milliseconds. Only one backend operation
runs at a time; the relay queues concurrent calls so they wait their turn. Requests are limited to 64 KiB
and backend results to 4 MiB. Disconnect and timeout request cooperative
cancellation, not rollback; check a mutation's outcome before retrying.

1. Start the development command. Its terminal output contains a fresh
   `http://127.0.0.1:<port>/#<key>` connection URL. Allow the configured MCP server to start if prompted.
2. In a Spotfire client with the Mods development relay (for example one built
   from the sf-engr-dxp branch `dev/SPOT-4580-relay-undo`), open **Tools > Development > Mods development**,
   paste the URL into **Development server URL** and click **Connect**. The terminal prints these steps under
   the URL. Keep the key private. No manifest or AI configuration is required.
3. The analysis's Spotfire tools appear in the agent's tool list; the server tells
   the MCP client that its tools changed. Call a read-only one, such as
   `get_mod_status`, to check the round trip without modifying the analysis.

The relay binds to loopback and accepts one paired analysis at a time. Requests
fail explicitly when no analysis is attached, on backend failure, after timeout,
or if the connection is lost. Requests are never replayed after reconnecting.
Restarting the server creates a new key and requires pairing again. When running
the MCP server directly rather than through `npm run dev`, restart it to replace
an expired unused URL.

### One development connection

Spotfire clients with the Mods development relay discover the server through `GET /@spotfire/api/info`.
Normal mode advertises `capabilities.developmentConnection: 1`; MCP mode also
advertises `capabilities.mcpRelay: 2`. Older clients continue to use ordinary
manifest serving, snapshots and literal `reload` messages on `/live-reload`.

The private pairing URL connects MCP and, if the paired folder has a
`mod-manifest.json`, loads that mod once. To pair with a nested manifest, keep
the fragment on that manifest's URL, for example
`http://127.0.0.1:8090/dist/mod-manifest.json#<key>`. The key never goes into
an HTTP request. A URL without the key connects the mod as before, without
pairing.

Spotfire can also pair without the key in the URL. When `/@spotfire/api/info` has `capabilities.mcpPairingRequest: 1`,
connect Spotfire to the server's plain address, for example `http://127.0.0.1:8090/`. Spotfire opens `/mcp-relay`
and sends `{ "type": "requestPairing", "version": 2 }`. The server then creates a key for that socket only, shows it in
the terminal (and copies it to the clipboard), and answers `{ "type": "pairingRequested" }`.
Spotfire asks for the key and sends it as `{ "type": "attach", "version": 2, "key": "<key>" }` on the same socket.
A wrong key gets `{ "type": "pairingRefused", "remaining": <n> }`, and the socket is closed after three. The key
never leaves the server other than through the terminal, so a web page that asks for one cannot use it. The server
issues at most five such keys a minute, and none while an analysis is connected (close code 1013).

When an attached MCP client supports elicitation, the server also asks the user to accept the pairing in the coding
agent, and sends Spotfire `{ "type": "pairingCode", "code": "<four digits>" }`; the agent host's prompt names the same
code. An agent that attaches while Spotfire waits is asked too, and Spotfire gets the code then. If the user accepts,
the server answers `attached` without a key. A decline only ends that prompt, since some hosts decline without asking
the user: the key still works. Pairing either way withdraws the other prompts. The code only tells the user which request
they accept, so the server never accepts it as a key.

Some agent hosts, such as VS Code's agent sessions, show an elicitation only while one of the server's tool calls runs,
and decline one that arrives between calls without showing it. So until Spotfire is paired, the server offers
`wait_for_spotfire` (`seconds`, default 300, at most 600). If no pairing request is waiting, the call first shows the
user the pairing steps in a prompt, since agents don't always give them: tested agents put steps meant for the user in
their hidden reasoning right before calling it. The prompt names the plain address, and a URL with a key in case
Spotfire shows no code (an older Spotfire). Its message says what the host's buttons do: accepting keeps waiting,
declining ends the call. A pairing request withdraws it; the server pings each agent that can confirm pairings when it
connects, so that no prompt is request id 0, whose cancellation the MCP SDK ignores. An agent whose client has no
elicitation gets the steps, with the URL with a key, as the result of its first call instead, and is told to write them
in its message and call again; a call within ten minutes of that, or while a request is waiting, waits.
While it waits, the server asks for the
confirmation inside that call instead of unprompted, also after an earlier prompt was declined, and withdraws an
unanswered unprompted prompt so the user is asked once. The time limit stops while that prompt is open, so the user can
take their time to compare the codes; it runs on with the time left if Spotfire withdraws the request. The call
returns when Spotfire pairs by any means, when the user declines a prompt, or when the time is up. An agent that
doesn't call it is asked as before.

A request waits until the user answers it or Spotfire closes the socket. At most three wait at a time: a new one closes
the oldest (close code 1008), and pairing closes the rest (close code 1013).

When `/@spotfire/api/info` also has `capabilities.mcpPairingRemember: 1`, the server can remember a Spotfire user, so
that it pairs without asking next time. Once paired, Spotfire may send
`{ "type": "remember", "generation": "<generation>", "keyId": "<id>", "publicKey": <ECDSA P-256 public key as JWK>, "label": "<text>" }`;
the server keeps the public key and answers `{ "type": "remembered", "generation": "<generation>", "keyId": "<id>" }`.
To pair later, Spotfire sends `{ "type": "resume", "version": 2 }` instead of `requestPairing`. The server answers
`{ "type": "challenge", "serverId": "<id>", "nonce": "<nonce>" }`, and Spotfire signs the lines
`spotfire-mods-relay-resume`, the server ID, the nonce and the address it connected to (for example
`http://127.0.0.1:8090`) with the private key it keeps for that server, and sends
`{ "type": "proof", "keyId": "<id>", "origin": "<address>", "signature": "<base64url>" }`. A valid signature for this
server's own address pairs; otherwise the server answers `{ "type": "proofRefused" }` and Spotfire sends
`requestPairing` on the same socket. Each socket gets one challenge.

The server's ID and the public keys of at most 20 remembered clients are kept next to the relay's state, in
`~/.spotfire-mods-relay/<project hash>-remembered.json`; nothing in it is secret. Spotfire keeps the private keys in
the user's preferences, and forgets them from the development server's menu (Forget remembered coding agents).

No manifest is required to pair. When there is none, or after the manifest
changes, load the mod with `connect_mod` or the existing manual reload.
Disconnecting an individual mod leaves MCP connected.

`connect_mod` reads only the explicitly paired server through the browser and
uploads its validated files over Spotfire's existing authenticated upload
channel. It never fetches worker-local localhost in Web Player. Downloads are
limited to a 1 MiB manifest, 256 files and 32 MiB of aggregate file data, with
redirects and files outside the manifest directory rejected. Attachment closure
or cancellation prevents a late upload from being applied.

The relay additionally exposes `get_mod_status` and `get_mod_log` through the
same document-scoped catalogue. `run_verification` uses the paired browser to
read external source maps, reports mapping failures separately, and warns that
external maps may not match the executed bundle. The existing
Analyst HTTP adapter retains its verification behavior. Analysis switching, inspector tunneling and mixed
contribution manifests remain outside this slice. Browser localhost permissions,
CSP and HTTPS-to-localhost behavior still need verification for each supported
client; this is not a production-ready release.

Run `npm test` for both existing server compatibility tests and relay integration
tests. The latter use a simulated browser/backend; they do not prove a real
Spotfire C# round trip. The design document records separate rebuilt-Analyst
and local native Web Player checks of real reads, pairing, automatic mod loading,
`connect_mod` and invalid/missing manifest handling. Web Player also verified a
page-title mutation, explicit disconnect/reconnect, same-user two-analysis
isolation, foreign-reference rejection and invalidation on document closure.
Analyst also verified live authoring/data-export license withdrawal, stale-call
rejection and image-export suppression with text-only rendering; restoring the
licenses restored functionality without re-pairing. Remote-worker/HTTPS,
cross-user isolation, in-flight closure cancellation, the separate authoring
preference and Web Player live permission withdrawal remain open.
