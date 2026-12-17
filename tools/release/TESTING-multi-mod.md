# Test: from an empty folder to several mods

This test checks that, from an empty folder and one request in a business user's words, the coding agent works out
which mods the request needs (often more than one), creates them as a workspace, makes them work together and checks
them in Spotfire. Read `TESTING.md` first: installing, pairing and reporting work as it says.

## What you need

- The release installed as `TESTING.md` says (`mods-test` below is the folder you installed into), and a Spotfire build
  it lists.
- An analysis open in Spotfire with the ADS fixture's tables: `production_cost` (per asset and month: `volume_boe`,
  `opex_usd`, `capex_usd`, `abandonment_usd`, working interest `wi`, and three oil price cases), `assets` (field,
  operator, status, deal), `deals` (three deals with their asked price) and `price_decks`. Other data works if you
  adapt the requests.

## Set up an empty folder

Use a new empty folder for each request below. The agent's instructions ship with the mods SDK; `coding-agent add`
puts them into a folder that has no mod yet:

```powershell
mkdir C:\work\deal-tornado
cd C:\path\to\mods-test
npx mods-sdk coding-agent add --dir C:\work\deal-tornado
cd C:\work\deal-tornado
npm install
```

Check before you start: `AGENTS.md` says "There are no mods here yet", `package.json` has `"workspaces": []`, and there
are `.mcp.json` and `.claude/skills/`, but no mod folder (only `node_modules` and `vendor` besides the agent's files).

## The requests

Open the folder in VS Code (Copilot chat in **Agent** mode) or run `claude` in it, allow the `spotfire` MCP server, and
paste one request. Pair Spotfire when the agent asks (`TESTING.md`, step 4), and answer its questions as the business
user would. The requests never name mods, kinds or how many: working that out is what this test is about. The ones
marked *one mod* check that the agent doesn't build more than the request needs.

**1. Deal price risk** (AI plugin and visualization mod)

> Before the deal review I want to ask Spotfire's assistant whether each deal still pays off at the corporate low and
> high oil prices, and see the answer as a tornado chart: one bar per price case, showing how far it moves the deal's
> value from the strip case. Asking about another deal should redraw the same chart.

Worth watching: whether it asks how you value a deal (which costs count, the working interest, the asked price), and
whether the plugin's script draws the tornado with the visualization mod rather than a bar chart.

**2. Asset honeycomb** (action mod and visualization mod, no AI)

> On our asset review page I'd like a honeycomb of our assets: one hexagon per asset, grouped by field, colored by cost
> per barrel over the last twelve months. People should be able to switch it between operating and capital cost from
> the Actions menu.

Worth watching: an action mod, not an AI plugin, since nobody asks the assistant; its script finds the honeycomb on the
page and changes its color axis.

**3. Costliest assets as pipes** (AI plugin and visualization mod)

> I'd like to ask Spotfire's assistant which of our assets cost the most to run per barrel over the last year, and see
> the answer in a chart that looks like our pipeline dashboards: each asset drawn as a pipe, the costliest ones flagged
> in orange. Asking again should update the chart, not add another one.

**4. The same list from a button** (*one mod*: an AI plugin)

> I'd like to ask the assistant for our ten costliest assets per barrel, and also get the same list from a button in
> the Actions menu for colleagues who don't use the assistant.

Worth watching: one AI plugin whose script is also shown in the Actions menu (`"visibility": "public"`), not an AI
plugin plus an action mod.

**5. Rising costs** (*one mod*: an insight agent)

> Build me an insight agent: when I mark some assets, it should tell me which of them got more than 20% more expensive
> per barrel than a year before, with a small trend line for each.

Worth watching: an insight agent, as asked by name, and the trend lines drawn by Spotfire itself (sparklines in a
graphical table, or a line chart), not a visualization mod.

**6. Deal review pack** (stretch: an AI plugin and one or two visualization mods)

> For the deal review meeting: let me ask the assistant which deal is the best buy at its asked price, then show the
> deals as a tornado of the oil price cases, and the chosen deal's assets as a honeycomb grouped by field.

Worth watching: one visualization mod with two views or two visualization mods are both defensible; check that
`TDD.md` says why, and that the plugin sets up each chart.

## What should happen

For each request, note where the agent does otherwise; each step is worth reporting on its own.

1. **Spotfire first:** it starts `npm run dev` in the top folder and has you pair before it creates any mod, then looks
   at the analysis's tables and columns.
2. **Requirements:** it asks only what the data doesn't answer (such as what "the last year", "cost per barrel" or a
   deal's value mean), offering your columns and values as choices, and writes `BRD.md` in the top folder.
3. **Choosing the mods:** it decides on the mods the request needs and says why; `TDD.md` says which mod does what. A
   visualization mod only for a chart Spotfire can't draw itself; an insight agent only when asked for by name; one
   mod of a kind, not two. Worth reporting: fewer or more mods than the request needs, or the wrong kind.
4. **Creating them:** from the top folder, `npx mods-sdk new <type> --out-dir <folder> --quiet` for each, then
   `npm install` there once, and a restart of the development server. Afterwards the top `AGENTS.md` and the
   `workspaces` in `package.json` list the mods, and the mods' folders have no `node_modules`, `AGENTS.md` or
   `.mcp.json` of their own.
5. **Working together** (requests with a visualization mod): the script that draws the chart finds the visualization mod
   in the analysis with `ModManager.GetVisualizationModsIncludingPinned()`, adds it to a page (or finds it there), maps
   its axes and the marking, and falls back to a native chart when the analysis doesn't have the mod. It doesn't search
   the library.
6. **Checks:** `npx tsc` and `npm run build` in each mod; for a visualization mod, its local render tests
   (`npm run test:visual`) with their screenshots; `connect_mod` with each mod's own URL
   (`http://127.0.0.1:<port>/<folder>/`); `run_verification` of each script, for a chart with an assertion script that
   reads back the visualization's axes; and `render_visualization`, with its figures compared to a `run_sql` query.
7. **The summary** names the mods, what was checked in Spotfire, and what wasn't.

Then try it yourself in Spotfire: ask the assistant, or run the action from the Actions menu; check the chart is the
one you asked for, run it again (it updates, no second chart), and click a bar, hexagon or pipe (it marks the asset).

## Variations

- **Grow a project of one mod:** start with an AI plugin alone (`npx mods-sdk new ai-plugin --out-dir …` from
  `mods-test`), have the agent build the assistant's answer of request 1 or 3, and ask for the custom chart in a later
  request. Expected: the agent stops the development server, runs `new visualization --out-dir <folder> --quiet` in
  the project, which moves the plugin into a folder named after its id, and tells you it moved.
- The same request in the other coding client.
## Reporting

As `TESTING.md` says, and also: which request you used, the folder tree (`Get-ChildItem <folder> -Recurse -Depth 2 -Exclude
node_modules`), the output of `npm run dev:status` in the top folder, and at which step above the agent went its own
way.

## Known limitations

- Spotfire's tools can't map a visualization's axes. To see a custom chart drawn before the script that sets it up is done,
  the agent may ask you to map them.
- After the agent restarts the development server, Spotfire may ask to pair again, unless you let it remember the
  coding agent.
- Visualization mods have less knowledge behind them than action mods; the agent works mostly from the API definitions.
