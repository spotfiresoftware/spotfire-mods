# MCP attachment over stdio and the credentials file

This describes the experimental relay implementation as of 20 November 2026.

## The short version

`npm run dev` starts the combined mod server and MCP relay. A coding client
starts a small `--attach` adapter, which connects to that running server using
a local credentials file. You can therefore run the dev server in a terminal,
and restart it or the coding client's MCP connection independently.

**Stdio is standard MCP. Our `--attach`, discovery file and local authentication
handshake are custom, not part of the MCP specification.**

## Why an adapter is needed

Normally, a stdio MCP client launches its server process and communicates through
that process's stdin and stdout. Stdout must contain only MCP protocol messages;
diagnostics go to stderr.

If the dev server was already started in a terminal, the coding client cannot
simply take over its stdin/stdout pipes. Instead, it launches the adapter:

```text
VS Code / Claude Code
        |
        | MCP over stdio
        v
   --attach adapter
        |
        | authenticated loopback TCP
        v
 Combined dev server and relay
        |
        | paired WebSocket
        v
 Spotfire Analyst / Web Player browser
        |
        | existing Spotfire web-view calls
        v
 Document-bound C# tools and assistant
```

The adapter is a separate, lightweight process. It does not start another mod
server, choose a Spotfire analysis or implement the document tools.

The same adapter command can be used by a stdio-capable MCP host, including
VS Code and Claude Code. Each host has its own configuration format and UI;
the protocol bridge does not depend on either host's log viewer.

## What happens at startup

1. `npm run dev` starts the server/relay and development watchers.
2. The relay opens an additional TCP listener on `127.0.0.1`, using an
   operating-system-selected port.
3. It generates a random 256-bit attachment token.
4. It writes the process ID, local port and token to a project-specific JSON
   file under the current user's home directory.
5. The coding client launches `mcp.js --attach` with the project as its working
   directory, or with an explicit `--root`.
6. The adapter finds that project's running relay, reads the file and connects
   to its local TCP port.
7. It sends the token. The relay checks it with a timing-safe comparison and
   acknowledges successful authentication.
8. The adapter forwards MCP messages between its stdio pipes and the TCP
   connection.

This authentication handshake happens before MCP messages are exchanged on the
local TCP connection. It is not MCP OAuth or an MCP session identifier.

## The credentials file

The directory is `.spotfire-mods-relay` under the user's home directory. On a
typical Windows setup:

```text
%USERPROFILE%\.spotfire-mods-relay\<project-hash>-<pid>.json
```

The filename contains a SHA-256 hash of the canonical project path and the
server's process ID. The hash identifies the project; it is not a secret.

The file contains:

| Field | Purpose |
|---|---|
| `pid` | Identifies the server process recorded in the filename. |
| `port` | Tells the adapter which loopback TCP port to connect to. |
| `token` | Authenticates the adapter to that server. This is the secret. |
| `httpPort`, `devPid`, `root` | Let a second `npm run dev` and `npm run dev:status` say where the server runs. |

After authenticating with the token, a client can send one control command on
the same line instead of starting an MCP session: `<token> status`, `pair`,
`stop` or `ping`. The server answers with one JSON line and closes the
connection. `npm run dev:status`, `dev:pair` and `dev:stop` use this.

The token is stored as plaintext, not encrypted. The file is outside the served
project so it is not exposed as a mod-development asset. Do not copy it into the
project, commit it, or paste its contents into chat.

The implementation expects one running development relay per project and
reports an error if it discovers more than one; it does not arbitrarily select
one.

## Two different credentials

| Credential | Who presents it? | What it permits | Lifetime |
|---|---|---|---|
| Attachment token in the file | The coding client's adapter | Connecting as an MCP client to the running relay | Reusable for that server process's lifetime |
| Key in the Spotfire pairing URL | The Spotfire browser session | Pairing that session with the relay | Single-use; expires after five minutes if unused |

**Successful Spotfire pairing invalidates the URL key, not the attachment
token.** The already-established browser connection continues without reusing
the key. Disconnecting issues a new pairing URL; the old key remains invalid.

The file does not contain the Spotfire pairing key, a Spotfire password, or
an AI provider API key.

## Everyday use and restarting

1. Run `npm run dev` in the project terminal.
2. The coding client starts the configured MCP server. It can start before or
   after `npm run dev`: until the development server runs, it lists no tools.
3. Copy the fresh pairing URL from the terminal into Spotfire's Mods development
   connection UI, or get one with `npm run dev:pair`.
4. After pairing, the coding client can discover and call the available tools.

| Event | Result |
|---|---|
| The adapter closes or restarts | The dev server keeps running. A new adapter can authenticate using the same file. |
| The dev server restarts | It creates a new attachment token and pairing key. The adapter rediscovers it within a second, replays `initialize` and notifies the client that the tools changed. Pair Spotfire again. |
| The dev server stops while a call is running | The adapter fails the call as having an unknown outcome; it does not replay it. |
| Spotfire disconnects | The relay issues a new pairing URL. Reconnect explicitly; the old URL cannot be reused. |
| An unused pairing URL expires | Press **R** in the development terminal, or run `npm run dev:pair`, to issue a replacement. |
| The terminal is lost | `npm run dev:status` shows the server; `npm run dev:stop` stops it with its watchers. |
| A second `npm run dev` starts | It exits and names the first server's process and URL. |
| The server shuts down normally, or its terminal closes | Its credentials file is deleted and its connections close. |
| The server is killed | A file can remain. Discovery connects to the recorded port; if nothing answers, the file is removed, even when the system has reused the process ID. |

The adapter answers the client's `initialize` itself, so the client's
connection does not depend on the server. A server is only trusted after the
token handshake succeeds; a process ID alone is not proof of identity.

## Security boundary and caveats

- The attachment TCP listener is loopback-only, not a network-wide listener.
- Anyone who can read the credentials file can authenticate as an MCP client
  while that server is running. Once Spotfire is paired, they can invoke the
  exposed tools, subject to Spotfire's existing license and permission checks.
- On Unix, the code checks directory/file ownership and rejects group or
  other-user permissions. Creation requests directory mode `0700` and file
  mode `0600`.
- On Windows, protection depends on inherited filesystem ACLs. The code checks
  that the directory/file is not a symbolic link, but **does not verify that
  the Windows ACL is private**. Unix mode arguments are not equivalent to a
  verified Windows ACL.
- This is not a security boundary against another process running as the same
  user, or an agent with access to that user's files.
- The attachment token is reusable, including after Spotfire pairing. The
  single-use browser key does not make the entire system single-use.
- Deleting the file alone is not credential revocation: the server retains the
  token in memory and authenticated connections can remain open. Stopping the
  server ends those connections; restarting generates a new token.
- Cancellation is cooperative, not rollback. Check the outcome of an interrupted
  mutation before retrying.

For a trusted single-user development machine this can be a reasonable trade-off,
but it should not be described as verified-private credential storage on Windows.

## Why keep this design?

It supports terminal-first development, visible logs and pairing URLs, and
independently restartable coding-client connections.

The cost is a custom adapter, another loopback port and a reusable credential on
disk. We discussed allowing MCP only when the coding client starts the combined
server directly over stdio; **that replacement was not implemented**. Direct
stdio mode exists, but does not provide the same development-watcher and
terminal-key-renewal workflow.

## Implementation references

- [Local discovery, credential file, authentication and adapter](local-mcp.js)
- [Relay startup, direct stdio mode and pairing-key lifecycle](mcp.js)
- [Development supervisor, watchers and R-key renewal](dev.js)
- [Usage and MCP configuration](README.md#experimental-mcp-document-relay)
- [Broader relay design](MCP-RELAY-DESIGN.md)
