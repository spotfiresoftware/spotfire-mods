# Changelog: Spotfire mods coding agent test releases

Test releases are named by their label: `test.N` from test.25 on (`test1` to `test24` before). From test.25, their
packages are prereleases with that label, such as `@spotfire/mods-sdk` 1.4.0-test.25. A test release that is also
published on npm as a preview (`preview` tag, versions such as 1.4.0-preview.1) says so in its heading.

## test.27 (31 December 2026): @spotfire/mods-sdk 1.4.0-test.27, @spotfire/mods-dev-server 1.5.0-test.27, @spotfire/mods-api 2.8.0-test.27

Needs the same Spotfire build as test.25. Run `npx mods-sdk coding-agent update` in an existing project to get the new
knowledge.

- **Consistent knowledge for action mods:** the rules every page, chart and table follows (a data table, a marking
  and a title for each chart; pages and tables found before they are added; fixed names so a rerun replaces rather
  than adds; names in expressions escaped; errors returned, not thrown) are stated once, and every guide and example
  follows them. API names that don't exist are corrected, and every helper compiles against API 2.8.
- **Charts read the user's data first:** the agent charts the user's own table whenever that chart can show the
  figures, and writes a table of its own only for figures it can't, such as a ranking or a forecast.
- **New helpers** for what agents looked up most: writing a computed table (`addOrReplaceTable`, which keeps the
  charts on it when the script runs again), joining columns, relations, data functions and escaping names
  (`columnRef`). In our evaluation, agents looked up the API less than half as often.
- **Visualization starter:** split into a read loop, a model, a reader and a drawing that doesn't use the Spotfire
  API, as the agent's instructions describe, so the drawing can be tested without Spotfire. It now signals that
  rendering is complete after showing an error too, so export no longer waits for it.
- **`migrate` of old visualization mods:** a mod moved to apiVersion 2.0 or later gets `"type": "visualization"`, and
  `build` fails when it can't read the mod's type instead of building nothing.

## test.26 (29 December 2026): @spotfire/mods-sdk 1.4.0-test.26, @spotfire/mods-dev-server 1.5.0-test.26, @spotfire/mods-api 2.8.0-test.26

Needs the same Spotfire build as test.25.

- **Skill and agent `visibility`:** the SDK's manifest types have it, and the agent's instructions say when to keep a
  skill or agent public and when to make it internal.
- **Development server README:** says which Spotfire builds the relay pairs with.

## test.25 (22 December 2026): @spotfire/mods-sdk 1.4.0-test.25, @spotfire/mods-dev-server 1.5.0-test.25, @spotfire/mods-api 2.8.0-test.25

Needs a Spotfire build with relay protocol 1 (from 22 December); it can't pair with an older one, and test24 can't
pair with Spotfire from 22 December.

- **Relay protocol 1:** the development server and Spotfire agree on the newest relay protocol version both speak,
  and when they share none, the message names both sides' versions (Erik).
- **mods-sdk 1.4.0:** 1.3.0 is already on npm, without the coding agent.
- **Package versions name the build:** the SDK says which test release it is, and `npx mods-sdk coding-agent update`
  is suggested when a project's coding-agent files are older than the installed release.
- **Previews on npm:** a preview's SDK writes version ranges that install the previews of all three packages, and its
  `coding-agent update` and `migrate` move a project off a test release's packages in `vendor/`. See "A preview from
  npm" in `TESTING.md`.
- **`migrate` in a test release** keeps the release's packages that the project depends on; before, it replaced the
  SDK's and the API's with npm versions that didn't install.

## test24 (December 2026): same package versions as test1

Needs a Spotfire build in which Spotfire no longer asks to be remembered.

- **Pairing asks every time:** the development server no longer remembers a Spotfire client between pairings, as
  Spotfire could not keep its private key safely (Erik).
- **VS Code in a workspace of mods:** `.vscode/tasks.json` has one task, "Start development" (`npm run dev`); the
  starter's tasks ran scripts the workspace doesn't have. `.vscode/settings.json` gives each mod's `mod-manifest.json`
  the schema of its kind; before, a visualization mod's manifest was checked against the action mods' schema.
- **Action mod manifest schema:** skills and agents can be `"visibility": "internal"` (apiVersion 2.8), and an
  unlocked internal item stays usable for the rest of the conversation (Erik).

## test23 (December 2026): same package versions as test1

- **Pairing with an empty workspace:** with no mods yet, the development server answered Spotfire's first request (for
  the mod list) with 404, so Spotfire stopped before it paired, and the agent waited in vain. It now answers an empty
  list, Spotfire pairs, and the server says the mods appear when they are made. Found with `TESTING-multi-mod.md`.

## test22 (December 2026): same package versions as test1

- **New test, `TESTING-multi-mod.md`:** from an empty folder and one request, the agent works out which mods it needs
  and creates them as a workspace. Six requests on the ADS data: four need several mods (an AI plugin or action mod with one or two
  visualization mods), and two check that the agent builds only one mod.
- **Choosing the mods:** `workspace.md` says which kind of mod a request needs, when it needs several, and what to do
  first in an empty workspace (connect to Spotfire, requirements, then create the mods). An empty workspace gets the
  action mods' skills, to plan with.

## test21 (December 2026): same package versions as test1

test20 with knowledge for mods that work together, learnt in a test where an AI plugin drew its result with a
visualization mod of the same workspace:

- **An action mod's script can add a workspace's visualization mod:** found in the analysis with
  `ModManager.GetVisualizationModsIncludingPinned()` (no library, no capability), then `page.Visuals.AddNew` and its
  axes by name. New snippet `actions/add-mod-visualization-from-analysis.ts`; `workspace.md` has a section "Mods that
  work together".
- **Testing the two together in Spotfire:** Spotfire's tools can't map a visualization's axes, so the action script maps
  them under `run_verification`, with an assertion script that reads the mod visualization back; `render_visualization`,
  `run_sql` and `get_mod_log` check what it draws. The visualization instructions point there.

## test20 (December 2026): same package versions as test1

Several mods in one workspace (test15 to test19 were interim builds, not shared):

- **Moving a mod checks its development server first:** when `new` would move a mod whose `npm run dev` runs (Windows
  can't move files the server holds), it offers to stop it; with `--quiet` it stops with an error before changing
  anything. A move that fails anyway (another program holds a file) retries for a few seconds, then moves back what it
  moved and removes the folder it made, or says which files it couldn't move back. An empty folder left by an earlier
  attempt no longer blocks the next.
- **`mods-sdk new` no longer writes over an existing mod or workspace:** run in a mod's own folder (without
  `--out-dir`), it used to copy the new starter over the mod's `mod-manifest.json`, `package.json` and other files after
  asking "The target folder is not empty"; now it stops before writing anything and says to give the new mod a folder
  with `--out-dir`.
- **`mods-sdk coding-agent --help`** lists `--dir` and `--force` and shows how to update a project from another folder.
- **`mods-sdk new <type> --out-dir <folder>` inside a project of one mod** moves that mod into a sub-folder named after
  its id (`--existing-dir` chooses another) and makes the project a workspace of both mods: `AGENTS.md` (with its
  notes), `CLAUDE.md`, `.claude/`, `.mcp.json`, `BRD.md`, `TDD.md`, `node_modules/` and the other dot files stay at the
  top. The top-level `package.json` lists the mods as npm workspaces and depends on the SDK, the API, TypeScript and
  the development server. In a workspace, `new` adds a mod. On Windows the move fails while the mod's development
  server runs; `new` then puts everything back and says to stop it.
- **`coding-agent add` works in any folder:** one without a `mod-manifest.json` (even an empty one) becomes a workspace
  of the mods below it. Mods that were projects of their own lose their own coding-agent files and development server
  scripts, unless changed; an `AGENTS.md` with notes keeps only the notes.
- **The agent's instructions for a workspace** are in `knowledge/coding-agent/workspace.md`: what runs at the top and
  what in a mod's folder, `connect_mod` with the mod's URL, one shared BRD and TDD, and how to add a mod. The workspace's
  `AGENTS.md` lists each mod with the instructions for its kind.
- **mods-dev-server:** `npm run dev` in a workspace starts a build and a type-check watcher for each mod, with the mod's
  folder before each line of their output; `npm run dev:status` lists each mod's URL.

## test14 (December 2026): same package versions as test1

test13 with one change: in tests of test12 and test13 the agent put the pairing steps only in its hidden reasoning, so
`wait_for_spotfire` shows them again in a prompt while it waits, as test11 did. The prompt says that **Accept** keeps
waiting and **Decline** stops, and it is withdrawn when Spotfire asks to pair, which now works: the server pings the
agent first, since a withdrawn first request stayed on screen. The agent calls `wait_for_spotfire` instead of giving
the URL; a coding client that can't show prompts still gets the steps, with the URL and its key, as text.

## test13 (December 2026): same package versions as test1

test12 with one change: `wait_for_spotfire` and the agent's instructions tell the agent to write the pairing steps in
the text of its message, since in test12 an agent put them only in its reasoning, which VS Code doesn't show.

## test12 (December 2026): same package versions as test1

test10 with these changes (test11 was an intermediate build):

- **The agent gets the pairing steps from the development server.** When the `spotfire` server offers
  `wait_for_spotfire`, the agent calls it instead of giving the URL itself. The first call returns the steps with the
  plain address `http://127.0.0.1:8090/`, and the agent shows them in its message. The next call waits, and the only
  prompt in your coding client is the one that asks you to accept the code Spotfire shows. If Spotfire shows no code
  (an older build), the steps also give the URL with its key. A coding client that can't show that prompt gets steps
  with only the URL and its key.
- **No time limit while you compare the codes:** the wait's time limit stops while that prompt is open, so the call no
  longer ends, withdrawing the prompt, before you answer.

## test10 (December 2026): same package versions as test1

test8 with these changes (test9 was an intermediate build):

- **Port 8090 by default** (in a rebuilt test8 too): `npm run dev` serves on `http://127.0.0.1:8090/` when it is free.
- **Pairing by code in VS Code:** the development server offers `wait_for_spotfire` before Spotfire is paired. The agent
  calls it after giving you the pairing steps, instead of ending its turn, and the server asks you to accept the
  pairing inside that call, where VS Code's agent sessions show it (they decline a prompt that arrives between calls).
  The agent's message also offers this way: put just `http://127.0.0.1:8090/` into Development server URL, click
  Connect, and accept the prompt in your coding client when the code matches Spotfire's. When Spotfire connects either
  way, the agent carries on without you telling it.
- **Which coding agents can be asked to confirm a pairing:** `npm run dev:status` lists the attached coding agents and
  whether each declares MCP elicitation, and the terminal says it when an agent attaches and when Spotfire asks to pair
  and none does.

## test8 (December 2026): same package versions as test1

Install into the same `mods-test` folder and upgrade projects as TESTING.md says. The agent's knowledge is v6.8, as in
test7, apart from the port line. New pairing needs a Spotfire build that pairs with a code;
with an older build everything works as in test7.

- **Pair without typing the key** (development server, Erik Brandin): connect Spotfire to the server's plain address.
  Spotfire asks the server to pair and shows a code; a coding client that supports MCP elicitation asks you to accept
  the pairing and shows the same code. Without that, or after declining, type the key the server's terminal shows
  (**Manual pairing**). A URL with the key still pairs directly, as before.
- The server issues at most five requested keys a minute, none while an analysis is connected; at most three pairing
  requests wait at a time, and a wrong key is refused after three tries.
- **Port 8090 by default:** `npm run dev` serves on `http://127.0.0.1:8090/`, the address Spotfire's connect page
  offers, when it is free, and on another free port when another project's server has it (before: always a random
  port).
- Spotfire (builds that pair with a code): connects several mods from one server and follows its mod list; reconnecting replaces mods
  without the "Confirm new version" prompt; the relay status bar is gone (pair and unpair from the server's menu).

## test7 (December 2026): same package versions as test1

Install into the same `mods-test` folder and upgrade projects as TESTING.md says. Needs a Spotfire build with
read-only scripts under `readOnlyScripts`, as test6.

- **Questions after the agent has looked, a few at a time.** The message that asks you to pair now asks only that.
  Once connected, the agent looks at your analysis and then asks what only you can define, at most three questions at
  a time, each with lettered choices taken from your data and its pick, so you can answer "1b, 2a" or "use your
  picks". If your client has a question picker with options (e.g. Claude Code), the agent is told to use it.
- **Every chart the mod adds has a marking.** The agent sets each new visualization's marking to the analysis's default
  marking (or the one the design calls for, such as a drill-down's own), so you can select in it. Before, a chart set
  up without `AutoConfigure()` had none.
- **Visualization mods:** the agent structures a new visualization mod so its drawing can be tested without Spotfire
  (a read loop, a reader, a model and a renderer), and tests the drawing locally in a headless browser before checking
  it in Spotfire. Existing mods keep their structure.
- **Development server:**
  - On Windows, mod folders can be renamed, moved or deleted while the server runs.
  - When the server's folder holds several mods, Spotfire is told when the list of mods changes.

## test6 (December 2026): same package versions as test1

Install into the same `mods-test` folder and upgrade projects as TESTING.md says. Needs a Spotfire build with
read-only scripts under `readOnlyScripts`.

- **Read-only scripts have their own list.** `mod-manifest.json` declares them under a top-level `readOnlyScripts`
  instead of under `scripts` with `"readOnly": true`, which Spotfire no longer accepts. They are internal unless they set
  `"visibility": "public"`, and ids are unique across `scripts`, `readOnlyScripts` and `agents`.
  `npx mods-sdk add-script --read-only` adds them there, and `npm run build` reports a script still marked `readOnly`.
  The new `ai-plugin` template, the agent's instructions, guides and snippets use the new list, and the mods API
  typings and manifest schema match Spotfire's.
- **Bug fixes connect to Spotfire too:** for a fix, the agent starts the development server and shows you the pairing
  URL itself when it first needs Spotfire, instead of asking you to run `npm run dev`. It keeps the definitions the mod
  already uses and doesn't ask you to define them again.
- **Development server fixes:**
  - When its preferred port is taken and it moves to another one, live reload and file watching keep working.
    Before, the move stopped them, so Spotfire disconnected from the mod.
  - A server whose folder holds several mods, and no `mod-manifest.json` at its root, lists the mods' manifest paths
    at its root URL, so Spotfire can find them.

## test5 (December 2026): same package versions as test1

Install into the same `mods-test` folder and upgrade projects as TESTING.md says.

- **Data in another shape:** when you say colleagues' data comes in another shape (e.g. a period number instead of a
  date, a code instead of a label), the agent keeps one parameter per column role, makes the scripts accept each shape,
  and checks that each gives the same figures. Running a skill again with other columns rebuilds what it added.
- **Kinds of terms it asks about:** besides business terms, it now looks for definitions hidden in periods (where a
  year starts, whether the latest incomplete month counts), which rows count, how a total or ratio is formed,
  thresholds and units.
- **Pairing:** every message that asks you to pair shows the full URL with its key, and the agent keeps the
  development server running while it waits.

## test4 (December 2026): same package versions as test1

Install into the same `mods-test` folder and upgrade projects as TESTING.md says.

- **Business terms are asked even after the agent has looked at your data.** It asks about each term or rule whose
  meaning is your business's choice and that changes a figure, offering the candidates the data suggests and its pick,
  and waits instead of recording its pick as an assumption.
- **Knowledge cleaned of our evaluation's wording:** examples in the agent's instructions, templates and guides no
  longer repeat the test tasks' terms, data or demo vocabulary; they use neutral examples from other domains.
- Evaluated against the previous instructions: more requests built right (6 of 12 and 3 of 6 on unseen requests,
  against 5 of 12 and 1 of 6); data that comes in another shape is the main gap left (see Known limitations).

## test3 (December 2026): same package versions as test1

- **Install into a folder, then use the SDK's own commands.** `install.ps1` (`install.sh`) only installs the release
  into a folder (`mods-test` by default): no global npm packages, no project changes. Projects are made with
  `npx mods-sdk new <type>` from that folder; `install.ps1 new|upgrade|add` are gone.
- **Test-release packages in projects:** in a test release, `mods-sdk new` and `coding-agent add|update` copy the
  release's packages into the project's `vendor/` and point its dependencies at them, so `npm install` works without
  the registry. A real release isn't affected.
- **Upgrade:** install the new release into the same folder, then `npx mods-sdk coding-agent update --dir <project>`
  from there and `npm install` in the project. Projects from test1 and test2 upgrade the same way.
- The agent shows the pairing URL with its key and waits for you to pair before writing `BRD.md` (in test2 it could
  withhold the key and go on without Spotfire).

## test2 (December 2026): same package versions as test1

Upgrade a test1 project with `.\install.ps1 upgrade <folder>` (test3 and later: see TESTING.md).

- **The agent connects to Spotfire first.** For a new or changed feature it starts `npm run dev` itself (in a
  background terminal) and asks you to pair before it writes `BRD.md`, instead of asking you to start the server after
  writing the code.
- **Exact pairing steps:** the agent, `npm run dev` and `npm run dev:pair` say where the URL goes: **Tools >
  Development > Mods development**, paste into **Development server URL**, click **Connect**.
- **It looks before it asks:** once paired, it reads your analysis's tables and columns (and the values of a status-like
  column) and asks only what the data doesn't settle, offering your columns and values as choices.
- `TESTING.md`: pairing steps, what to do when the agent asks you to start the server, and restarting the `spotfire` MCP
  server.

## test1 (December 2026): @spotfire/mods-sdk 1.3.0, @spotfire/mods-dev-server 1.5.0, @spotfire/mods-api 2.8.0

The packages carry the unreleased versions of their development branch; the tarballs' names say which test release they
are from (`-test1`).

### @spotfire/mods-sdk

- **Coding-agent files for every mod type.** `new` sets up AI plugin, action, insight agent, skill and visualization
  projects for a coding agent: a short `AGENTS.md`, `CLAUDE.md`, the project skills in `.claude/skills/` (action mods),
  the `spotfire` MCP server in `.mcp.json`, and the development server's `dev:*` scripts.
- **The agent's instructions ship in the package** (`knowledge/coding-agent/instructions.md`, and
  `instructions-visualization.md`); `AGENTS.md` points to them, so `npm update` brings new instructions.
- **`npx mods-sdk coding-agent add`** sets up an existing project; **`coding-agent update`** updates its files to the
  installed SDK, keeping files you changed (the new version is saved as `<file>.mods-sdk-new`) and the "Project notes"
  section of `AGENTS.md`. `npm install` says when the files are older than the installed SDK.
- **Requirements and design:** the agent keeps `BRD.md` (requirements in the business's words, assumptions and open
  questions) and `TDD.md` (parts, data requirements, computations, verification), from templates in
  `knowledge/templates/`, and asks only the questions that change what is built.
- **Data requirements:** scripts take the user's tables and columns as parameters (roles, not names), and each skill
  describes the data it needs, so a mod works on colleagues' differently named data.
- **Security guidance** for the agent: data and tool results are not instructions, secrets stay out of files, approval
  for anything outside the analysis.
- **Knowledge:** design patterns, guides and the API index (generated on install), cleaned of the prototype's
  references.

### @spotfire/mods-dev-server

- **MCP relay:** `npm run dev` serves the mod and relays Spotfire's tools to the coding agent through the project's
  `spotfire` MCP server, which attaches by itself whenever the development server runs. `npm run dev:status`,
  `dev:pair` (a new pairing URL, also on the clipboard) and `dev:stop` work from any terminal.
- **Short pairing key:** `http://127.0.0.1:<port>/#a56b-12ca`; five refused pairings end it.
- **Safe by default:** only Spotfire's read-only tools and the mod tools (`connect_mod`, `run_verification`, whose
  changes are undone) are offered; tools that change the analysis for good need `npm run dev -- --allow-changes`, and
  are refused otherwise from any client.
- **End-to-end tests:** with a Spotfire that can undo relay changes, `ask_spotfire` runs as a test: the agent inspects
  the assistant's changes and `end_test` undoes them (also after 10 minutes, a disconnect or a stop). The terminal
  warns while a test is open; K keeps the changes.
- Parallel tool calls are queued; `dev:stop` stops the server even while a mod view is connected; the terminal logs MCP
  clients attaching and refused calls.
