# Testing the Spotfire mods coding agent

This is a test release of a coding agent setup for Spotfire mods: you describe what you want in your own words, and a
coding agent in VS Code (GitHub Copilot, agent mode) or Claude Code builds a mod for it, checks it in your open Spotfire
analysis, and keeps short requirement and design documents. It isn't finished; we want to know where it goes wrong.

## What you need

- **Spotfire Analyst** built from sf-engr-dxp `dev/TS-89218-connect-several-mods` (the SPOT-4580 stack plus the new
  pairing dialog) or `dev/SPOT-4580-relay-undo` (pairing with the URL and key only). Older builds can't pair with this
  development server.
- **Node.js 22.12** or later.
- **VS Code** with GitHub Copilot (agent mode), or **Claude Code**.
- Either a **preview from npm** (nothing to download; see "A preview from npm" below), or a **test release** folder
  (unzipped): `install.ps1` / `install.sh`, three `spotfire-mods-*.tgz` packages, this file, `TESTING-multi-mod.md`
  (a test that starts from an empty folder and needs several mods) and `CHANGELOG.md`.

## A preview from npm

Previews are published on npm under the `preview` tag (`@spotfire/mods-sdk` 1.4.0-preview.N; `CHANGELOG.md` says which
test release each one is). There's nothing to install: start a project with the preview's SDK, from any folder.

```powershell
npx @spotfire/mods-sdk@preview new ai-plugin --out-dir C:\work\my-plugin    # or visualization, action, agent, skill
cd C:\work\my-plugin
npm install
npm run build
```

The project depends on the previews of the SDK, the API and the development server. To move it to a later preview:
`npm update`, then `npx mods-sdk coding-agent update` in the project. A project made with a test release moves to the
preview with `npx @spotfire/mods-sdk@preview coding-agent update` in the project, then `npm install`; that removes the
release's packages from its `vendor/` folder.

If your npm sends `@spotfire` packages to another registry (`npm config get @spotfire:registry` shows one other than
`https://registry.npmjs.org/`, as on Spotfire developers' machines), add `--@spotfire:registry=https://registry.npmjs.org/`
to the `npx` command, and in the project run `npm config set @spotfire:registry https://registry.npmjs.org/ --location=project`
before `npm install`.

Then go on with "Use it" below.

## Install a test release

From the unzipped release folder:

```powershell
.\install.ps1                  # installs into .\mods-test; or .\install.ps1 -Dir C:\tools\mods-test
```

(`./install.sh [folder]` on macOS or Linux.) It installs the three packages into the `mods-test` folder only: nothing
global changes, and no project. To uninstall, delete the folder. npm may warn that it didn't run esbuild's install
script; that's fine.

## Start a project with a test release

Use the mods SDK's own commands, run from the `mods-test` folder:

```powershell
cd mods-test
npx mods-sdk new ai-plugin --out-dir C:\work\my-plugin     # an AI plugin (skills with scripts)
npx mods-sdk new visualization --out-dir C:\work\my-viz    # or action, agent, skill
cd C:\work\my-plugin
npm install
npm run build
```

`new` sets the project up for a coding agent (`AGENTS.md`, `.claude/skills/`, `.mcp.json`, the `dev:*` scripts) and,
in a test release, copies the release's packages into the project's `vendor/` folder, so `npm install` doesn't need
the registry. Run `npm install` in a new project before any `npx mods-sdk …` there.

In the project, the SDK's commands are the project's own: `npx mods-sdk add-skill …`, `npx mods-sdk add-script …`,
`npx mods-sdk add-parameter …` (see the project's `README.md`), and `npx mods-sdk coding-agent update`.

A mod project made without this release: from `mods-test`, `npx mods-sdk coding-agent add --dir <project>`, then
`npm install` in the project.

## Use it

1. Open an analysis in Spotfire with the data you want to work on.
2. Open the project folder in VS Code (Copilot chat in **Agent** mode) or run `claude` in it. Allow the project's
   `spotfire` MCP server when asked (VS Code: *MCP: List Servers* → `spotfire` → *Start*).
3. Ask for something as a business user would, e.g. "I'd like to ask Spotfire's assistant which of our assets cost the
   most to run per barrel over the last year, as a bar chart I can refresh." Mention any rule only you know if you want
   to see whether the agent asks for it.
4. **Pair Spotfire with the project.** Before planning, the agent starts the development server (`npm run dev`, in a
   background terminal) and gives you a URL `http://127.0.0.1:<port>/#xxxx-xxxx` (also on the clipboard). In
   Spotfire: **Tools > Development > Mods development**, paste the URL into **Development server URL**, click
   **Connect**, and tell the agent it's connected.
   - **Or pair without the key** (Spotfire from `dev/TS-89218-connect-several-mods`): put only the address,
     `http://127.0.0.1:8090/` (the server uses 8090 unless another project's server has it; `npm run dev:status`
     says), into **Development server URL** and click **Connect**. Spotfire asks the development
     server to pair and shows a four-digit code. While the agent waits for the pairing (it calls `wait_for_spotfire`,
     which shows you these steps in a prompt; **Accept** there keeps waiting), your coding client asks you to accept
     the pairing and shows the same code:
     compare them and
     accept, and the agent carries on. Otherwise, or if you decline,
     click **Manual pairing** in Spotfire and type the key the `npm run dev` terminal shows.
   - If the agent asks you to start the server instead: open a terminal in the project folder (VS Code: *Terminal →
     New Terminal*), run `npm run dev`, and pair with the `Connect Spotfire to …` URL it prints.
   - The URL works once and for five minutes; `npm run dev:pair` prints a new one. `npm run dev:status` says whether
     the server runs and whether Spotfire is connected.
   - If the agent says it has no Spotfire tools although `npm run dev:status` says Spotfire is connected: VS Code:
     Command Palette → *MCP: List Servers* → `spotfire` → *Restart*; Claude Code: `/mcp`.
5. The agent looks at your analysis's tables and columns, writes `BRD.md` (your requirements, in your words) and
   `TDD.md` (the design), and asks what it can't find out or decide, offering your columns and values as choices. Then
   it writes the code and runs each script in your analysis; changes it makes while verifying are undone. Review the
   two documents.
6. When it says it's done, try the skill in Spotfire's assistant (Ask Spotfire) yourself.

Things worth trying:

- A request with several needs, one of them said in passing ("asking again mustn't add a second chart").
- A term only you can define ("underperforming", "our fiscal year", "the way finance reports it").
- "It has to work on my colleagues' data too", where their tables and columns are named differently.
- A change to an existing skill, and asking again for something it built before.
- `npm run dev:status`, `npm run dev:pair` (a new pairing URL) and `npm run dev:stop` from another terminal.
- The SDK's commands by hand: `npx mods-sdk add-skill …`, `add-script …`, `add-parameter …`, `coding-agent update`;
  tell us where they get in the way.

While the agent tests a skill end to end with Spotfire's assistant, the terminal running `npm run dev` says a test is
open: don't edit the analysis until it says the test ended (its changes are then undone), or press K to keep them.

## Upgrading to a later test release

(For a preview from npm, see "A preview from npm" above.) Unzip the new release, install it into the same folder, and
move each project to it from there:

```powershell
.\install.ps1 -Dir C:\path\to\mods-test          # the folder you installed into before
cd C:\path\to\mods-test
npx mods-sdk coding-agent update --dir C:\work\my-plugin
cd C:\work\my-plugin
npm install
```

`coding-agent update` replaces the release's packages in the project's `vendor/` and updates its coding-agent files
(`AGENTS.md` above "Project notes", `CLAUDE.md`, `.claude/skills/`, `.mcp.json`, the `dev:*` scripts); `npm install`
installs the new packages. The agent's instructions themselves live in the installed SDK, so they update with it. A
file you changed is kept, and the new version is saved next to it as `<file>.mods-sdk-new`. Put your own instructions
for the agent in the "Project notes" section of `AGENTS.md`; they are never changed.

Projects from test1 or test2 (made with the old `install.ps1 new`) upgrade the same way.

## Reporting

Please send, for each problem: what you asked, what happened and what you expected; the agent's conversation (VS Code:
right-click the chat → *Copy All*, or export; Claude Code: the transcript); the output of the `npm run dev` terminal;
and `BRD.md`/`TDD.md` if it wrote them. Don't include data you can't share.

## Known limitations

- **Ambiguous business terms:** the agent now asks about business terms and rules even after looking at your data,
  offering what it found as choices, but it can still take an ordinary-looking one its own way (e.g. a calendar year
  where you meant a fiscal one) and record that as an assumption in `BRD.md`. Check the assumptions in `BRD.md`.
- **Data in another shape:** when you say colleagues' data differs (e.g. a period number instead of a date), the agent
  now makes the scripts accept each shape in most cases, but not always; check that it says which shapes it tested.
- **Visualization mods** have little knowledge behind them; the agent works from the API definitions. Action mods (AI
  plugins, actions, skills, insight agents) are the main case.
- **Spotfire build:** only builds with the relay branch work; Web Player hasn't been tried.
- **Clients:** VS Code agent mode and Claude Code are supported; others that read `AGENTS.md` and `.mcp.json` may work.
- **End-to-end tests** (the agent asking Spotfire's assistant to run its skill) work but haven't been evaluated much.
- Data the agent reads from your analysis goes to the model it runs on. Use data you are allowed to share with it.
