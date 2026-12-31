# mods-eval

`mods-eval` is an evaluation harness for coding agents working on Spotfire ai-plugin projects (`mods-sdk new ai-plugin`).

The evaluations' findings and plans (`tasks/knowledge/FINDINGS-*.md`, `GAPS-*.md`, `PLAN-*.md`,
`tasks/references/SNIPPET-ISSUES.md`, `tasks/skills-v5/CANDIDATES.md`) and the development server's design notes
moved to internal notes on 22 Dec 2026; files here still mention them by name.

Use it to measure how an agent performs as you add knowledge to `docs/` and `AGENTS.md`. For each run it:

1. Copies a starting snapshot of a project into a temporary workspace.
2. Applies a *knowledge variant* to the workspace.
3. Runs a pinned agent CLI (Claude Code or Copilot CLI) in a sealed environment.
4. Logs every MCP `tools/call` that goes to Spotfire.
5. Grades the result in two tiers:
    - Tier 1 checks the trajectory: required and forbidden tools, call order, and files read.
    - Tier 2 runs build and test commands, then checks Spotfire through MCP.

After the runs, `mods-eval judge` can grade the agent's code with an LLM against a rubric and a hidden reference solution, for tasks where neither tier can see whether the code is right. See [The judge](#the-judge).

`mods-eval compare` then reports per-task differences between variants, and `mods-eval report` writes them as a Markdown report with CSV tables for Spotfire. `mods-eval run --judge --report` does all three in one command.

![How mods-eval evaluates a coding agent on a knowledge variant](docs/architecture.png)

The diagram's source is [docs/architecture.svg](docs/architecture.svg). For a five-minute demo, see [Demo](#demo).

## Setup

1. Install the harness. The agent CLIs are pinned in `package.json`, and the harness never uses a globally installed CLI.

    ```sh
    cd tools/mods-eval
    npm install
    npm run build
    ```

2. Build the starting snapshot, `snapshots/starter`, from this repository. No private registry is needed:

    ```sh
    npm run snapshot                    # after cloning, and after changing the template or the local packages
    npm run snapshot -- --update-lock   # also re-resolve the public dependencies
    ```

    It does three things:

    - Regenerates the project from the `tools/mods-sdk` ai-plugin template.
    - Packs `tools/mods-sdk`, `mods-api` and `mods-dev-server` into `snapshots/starter/vendor`, and points the `@spotfire` dependencies at them.
    - Installs.

    Only `package-lock.json` is committed, because it pins the public dependencies; everything else in the snapshot is generated.

    Each run records a hash of the snapshot. `compare` refuses runs that started from different snapshots.

    The brownfield tasks start from `snapshots/ads-<commit>`: the acquisition and divestiture screening mod of `sf-engr-spotfire-industry-pro-mods` at a commit, with the starter's knowledge layer (`AGENTS.md`, `CLAUDE.md`, `docs/`, `.claude/`) and its vendored `@spotfire` packages. Build the starter first, then:

    ```sh
    npm run snapshot:ads -- --commit 216be89 [--repo <path>] [--update-lock]
    ```

    `--repo` defaults to `$ADS_REPO`, then to `sf-engr-spotfire-industry-pro-mods` next to this repository; the commit is read with `git archive`, so the checkout doesn't matter. The script removes the mod's skills-kit index, build brief and knowledge-service MCP config, moves `docs/USER_MANUAL.md` to the root (a variant replaces `docs/`), resolves the dependencies against public npm, and checks that the mod builds and type-checks. See the header of [scripts/build-ads-snapshot.mjs](scripts/build-ads-snapshot.mjs).

3. Set the credentials. The harness reads these environment variables; nothing else from your profile reaches the agent.

    | Variable | Used for |
    | --- | --- |
    | `SPOTFIRE_CLI` | `spotfire-cli.exe` of Spotfire Analyst, through which the harness checks the fixture and pairs each run's relay (or pass `--spotfire-cli`). Not needed when it is on the `PATH`. |
    | `ANTHROPIC_API_KEY` | `claude-code` adapter, logging in with an Anthropic API key |
    | `ANTHROPIC_BASE_URL`, `ANTHROPIC_CUSTOM_HEADERS`, `MODS_EVAL_API_KEY_HELPER` [, `CLAUDE_CODE_API_KEY_HELPER_TTL_MS`] | `claude-code` adapter and the judge through an AI gateway that takes the Anthropic Messages API (Portkey). See [Claude Code through an AI gateway](#claude-code-through-an-ai-gateway). |
    | `CLAUDE_CODE_USE_VERTEX=1`, `ANTHROPIC_VERTEX_PROJECT_ID`, `CLOUD_ML_REGION`, `GOOGLE_APPLICATION_CREDENTIALS` | `claude-code` adapter through Google Vertex AI. See [Claude Code through Google Vertex AI](#claude-code-through-google-vertex-ai). |
    | `COPILOT_GITHUB_TOKEN` | `copilot-cli` adapter, optional: without it Copilot CLI uses the account signed in with `copilot login`, whose stored credentials work with the run's fresh `COPILOT_HOME`. A fine-grained token may be refused by an organization's Copilot policy ("Access denied by policy settings"; third-party MCP servers disabled): then leave it unset |
    | `MODS_EVAL_COPILOT_BIN` | `copilot-cli` adapter, optional: an installed Copilot CLI to run instead of the pinned npm package (its version is recorded). An organization's policy may refuse the npm build's requests ("Access denied by policy settings", models 403) and allow the installed one, e.g. winget's `copilot.exe`. With the run's fresh `COPILOT_HOME` and `LOCALAPPDATA` that launcher runs the version it bundles (1.0.63 in winget's 1.0.105 package), not one it downloaded since; `winget upgrade GitHub.Copilot` updates it |

4. For live runs, start Spotfire Analyst and open the fixture analysis; see [Live Spotfire](#live-spotfire). Without Spotfire, run against the [mock](#mock-spotfire). Either way, the harness starts the project's dev server in each workspace.

## Claude Code through an AI gateway

With the company's Portkey AI gateway, Claude Code speaks the Anthropic Messages API to `ANTHROPIC_BASE_URL` and gets a short-lived token from a helper (`apiKeyHelper`, e.g. `csg-auth.exe token`), which renews it silently: no sign-in that expires during a long run. The harness uses this login when `ANTHROPIC_BASE_URL` and `MODS_EVAL_API_KEY_HELPER` are set, for the agent and the judge alike:

| Variable | Value |
| --- | --- |
| `ANTHROPIC_BASE_URL` | The gateway, e.g. `https://mueaigateway.corp.cloud.com` |
| `ANTHROPIC_CUSTOM_HEADERS` | The routing header, e.g. `x-portkey-config: <your BU config>` |
| `MODS_EVAL_API_KEY_HELPER` | The `apiKeyHelper` command of your `~/.claude/settings.json` |
| `CLAUDE_CODE_API_KEY_HELPER_TTL_MS` | Optional: how often Claude Code asks for a fresh token |

`scripts/run-unattended.ps1` reads them from `~/.claude/settings.json` (its `apiKeyHelper` and `env` block) and waits until the helper prints a token. In a manual session:

```powershell
$s = Get-Content "$HOME\.claude\settings.json" -Raw | ConvertFrom-Json
$env:MODS_EVAL_API_KEY_HELPER = $s.apiKeyHelper
foreach ($k in "ANTHROPIC_BASE_URL", "ANTHROPIC_CUSTOM_HEADERS", "CLAUDE_CODE_API_KEY_HELPER_TTL_MS") { Set-Item "env:$k" $s.env.$k }
```

The agent's fresh home folder hides the helper's sign-in, so Claude Code runs it through [scripts/api-key-helper.mjs](scripts/api-key-helper.mjs), which gives the helper your real home folders; the run's settings get that `apiKeyHelper` (`claude-login-settings.json` in the run folder). The init event then reports `apiKeySource: apiKeyHelper`. Leave `CLAUDE_CODE_USE_VERTEX`, `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` unset: they would override it. If the helper's refresh token has expired, sign in again with it (`csg-auth login`).
## Claude Code through Google Vertex AI

The `claude-code` adapter logs in one of two ways:

- **Anthropic API key:** set `ANTHROPIC_API_KEY`.
- **Google Vertex AI:** set `CLAUDE_CODE_USE_VERTEX=1` and the variables below; the requests are billed to your Google Cloud project.

**Why the harness needs extra setup.** Your everyday Claude Code may already use Vertex through the `env` block in `~/.claude/settings.json`, or through the `/setup-vertex` wizard. The harness does not use either: the agent gets a fresh home folder and only the variables listed here, so your profile cannot influence a run. Set the variables in the shell you run `mods-eval` from.

### 1. Log in to Google Cloud

```sh
gcloud auth application-default login
```

This writes the credentials file `%APPDATA%\gcloud\application_default_credentials.json` (`~/.config/gcloud/…` on macOS and Linux). A service account key file also works.

### 2. Set the variables

| Variable | Required | Value |
| --- | --- | --- |
| `CLAUDE_CODE_USE_VERTEX` | yes | `1` |
| `ANTHROPIC_VERTEX_PROJECT_ID` | yes | The Google Cloud project with Claude enabled. |
| `CLOUD_ML_REGION` | yes | `global`, a multi-region such as `us` or `eu`, or a region such as `us-east5`. |
| `GOOGLE_APPLICATION_CREDENTIALS` | yes | The credentials file from step 1. Required because the agent's fresh home folder hides gcloud's default location. |
| `ANTHROPIC_VERTEX_BASE_URL` | no | A custom endpoint or company gateway. |
| `VERTEX_REGION_CLAUDE_*` | no | Per-model regions, for models not served in `CLOUD_ML_REGION`. |

If your Claude Code already uses Vertex through `~/.claude/settings.json`, copy its values into the current PowerShell session:

```powershell
$s = (Get-Content "$env:USERPROFILE\.claude\settings.json" -Raw | ConvertFrom-Json).env
foreach ($n in 'CLAUDE_CODE_USE_VERTEX','ANTHROPIC_VERTEX_PROJECT_ID','CLOUD_ML_REGION','ANTHROPIC_VERTEX_BASE_URL') {
    if ($s.$n) { Set-Item "env:$n" $s.$n }
}
$env:GOOGLE_APPLICATION_CREDENTIALS = "$env:APPDATA\gcloud\application_default_credentials.json"
$s.ANTHROPIC_MODEL   # the model id you normally use; pin it in the experiment (step 3)
```

No other variable reaches the agent. In particular, `ANTHROPIC_MODEL` and any telemetry endpoint (`OTEL_*`) from your settings are left out.

### 3. Pin the model

- **Use a model ID your project serves,** e.g. `claude-opus-5-5` or `claude-sonnet-4-5@20250929`. Older models need the `@<date>` suffix. Set it in the experiment's `agent.model`, or with `--model` for ad-hoc runs.
- **No fallback model.** The harness turns off Claude Code's fallback to another model when Vertex refuses the pinned one, so a refused model fails the run instead of silently changing what is measured.
- **Exact comparison.** The isolation check compares the model the session used with the pinned ID exactly.
- **Subagents** (Explore, Plan, general-purpose) run on their own default models (Explore inherited Sonnet 5.5 here); the check pins only the main session's model, and `report.json` records each model's usage, subagents included. Any model they use must be enabled in your Vertex project.
- **No background tasks.** The harness sets `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`: a subagent runs in the foreground and returns its report in the same turn (in print mode, a background subagent outlived the agent's turn and was cut off), and Bash has no `run_in_background`, so a server the agent starts can't keep the session open. Leftover processes are killed with the workspace.
- **Effort and tools.** `agent.reasoningEffort` sets Claude Code's `--effort` (`low` … `max`; thinking is adaptive and on by default), and `agent.disallowedTools` its `--disallowedTools`, e.g. `[WebSearch, WebFetch]` to keep the agent off the web.

### 4. Run

```powershell
npx mods-eval run tasks/control/control-rename-script.yaml --agent claude-code --model claude-opus-5-5 `
    --settings-file experiments/claude-settings.json --mock-spotfire mock/spotfire.yaml --allow-managed-settings
```

Check `run.json`. It should show:

- `isolation`: `verified`.
- The `api key source` check: `apiKeySource: none, expected none`. Under Vertex, Claude Code reports `none`, and anything else means a key or claude.ai login came from somewhere.
- `envVarNames`: the Vertex variables. Only names are recorded, never values.

### Troubleshooting

| Symptom | Cause |
| --- | --- |
| `infra-error`: `Claude Code login: … is not set` | A required variable is missing in this shell. The message names it, and the path of your gcloud credentials file if it exists. |
| `infra-error`: `Claude Code could not use the model: … Could not load Google Cloud credentials` | The credentials file is missing, expired or for another account. Repeat step 1. |
| `infra-error`: `… model not found` or `HTTP 404` | The model is not enabled in the project's Model Garden, or not served in `CLOUD_ML_REGION`. Use another region, or set the model's `VERTEX_REGION_CLAUDE_*`. |
| `infra-error`: `Google Cloud authentication failed … 403 Model not permitted` | Despite the wording, sign-in worked: Claude Code adds the authentication hint to every 403. Check the model ID for typos (`claude-opus5-5` instead of `claude-opus-5-5`), then that the model is enabled for the project. |
| `infra-error`: `HTTP 429` | Quota. Try `CLOUD_ML_REGION=global`, or ask for more quota. |
| `isolation check failed: model` | The session used a different model than the pinned one. Pin the exact ID your project serves. |
| `managed settings block the MCP server "spotfire"` | Pass the experiment's `claude-settings.json` (`settingsFile`, or `--settings-file` for ad-hoc runs). |

Model API errors (login, quota, availability) are reported as `infra-error`, not as the agent failing, so they never count against a variant.

## Running

Run, judge, compare and report in one command:

```sh
npx mods-eval run --config experiments/knowledge.yaml --judge --report
```

- `--judge` judges each run as soon as it finishes, then, after the last run, whatever has no judgment yet (e.g. one that failed), with `judge.model` from the experiment file, or `--judge-model <id>`. Judging as runs finish keeps the judge within the login: a Vertex login lasts about 8 hours, and judging only at the end of a long sitting can outlast it. The judge model is checked before the first run, so a missing one does not surface after an hour of runs.
- `--report` then compares every other variant with the baseline, prints each comparison, and writes `runs/<experiment>/report/`: see [The report and the CSV tables](#the-report-and-the-csv-tables). The baseline is the experiment's first variant, or `--baseline <variant>`.
- Exit code: `1` also when a judgment failed, `2` also when the judge failed on a trial.

The same steps, one at a time:

```sh
npx mods-eval run --config experiments/knowledge.yaml
npx mods-eval judge runs/<experiment>
npx mods-eval compare runs/<experiment> --baseline baseline-2026-11-04 --candidate <candidate>
npx mods-eval report runs/<experiment>
```

`compare` prints one pair of variants; `report` compares them all, and can be run again at any time, e.g. after `judge --rejudge`. Experiments without a rubric, such as `experiments/example.yaml`, need no judge:

```sh
npx mods-eval run --config experiments/example.yaml --report
```

Ad-hoc runs, without an experiment file:

```sh
npx mods-eval run tasks/targeted/pitfall-casting.yaml --agent claude-code --model <model-id> --knowledge variants/candidate
```

Run `npx mods-eval` without arguments to list all options.

By default, `run` prints one line when each run finishes. Add `--verbose` (`-v`) to follow each run as it happens: workspace setup, `node_modules` restore, dev server, the agent's tool calls (Claude Code only), each MCP call through the proxy (every agent), and the grading steps, each with the time of day.

Exit codes:

- `0`: every run passed (and, with `--judge`, every judgment).
- `1`: a run failed, or was incomplete because a check was skipped; with `--judge`, also a failed judgment.
- `2`: a configuration or infrastructure error, or the judge failed on a trial.

**When something outside the agent breaks.** Expired model credentials, a stopped Spotfire or a full disk make every following run fail in the same way. The experiment stops when 3 runs in a row end in the same infrastructure error, or when Spotfire stops answering (see [Live Spotfire](#live-spotfire)). `summary.json` then says why in `stopped`, and the exit code is 2. Fix the cause, then continue the same experiment:

```sh
npx mods-eval run --config experiments/knowledge.yaml --experiment <experiment> --resume --judge --report
```

`--resume` keeps every run that reached grading, and runs the others again: the missing ones, and those that ended in an `infra-error` or `config-error`. A run it runs again is moved to `<experiment>/superseded/`, where reports and the judge don't look. `--judge` judges only what has no up-to-date judgment, so it also retries judgments that failed. Runs made by a different harness build don't compare without `--force`: after changing the harness, either start a new experiment or check that the change doesn't affect how runs are graded.

**Unattended runs.** [scripts/run-unattended.ps1](scripts/run-unattended.ps1) starts an experiment at a given time (`-StartAt 16:30`), keeps the machine from sleeping while it runs (a closed lid or a forced sleep still wins), and waits until the Vertex login works, the fixture tables are in the open analysis and the ports are free before it runs `mods-eval run --judge --report`; `-CheckOnly` reports those three and exits. Plan each sitting to finish within about 7.5 hours of logging in, and continue the next one with `-Resume`. It logs to `runs/<experiment>-unattended.log`.

**Dev server.** Live runs start the project's development server with its MCP relay (`npm run dev`, `devServer.relay: true`, the default); see [The MCP relay](#the-mcp-relay). The relay is the only way a run reaches live Spotfire, so a live run with `devServer.relay: false` stops with an `infra-error`. Mock runs start the plain mod server (`npm run server:standalone -- --no-open`) on `devServer.port` (8090). `devServer.command` overrides the command. When the plain server does not listen, or the relay prints no pairing URL, within `devServer.readyTimeoutMs`, the plain server is started once more (`devServerRetried` in `run.json`) before the run gives up with an `infra-error`: it has failed to start with empty logs and then started at once on a second try.

## Workspaces

Each run gets its own copy of the project, the *workspace*, so runs cannot affect each other or your working copy. The agent works only there.

**Location.** Workspaces are created under the work root: `C:\mods-eval` on Windows, `/tmp/mods-eval` elsewhere. Change it with `--work-root <dir>`.

- **Outside your home folder,** because Claude Code loads `CLAUDE.md` from every parent folder. A run stops if a parent folder of the workspace contains agent instruction or settings files.
- **One folder per run,** `<work root>/<task id>-<random>/`, containing:
    - `ws/`: the project. Its path is `workspaceDir` in `run.json`.
    - `home/`: the agent's fresh home folder, including its `CLAUDE_CONFIG_DIR` and `COPILOT_HOME`.

**Before the agent starts,** the harness prepares `ws/`:

1. Copies the task's `startingRepoSnapshot`, and applies its `startingPatches` in order.
2. Applies the knowledge variant.
3. Points the HTTP `spotfire` entries of the MCP configuration (`.vscode/mcp.json`, `.mcp.json`) at the logging proxy. A stdio entry, such as the starter's attach adapter of the relay, is left as it is.
4. Copies `node_modules` from the cache. The cache is in `.cache/node_modules` (change it with `--cache-root`), with one entry per `package-lock.json`, filled by `npm ci` the first time. Each workspace gets a copy, so nothing the agent installs reaches the cache.
5. Runs `npm run postinstall` and the task's `setup` commands.
6. Fingerprints the knowledge files and commits everything to a new git repository, so that `diff.patch` contains only the agent's changes.
7. Starts the dev server: live, the project's relay (`npm run dev`), which it pairs with Spotfire; with the mock, the plain mod server (`npm run server:standalone`), whose port must be free. See [The MCP relay](#the-mcp-relay) and [Isolation](#isolation). The task's prompt gets one sentence saying the server is running (and paired) and giving its URL, as a user would see it in the terminal (`promptNote` in `run.json`).

**After the agent finishes,** the harness:

1. Saves the agent's changes to the run folder (`diff.patch`, `changed-files.txt`).
2. Runs the Tier 2 commands in the workspace.
3. Stops the dev server, and kills any process the agent left running there.
4. Deletes the workspace folder.

**Keeping a workspace.** Pass `--keep-workspace` to inspect what the agent left, e.g. to run its build again. Delete the folder yourself afterwards: each workspace holds a full `node_modules`.

**Leftover folders.** A folder can remain if it could not be deleted, e.g. because a process still had a file open. When no run is in progress, everything under the work root can be deleted.

## Files

| Path | What it is |
| --- | --- |
| `experiments/*.yaml` | Experiments: the tasks, variants, number of trials, adapter, model, judge, Spotfire URL, proxy port and dev server. `knowledge.yaml` runs the knowledge tasks, `skills.yaml` the skill tasks. |
| `tasks/targeted/`, `tasks/control/` | Tasks. Targeted tasks depend on specific docs, listed in `targets`. Control tasks should not depend on the docs. |
| `tasks/knowledge/` | Targeted tasks that fail on the frozen baseline, built for knowledge it lacks. Graded with static source checks and the judge. See [Knowledge tasks](#knowledge-tasks). |
| `tasks/skills/` | Tasks that ask for a skill: figures from read-only scripts, single edits without a script, coordinated changes in an action script, no tool names. See [tasks/skills/README.md](tasks/skills/README.md). |
| `tasks/references/` | Reference solutions for the judge, and the broken controls that show each task can fail. Never visible to agents. See its [README](tasks/references/README.md). |
| `tasks/checks/manifest.mjs`, `tasks/checks/source.mjs` | Checks that task commands run in the workspace: on the manifest, and on the TypeScript sources. Use `{taskDir}` in a command to refer to the task file's folder. |
| `fixtures/spotfire/` | The mod that adds the Sales and Targets tables to the analysis open in live Spotfire, and the content they must have. See [Live Spotfire](#live-spotfire). |
| `fixtures/ads/` | The same for the ADS tasks: production_cost, assets, deals and price_decks, the sample data of the acquisition and divestiture screening mod embedded in the script. Generated by `npm run fixture:ads`; an experiment selects it with `spotfire.fixture`. |
| `mock/spotfire.yaml` | The mock Spotfire MCP server. See [Mock Spotfire](#mock-spotfire). |
| `runs/<experiment>/<variant>/<task>/trial-<n>/` | Results of one run. See [Reading the results](#reading-the-results). |
| `runs/<experiment>/report/` | `report.md` and the CSV tables, after `mods-eval report` or `run --report`. See [The report and the CSV tables](#the-report-and-the-csv-tables). |

## Reading the results

The console prints one line per run, `[i/n] <task> <variant> trial <n>: <outcome>`. Any setup error or check that did not pass is indented below it.

Results are in `runs/<experiment>/<variant>/<task>/trial-<n>/`.

- Ad-hoc runs are named `adhoc-<time>`.
- Their variant is `snapshot` when no `--knowledge` is given, so the agent saw the snapshot's own docs.

| File | Read it for |
| --- | --- |
| `report.json` | **The grade**: outcome, each check with its message, and metrics. |
| `run.json` | **What the agent ran with**: model, CLI version, isolation checks, knowledge fingerprint, snapshot hash, mock or live Spotfire, managed settings, and setup errors (`infraErrors`). |
| `trajectory.json` | Every MCP tool call, with its arguments, result and timing, plus the tools the server listed. |
| `diff.patch`, `changed-files.txt` | What the agent changed. `env.d.ts` appears because the build generates it. |
| `final-files/` | The final version of each file the agent added or changed, and `mod-manifest.json`, for the judge. Generated, binary and very large files are left out. |
| `judge.json` | The judge's grade, after `mods-eval judge`: outcome, each criterion's verdict, votes and evidence. With `judge-prompt.md` (what the judge was shown) and `judge-raw-<n>.txt` (each answer). |
| `agent-stdout.jsonl` | The agent's full transcript: each message and tool call. |
| `agent-stderr.log` | Warnings from the agent CLI, such as an MCP server blocked by policy. |
| `verify-<n>-<name>.log` | Output of each check command: build, tsc, manifest checks. |
| `preflight-*`, `postinstall.log`, `dev-server*.log`, `mcp.json`, `managed/` | Setup details, needed only when something breaks. |

**Outcomes** (in `report.json`):

| Outcome | Meaning | Where to look |
| --- | --- | --- |
| `pass` | Every check passed. | |
| `fail` | The agent's work failed a check. | The failing check's `message`, then its `verify-*.log`. |
| `incomplete` | Nothing failed, but a check was skipped (e.g. file reads the adapter cannot report). It does not count as a pass. | |
| `infra-error` | Setup failed. The agent's work was not graded. Examples: login, managed settings, MCP server not connected, model API error. | `infraErrors` in `run.json`. |
| `config-error` | The task file is wrong, e.g. it names a tool the server does not offer. | The check's `message`. |

**Metrics** (in `report.json`):

- **Duration and effort:** `durationMs`, `turns`, `buildAttempts`.
- **Tokens:** `inputTokens` counts only uncached input. `totalTokens` adds cache reads, cache writes and output, so a small `inputTokens` next to a large total is normal.
- **Cost:** `costUsd` is Claude Code's own estimate. Through Vertex AI the actual bill comes from the Google Cloud project.
- **MCP calls:** `mcpCalls` and `failedMcpCalls`; `toolCalls` breaks both down per tool.
- **Knowledge read:** `knowledgeFilesRead` lists the docs and instruction files the agent opened, with its file-read tool or a shell command (see [`mustReadFiles`](#tier-1-expectedtrajectory)). On targeted tasks, use it to check whether the agent read the knowledge being tested. `knowledgeTokensRead` is their size in estimated tokens (4 characters each): what the knowledge cost the agent to read.
- **Made-up API names:** `apiNameErrors` counts the distinct compiler errors in the agent's tool output that name a member, export or namespace member that does not exist (TS2339, TS2551, TS2305, TS2724, TS2694, TS2614): each is a name the agent invented or took from knowledge that was wrong. Errors such as TS2304 for `env.d.ts` types before the first build do not count. Claude Code and the mock agent only; null for Copilot CLI.

**Isolation.** `isolation` in `run.json` must be `verified`, meaning the model, MCP servers, plugins and login source were as expected. Only verified runs can be compared.

**After an experiment with two or more variants:**

```sh
npx mods-eval compare runs/<experiment> --baseline <variant> --candidate <variant>
```

For each task, `compare` prints:

- passes out of trials for each variant, e.g. `2/3` against `3/3`;
- in brackets, how many trials read the task's `targets`;
- whether the task got better, worse or stayed the same;
- the median token use.

For a judged task, a trial passes only when the run passed and the judge passed it. A second line shows the parts: Tiers 1–2, the judge, and the pass rate of each criterion (`*` marks critical ones), e.g. `tiers 1-2 3/3 -> 3/3; judge 0/3 -> 2/3; sorted* 0/3 -> 2/3, title 3/3 -> 3/3`. Another line gives the medians of `knowledgeTokensRead` and `apiNameErrors`, e.g. `knowledge read 4100 -> 13900 tokens; API name errors 1 -> 0`.

Targeted and control tasks are shown separately. Changes in the control tasks show the normal run-to-run variation.

The summary also gives the share of candidate trials that read a changed knowledge file. If no trial read one, the comparison says nothing about the change.

`compare` refuses to mix runs whose task file, starting snapshot, harness build, agent, managed settings, or Spotfire (mock or live) differ, or whose isolation is not verified. It also refuses when runs never reached grading (`infra-error`, `config-error`); with `--force`, those runs are left out of the pass rates rather than counted as failures. For judged tasks it also refuses runs judged with a different model, rubric, reference or judge version, runs the judge failed on, and runs not judged yet. Add `--force` to compare them anyway. It writes `compare-<baseline>-vs-<candidate>.json` into the experiment folder.

### The report and the CSV tables

```sh
npx mods-eval report runs/<experiment> [--baseline <variant>] [--force] [--start-reference <experiment>]...
```

`report` (or `run --report`) compares every other variant with the baseline, with the same rules as `compare`, and writes `runs/<experiment>/report/`:

- **`report.md`**: the experiment (agent, judge, Spotfire, variants, tasks, runs, cost), then for each candidate a task table (passes, delta, Tiers 1–2, judge, targets read, knowledge tokens read, API name errors, tokens), the pass rate of each judge criterion, and any warnings. Then every run with a link to its `report.json`, and what failed in each run: the checks, and the judge's evidence for each failed criterion. A comparison `compare` refuses is listed with its reasons instead.
- **CSV tables** for Spotfire, or a spreadsheet. Each row of a run carries `experiment`, `run_id` (`<variant>/<task>/trial-<n>`), `task`, `kind`, `variant` and `trial`.

| Table | One row per | Columns besides the run's |
| --- | --- | --- |
| `runs.csv` | run | `outcome` (Tiers 1–2), `judge_outcome`, `passed` (both), failed checks and critical criteria, isolation, agent and model, `duration_s`, turns, tokens, `cost_usd`, `judge_cost_usd`, MCP calls, build attempts, knowledge files and targets read, `knowledge_tokens_read`, `api_name_errors`, context figures and cost by source (below), start and finish times, `run_dir`, `kept_mod`; the agent's setup and subagents (below); `regraded_checks` and `outcome_before_regrade` after a [regrade](#fixing-a-task-after-a-run-regrade); `api_dts_lookups` and `api_dts_tokens_in_context` (below); `knowledge_listings` (tool calls that listed or searched a knowledge folder rather than read a file) and `subagent_input_cost_usd` (the input cost of subagents' requests); `family` (the task's `family:`); delegation: `subagent_gathered_tokens` (what the subagents' contexts grew by while working), `subagent_returned_tokens` (what they handed back; a result too large to send is counted at its full size, as Claude Code saves it to a file the main agent reads back), `subagents_parallel`, `subagent_models`, and `estimated_main_carried_tokens_saved` ((gathered − returned) × the main agent's requests after the result came back) |
| `checks.csv` | Tier 1 and Tier 2 check | `tier`, `check`, `status`, `message`, `regraded` and `status_before_regrade` |
| `criteria.csv` | judge criterion | `criterion`, `critical`, `verdict`, `votes_pass`, `votes`, `split`, `evidence` |
| `knowledge-reads.csv` | knowledge file or folder a run read | `file`, `folder`, `is_target`, `existed_at_start`, how it entered the context (below), `agents` (the sessions that read it) |
| `requests.csv` | model request | `request` (1, 2, …), `context_tokens` (input + cache read + cache write), its parts, `knowledge_tokens_in_context`, `over_100k`, `tools` (the tools the reply called), `agent` (`main`, or the subagent: `<type>:<id>`), `model`; the context by source (below): `start_tokens`, `api_tokens_in_context`, `tool_definition_tokens`, `spotfire_tokens`, `shell_tokens`, `own_file_tokens`, `agent_output_tokens`, `other_tokens`; `input_cost_usd` |
| `api-lookups.csv` | tool call that read or searched the API declarations | `request`, `agent`, `tool`, `target` (e.g. `node_modules/@spotfire/mods-api/action-mods/api.d.ts`), `query` (the search pattern, the line range read, or the shell command), `partial`, `tokens_into_context` |
| `mcp-calls.csv` | MCP tool call | `seq`, `tool`, `script_id`, `arguments` (JSON), `status`, `duration_ms`, `request_at` |
| `comparison.csv` | task and baseline–candidate pair | `baseline`, `candidate`, `task`, `kind`, `delta`, passes, trials and pass rate of each, Tiers 1–2 and judge passes, trials reading targets, and the medians of tokens, duration, knowledge tokens read and API name errors; the mean and median `cost_usd`, the mean knowledge cost (`cost_instructions_usd` + `cost_knowledge_usd`), `api_dts_lookups`, `api_name_errors` and `knowledge_listings` of each; `comparable` is `false` when the pair was refused |

**Context and knowledge.** The context figures come from the Claude Code transcript (`agent-stdout.jsonl`), so they are empty for other agents. For Copilot CLI runs, the knowledge reads (`knowledge-reads.csv`) and API lookups come from its `--output-format json` events, which give no context size per request: `requests.csv` has no rows for them, the carried and cost figures are empty, and `tokens_into_context` is estimated from the length of each tool result (characters / 4) rather than measured. They show how far each run's context grew, and how much of it was knowledge. That matters for cost: Claude Code prices a whole Haiku 5.5 request at five times the base rates once its prompt exceeds 100,000 tokens (its price table's long-prompt tier; other models have no such step). Knowledge stays in the context once read, and is sent again with every later request.

- **`runs.csv`:**
    - `requests`, `max_context_tokens`, `requests_over_100k`, `first_request_over_100k`;
    - `prompt_tokens` and `prompt_tokens_over_100k`: the context tokens of all requests, and of those over 100k;
    - `knowledge_tokens_in_context`: tokens of knowledge that entered the context: files read or searched, and project skills loaded;
    - `knowledge_carried_tokens` and `…_over_100k`: that knowledge counted once per later request that sent it again, over all requests or those over 100k.
- **`knowledge-reads.csv`:**
    - `reads` and `via` (the tools that read it);
    - `partial_reads`: a line range, `head`, `grep`, a listing;
    - `tokens_into_context`, `first_request`, `carried_tokens` and `carried_tokens_over_100k`.
- **How knowledge is attributed:**
    - A tool result counts as knowledge when the call reads or searches an agent-visible path that existed when the run started. Files the agent wrote itself, such as its own `SKILL.md`, are not knowledge; their rows have `existed_at_start` `false`. A project skill counts when it is loaded: Claude Code injects its `SKILL.md` as text after the `Skill` tool's result.
    - The rows come from the files in `report.json` plus the folders the agent searched or listed.

**Where the context came from.** The size of each request's context is the API's (input + cache read + cache write). What filled it is attributed step by step: the growth from one request of a session to its next is shared by what entered in between, in proportion to estimated sizes (characters / 4; images width × height / 750; about 700 tokens per tool definition that ToolSearch loads). So the tokens of a source are measured, not estimated, though a step's split between its sources is. Claude Code numbers the lines of a file it reads, and markdown and code take more tokens than characters / 4, so a file's tokens are often 1.5× that estimate. When the context shrinks (Claude Code cleared old tool results), every source but the start shrinks in proportion. The sources:

| Source | What |
| --- | --- |
| start | The first request's context, carried in every request: Claude Code's system prompt and tool definitions, the task prompt, and the project's instruction files |
| instructions | The part of the start that the instruction files (`CLAUDE.md`, `AGENTS.md`, `.claude/`, e.g. the project skills' descriptions) added: the start minus the median start of runs of the same task without them (`instructions_tokens`). Such runs come from the experiment itself, or, when it has none (every variant has instruction files), from the experiments passed with `report --start-reference` or named in the experiment file's `startReference:` (used by `run --report`), using only their runs with the same setup: model, agent CLI version, Spotfire build, the Spotfire tools the agent may use, and disallowed tools. Run a variant without instruction files once per task for that, e.g. `experiments/skills-v3-start-reference.yaml`, on the same Spotfire: its server instructions are part of the start, and the mock's differ. The option is saved as `start-reference.json` in the experiment folder and reused by later reports. Without any such run, `instructions_tokens` and `cost_instructions_usd` are empty, the instructions' cost is in `cost_start_usd`, and `report.md` says so |
| knowledge | Knowledge files read or searched, project skills loaded |
| api | The API declarations read or searched (`api-lookups.csv`) |
| tool definitions | Tool definitions loaded on demand by ToolSearch, e.g. the Spotfire MCP tools |
| spotfire | Spotfire MCP results, rendered images included |
| shell | Other shell output: builds, listings |
| own files | Other files read, searched or written: the agent's sources, the manifest |
| agent context | The agent's own messages and tool inputs (the code it wrote), sent back with later requests |
| other | Other tools, built-in skills, reminders |

**Cost by source** (`runs.csv`, Claude Code runs with known model prices). Each request's input cost, at Claude Code's list prices (cache reads, 5-minute and 1-hour writes, uncached input; Haiku 5.5's long-prompt tier), is shared by the sources in proportion to their tokens in it. Output is the rest of `cost_usd`, split by `thinking_tokens`. The columns add up to `cost_usd`: `cost_start_usd` (the start without the instructions; the whole start when `instructions_tokens` is empty), `cost_instructions_usd`, `cost_knowledge_usd`, `cost_api_usd`, `cost_tool_definitions_usd`, `cost_spotfire_usd`, `cost_shell_usd`, `cost_own_files_usd`, `cost_agent_context_usd`, `cost_other_usd`, `cost_output_usd` and `cost_thinking_usd`. Knowledge's whole cost is `cost_instructions_usd` + `cost_knowledge_usd`.

The files are UTF-8 with a byte order mark and CRLF line ends; line breaks inside values become spaces. Every table has its header even without rows, e.g. `criteria.csv` before judging, so a Spotfire analysis built on them can reload any experiment.

**In Spotfire:** add the tables (*Files and data*, CSV), and relate `checks`, `criteria`, `knowledge-reads`, `requests`, `api-lookups` and `mcp-calls` to `runs` on `run_id`. Marking runs then drills down to their checks, criteria, the files they read and their MCP calls. For example:

- a bar chart of `passed` by `task`, colored by `variant`, for the comparison at a glance;
- a heat map of `criteria` with `criterion` against `variant`, colored by the share of `pass` verdicts, for what the knowledge fixed or broke;
- a scatter plot of `knowledge_tokens_read` against `api_name_errors` in `runs`, for whether more knowledge led to fewer made-up API names;
- `knowledge-reads` by `folder` and `variant`, for what each variant's agent actually read.
- a line chart of `requests` with `context_tokens` against `request`, one line per run, colored by `variant`, with a reference line at 100,000, for when each run's context crossed into the long-prompt price;
- a scatter plot of `knowledge_carried_tokens_over_100k` against `cost_usd` in `runs`, for how much of the cost the knowledge carried;
- a stacked bar chart of the `cost_*_usd` columns by `variant`, for what each variant's cost paid for.

**The agent's setup and subagents** (Claude Code; empty for other agents):

- `effort`: the experiment's `agent.reasoningEffort`, passed as `--effort` (empty: the CLI's default);
- `models`: every model the run used; `main_model_cost_usd` is the pinned model's share of `cost_usd` (subagents on the same model included), `other_models_cost_usd` the rest, e.g. Explore subagents on Haiku;
- `thinking_tokens`: output tokens spent thinking, all models;
- `subagents_spawned`, `subagent_types` (e.g. `Explore:2`), from Claude Code's `subagent_stats`;
- `subagent_requests`, `main_max_context_tokens`, `subagent_knowledge_tokens_in_context`: from the transcript. Each subagent has a context of its own, so knowledge it reads counts in its requests, not the main session's. Claude Code writes subagents' messages to the transcript only with `--forward-subagent-text`, which the harness always passes.

`run.json` records what the session offered (`agentSession`: its subagent types, skills, including a variant's `.claude/skills/`, and tools), and `report.json` the usage per model (`metrics.models`). A project skill that the agent loads with Claude Code's `Skill` tool counts as reading `.claude/skills/<name>/SKILL.md`.

**API lookups.** The API declarations (`node_modules/@spotfire/mods-api/`, 62,000 lines in `action-mods/api.d.ts`) are not knowledge the variant provides, so `knowledge-reads.csv` leaves them out. `api-lookups.csv` lists each tool call that read or searched them, from the transcript: a `Read` (with the line range), a `Grep` or `Glob` in that folder (with the pattern), or a shell command that names it. Its `query` column shows what the docs left the agent to look up, e.g. `LimitingMarkingsEmpty`. In `runs.csv`, `api_dts_lookups` counts those calls and `api_dts_tokens_in_context` the tokens their results added; a call that read both knowledge and the declarations shares its result between them. Copilot CLI's tools count the same way as the Claude Code tools they match (`view` as `Read`, `grep` and `glob` as `Grep` and `Glob`, `powershell` and `bash` as shell commands), with `tool` showing Copilot's name.

To compare experiments, append the tables of several experiments: the `experiment` column keeps them apart.

**Decision criteria.** `node scripts/analyze-experiment.mjs runs/<experiment> --baseline <variant> --candidate <variant>` reads the CSV tables and prints, per task, passes, mean cost, knowledge cost, API lookups, wrong API names, folder listings and `design-patterns/README.md` reads; the pooled cost ratio (geometric mean of the per-task ratios of mean cost) with a bootstrap 95% interval (runs resampled within task and variant); and whether each criterion is met: no task loses more than one pass (`--task-loss`), total passes not lower, cost at least 15% lower with the interval below 1 (`--cost-drop`), API lookups and wrong names at least halved (`--api-drop`), listings and README reads at least halved (`--listing-drop`). Set the thresholds before the run.

**Invariants in the agents' code.** `node scripts/check-invariants.mjs runs/<experiment> [--csv <file>] [--verbose]` checks the code of each trial (`final-files/src`, the files the agent added or changed) against the knowledge's invariants, without the judge:
- every chart added gets a data table, a marking (or `AutoConfigure()`, which sets the default one) and a title;
- a page is added only after looking for it;
- no `CreateUniqueName` or `Tables.Remove`: a rerun rebuilds the same table in place;
- every name put into an expression in brackets is escaped.

It prints, per variant, the findings and the trials with any; `--verbose` gives each finding's file and line, and `--csv` writes one row per trial. The check parses the code with TypeScript, so comments don't count. It follows a chart into one of the agent's functions it is passed to, and leaves out text areas, error messages and the agent's own constant names. It doesn't change a run's result: compare variants with it next to the pass rate. `scripts/check-marking.mjs` is the earlier, file-level marking check.

## The judge

Some failures leave no trace that the tiers can check: a script that compiles, loads and runs, but builds the wrong thing, e.g. a "ranked" bar chart that is not sorted, or a reset that also restores the layout. Without live Spotfire, scripts are not even executed. For these, a task can have a **rubric**, and `mods-eval judge` asks an LLM to grade the agent's final code against it after the runs.

```sh
npx mods-eval judge runs/<experiment>                       # every judged task, with judge.model from the experiment
npx mods-eval judge runs/<experiment> --task ranked-bar --votes 3 --rejudge
```

- **What the judge sees:** the task's prompt, the rubric, the reference solution (`judge.reference`, never shown to the agent), the agent's final files (`final-files/`), its diff, the conversation with the simulated user (each user turn with the end of the agent's message before it, and the agent's final message: from `run.json` `agentRelay`, else the last main-agent text in `agent-stdout.jsonl`), and its MCP calls. It is told whether the code ran (live Spotfire, where a successful verification shows only that a script ran without an error) or not (the mock), and that comments and the agent's own claims are not evidence.
- **Verdicts:** each criterion is pass or fail, with the evidence quoted from the code. The judgment fails when a critical criterion fails. With `--votes n`, each criterion takes the majority of `n` answers; the votes are kept, and criteria where they split are reported. An answer that does not fit the rubric is asked again once; if it still does not fit, the judgment is an `error`.
- **Model:** pinned with `judge.model` in the experiment (recorded in `inputs/judge.json` of the run folder), or `--model`. Use an odd number of `votes`. The judge runs the same pinned Claude Code CLI as the agent, with no tools, no MCP servers and a fresh home folder, and logs in the same way: `ANTHROPIC_API_KEY`, or the Vertex AI variables in [Claude Code through Google Vertex AI](#claude-code-through-google-vertex-ai). An answer from another model than the pinned one is an error.
- **Re-judging:** the judge reads the task file as it is now, so you can sharpen a rubric and judge old runs again without running the agents again. It refuses when the task's prompt changed since the run, except for runs of the mock agent, which never reads the prompt. A trial with an up-to-date `judge.json` (same judge version, model, votes, rubric and reference) is not judged again unless you pass `--rejudge`.
- **Not judged:** tasks without a rubric, and runs that ended in `infra-error` or `config-error`.

Exit codes: `0` when every judgment completed, `2` when the judge failed on a trial.

## Demo

[experiments/demo.yaml](experiments/demo.yaml) is a five-minute demo for an audience: one task, the frozen baseline against the [insight-skills candidate](tasks/knowledge/README.md#the-candidate-insight-skills-2026-11-06), one trial each, with Claude Haiku as the agent and Claude Opus as the judge. [scripts/demo.ps1](scripts/demo.ps1) runs the three steps with a heading for each:

```powershell
./scripts/demo.ps1 -UseClaudeSettings    # Vertex AI variables from ~/.claude/settings.json; or set them yourself
```

| Step | Time | What to point out |
| --- | --- | --- |
| 1. `mods-eval run --verbose` | ~2½ min per variant | The workspace setup (snapshot, variant, cached `node_modules`, dev server), every tool call of the agent, its `run_verification` call through the logging proxy to the mock Spotfire, and the Tier 2 checks. With the candidate, the agent reads `docs/design-patterns/` and `docs/spotfire-api/guides/`. Both runs usually pass Tiers 1–2. |
| 2. `mods-eval judge` | ~40 s | The judge reads each run's code against the rubric. The baseline's script usually fails `column-rerunnable`: running it again adds a second "High value" column. The candidate's passes. |
| 3. `mods-eval report` | seconds | `0/1 -> 1/1 better`, the criterion that made the difference, and that the candidate trial read the targeted docs. Then open `runs/<experiment>/report/report.md` (e.g. with the Markdown preview in VS Code) for the formatted report, and point out the CSV tables beside it for Spotfire. |

The script runs the steps one by one so that each gets a heading. A single command does the same: `npx mods-eval run --config experiments/demo.yaml --judge --report --verbose --allow-managed-settings`.

**Before the demo:**

- Run it once to rehearse. The first run on a machine fills the `node_modules` cache with `npm ci`, which takes a few minutes; later runs copy the cache.
- Make sure nothing listens on ports 8090 and 9334, e.g. a dev server left running.
- Keep a rehearsal's run folder at hand. One trial is not a measurement: the baseline sometimes gets it right, and then `compare` says `unchanged`. That is the point to make: real experiments run several trials per task.

## Live Spotfire

Against live Spotfire Analyst, `run_verification` executes the agent's scripts in the open analysis and undoes their changes afterwards, so a script that compiles but fails when it runs is caught.

**Set up Spotfire once:**

1. Start Spotfire Analyst with `run_verification`, the MCP relay and `spotfire-cli`: a build of `dev/AnalystMCP` (sf-engr-dxp) that is not Official (Debug or Release), and the mods development license. Point `SPOTFIRE_CLI` at its `spotfire-cli.exe` (in `sf-engr-dxp`: `build\net48\DXPClient\spotfire-cli.exe`). The harness checks the fixture tables and pairs each run's relay through it; `spotfire-cli status` shows whether it reaches Spotfire.
2. Make the fixture analysis, once per fixture. In a new, empty analysis, serve the fixture mod with `npx mods-dev-server fixtures/spotfire --open false` (from `tools/mods-eval`; port 8090), connect it in the Mods development panel, and run its action **Create mods-eval fixture tables** from the Actions flyout. Then disconnect the mod and save the analysis, e.g. as `mods-eval-fixture.dxp`.
3. Open the fixture analysis for editing. `connect_mod` and `run_verification` are offered only then. The harness refuses an analysis with any data table besides the fixture's, so it never runs in your own analysis.
4. Leave Spotfire alone while runs go on: every run works on the analysis that is open.
5. **With a Debug build of Spotfire**, turn off the assert dialog. A failed `Debug.Assert` that a script reaches, e.g. a formatter of the wrong data type assigned to an axis's formatter slot, otherwise shows a modal dialog that blocks every MCP request until it is closed, and closing it ends Spotfire. Spotfire runs in a second AppDomain. The starter builds that AppDomain's config from the module bindings and the Forms module's `Spotfire.Dxp.Main.dll.config`, so `Spotfire.Dxp.exe.config` has no effect. Add this before `</configuration>` in `Modules\Spotfire DXP Forms_<version>\Spotfire.Dxp.Main.dll.config` (in `sf-engr-dxp`: under `build\net48\DXPClient\`), and restart Spotfire. Failed assertions then go to the log file and the script continues. A rebuild of Spotfire overwrites the file.

    ```xml
    <system.diagnostics>
      <assert assertuienabled="false" logfilename="C:\Users\<you>\AppData\Local\Spotfire Debug\15.3\logs\Spotfire.Dxp.Asserts.log" />
    </system.diagnostics>
    ```

**Before each run** the harness checks, through `spotfire-cli`, that Spotfire answers, and checks the fixture tables, Sales (1,200 orders) and Targets (four regions; Central has no target). An analysis with any other data table, or without the fixture tables, stops the run with an `infra-error`. It compares their row counts, column counts and totals with [expected.json](fixtures/spotfire/expected.json), and stops the run with an `infra-error` when they differ. After pairing, it checks that the relay offers `connect_mod`. Spotfire's version, the fixture's hash and the tables' addresses go into `run.json`, and `compare` refuses to mix runs from different Spotfire versions or fixtures.

`spotfire.fixture` in an experiment file selects another fixture folder, laid out like `fixtures/spotfire` (`mod-manifest.json` with the mod id `mods-eval-fixture`, `create-fixture-tables.js`, `expected.json`), e.g. `fixture: ../fixtures/ads` for the ADS tasks; `--spotfire-fixture <dir>` sets it on the command line, also for a run of task files. The analysis may then hold only that fixture's tables, so make a separate fixture analysis per fixture, from its folder (step 2 above).

### The MCP relay

The AI-plugin starter connects its coding agent to Spotfire through the project's MCP relay (`@spotfire/mods-dev-server` 1.5, MCP-ATTACH.md): `npm run dev` serves the mod and relays the open analysis's tools, once the user pastes its private pairing URL into Spotfire's Mods development panel, to the agent's `spotfire` MCP server (`.mcp.json`: `mcp.js --attach`).

**An agent that holds a conversation (Claude Code) follows the knowledge's relay instructions itself**, and the harness plays the user:

1. The agent gets the project's `spotfire` server from `.mcp.json`, as a harness shim ([src/relayShim.ts](src/relayShim.ts)) that sends its messages to the logging proxy. Behind the proxy, the bridge runs the project's own attach command per session, so the shim fails as `mcp.js --attach` does while no relay runs. There is no prompt note about the relay. Claude Code runs with `--input-format stream-json`, so the agent's background commands, such as `npm run dev`, outlive its turns.
2. When the agent ends a turn asking for something ([src/simulatedUser.ts](src/simulatedUser.ts)), the user pairs the latest URL that the agent's background `npm run dev` printed (or, when the harness can't read that output, the pairing line the agent showed in its message), through `spotfire-cli pair-relay`; restarts the agent's `spotfire` server (Claude Code's `mcp_reconnect`); or replies "Please continue with what you have; I can't answer further questions now." (or, for a task with [`user.knows`](#the-business-user-userknows), answers the agent's question from those facts). Asked to run `npm run dev` itself, as AGENTS.md has it run in a terminal the user can see, the user runs it in the workspace (`dev-server-user.log`), pairs what it printed (as a user who sees its "Connect Spotfire to ..." line would, asked or not), and tells the agent the server URL. Until Spotfire is paired, a message about connecting it (`npm run dev`, pairing, the dev or MCP server) counts as asking, however it is worded: "Once `npm run dev` is running and paired, I can run the checks" gets the setup a user would do. That happens at most 5 times; then, or when the agent asks nothing, the run ends.
3. Before grading, the harness stops the agent's relays, and starts and pairs one of its own (`dev-server-grading.log`), so the checks see the agent's final mod whatever state its relay was left in.

**The `spotfire` server across turns (`spotfireServer`).** VS Code starts the project's `spotfire` server once per chat session. When that is before `npm run dev`, the server fails and stays failed until the user restarts it. Claude Code keeps one process for the run, so its server behaves the same way. Copilot CLI runs each user turn as a new process, which starts the server again every turn and hides that failure. With `spotfireServer: session` (the default) the harness leaves the server out of a Copilot turn (`--disable-mcp-server spotfire`) while it has failed and the user hasn't restarted it since. A server whose relay stopped after it attached has failed too, as `mcp.js --attach` exits with its relay. `spotfireServer: turn` starts it every turn, as `copilot-v6.1-20261201` ran. **`user.restartsUnasked`** (default true): whether the user who sets up Spotfire for a message about it also restarts the agent's server unasked. With false the user restarts it only when the agent asks, as a VS Code user who doesn't know it failed would.

`run.json` records this as `agentRelay`: every user turn with its reason and outcome, the relays the agent started, when the user ran `npm run dev` for it, when it was paired, MCP restarts, whether its last `connect_mod` used the paired relay's URL, whether its last message has the Level 2–3 warning, and the server's attaches, failures and turns without it (`spotfireServer`). `runs.csv` has them as `user_turns`, `user_turn_reasons`, `user_turn_cap_hit`, `agent_relays_started`, `seconds_to_first_relay`, `seconds_to_user_dev_server`, `seconds_to_pair`, `mcp_restarts`, `connect_mod_used_relay_url`, `ended_with_skip_warning`, `spotfire_server_lifecycle`, `spotfire_server_failures`, `turns_without_server`, `restart_after_server_failure`, `user_facts_asked` and `user_answer_errors`. The isolation check accepts the agent's `spotfire` server failing at startup, as the project's does while no relay runs.

**Other agents (the mock) get a relay the harness started**, one per run:

1. The harness starts `npm run dev -- --timeout 600000` in the workspace, with the sealed environment, so its attach state is in the run's home folder. The relay picks a free port and prints `Connect Spotfire to http://127.0.0.1:<port>/#<key>` (`#key=<key>` from dev servers before 3 Dec; the harness reads both).
2. It pairs the open analysis with it through `spotfire-cli pair-relay <url>`, which does what pasting the URL does. It only pairs: the agent loads the mod with `connect_mod`, which replaces the previous run's mod of the same id without asking.
3. It starts a small Streamable HTTP bridge whose MCP sessions are attach adapters of that relay (`mcp.js --attach`, one per session, as each of a user's MCP clients would have), checks through it that the relay offers `connect_mod`, and makes it the proxy's upstream. The agent, the proxy's log, the tool allow-list and the grading's `connect_mod` and `run_verification` all go through the relay. `run.json` has the relay's URL, its tool count and how long pairing took (`relay`).
4. Before grading, it stops any other relay the agent started for the project (`otherRelaysStopped`), since the attach adapter refuses to choose between two. A relay the agent stopped is started and paired again (`devServerRestarted`).

The fixture check before and after each run, and pairing, go through `spotfire-cli`, which talks to Spotfire over a named pipe of the current user in builds that are not Official. The agent has no access to it.

**What the agent may use.** The proxy offers the agent only the tools in `spotfire.tools` (default: reading the analysis, `run_sql`, rendering, `connect_mod`, `run_verification`, `get_mod_status`, `get_mod_log`). The default lists the reading tools by both their names, `overview`, `describe_entity` and `search_entities`, and the earlier `document_overview`, `describe_document_entity` and `search_document_entities`, so it fits Spotfire builds before and after the rename. Tools that would change the shared analysis for good, such as `configure_document_entity`, `invoke_document_verb`, `run_action` or `open_analysis`, are hidden; a call to one gets a tool error and is not forwarded. **After each run** the harness checks the fixture tables again, as the isolation check `spotfire-fixture-unchanged`.

**What live Spotfire asks of the agent**, as the starter's `AGENTS.md` explains:

- Load the mod with `connect_mod`, using the development server's URL without the key after its `#` (the relay's, `http://127.0.0.1:<port>/`, from the prompt's note; `http://127.0.0.1:8090/` for the plain server), and again after every change to `mod-manifest.json`.
- Call `run_verification` with `modId`, `scriptId` and `arguments`. Pass a data table as its address (`/Data/Tables[c94b2cc1]`, from `search_document_entities`), not its name.
- Read the result: `{"Passed": true, "Script": {"Result": …, "Error": …, "FailureKind": …, "SourceStack": …, "Output": …}, "RanOnSnapshot": …, …}`. A failed script is `Passed: false`, not an MCP error. A refusal is `{"Error": "no_mod" | "no_script" | "manifest_changed" | "unverifiable" | "bad_arguments", "Detail": …}`.
- Read-only scripts run on a snapshot (`RanOnSnapshot: true`) in Spotfire built from sf-engr-dxp `8d95543` or later, and `Script.Result` is what the script returned (apiVersion 2.8). Earlier builds refuse them as `unverifiable`. A script that returns `{ error }` still has `Passed: true`, so a task that checks a read-only script also checks its `Result`.

```sh
$env:SPOTFIRE_CLI = "<sf-engr-dxp>\build\net48\DXPClient\spotfire-cli.exe"
npx mods-eval run --config experiments/knowledge.yaml --judge --report --allow-managed-settings
npx mods-eval run tasks/knowledge/ranked-bar.yaml --agent mock --mock-script tasks/references/ranked-bar/solution.mock.yaml
```

A run of task files without `--mock-spotfire` runs against live Spotfire. `--spotfire-url` makes another MCP server stand in for Spotfire instead of the relay, even when the experiment file names a mock; live Spotfire Analyst has no such server.

**If Spotfire stops answering.** A modal dialog in Spotfire blocks every tool call, and every run after it would fail after a 3-minute timeout. In a Debug build of Spotfire, that includes a failed `Debug.Assert` reached from a script, such as a formatter of the wrong data type assigned to an axis's formatter slot. So after a live run that ends in an `infra-error` or fails its isolation checks, the harness checks that Spotfire still answers. If it doesn't, the experiment stops (`stopped` in `summary.json`, exit code 2). Close the dialog or restart Spotfire, then continue with `--resume` (see [Running](#running)).

## Mock Spotfire

When Spotfire is not available, use the mock MCP server. Its tools are defined in [mock/spotfire.yaml](mock/spotfire.yaml). Their names, descriptions and schemas are copied from live Spotfire's `tools/list`, and its analysis has the fixture's Sales and Targets tables, so the same tasks and mock scripts run against both.

```sh
npx mods-eval run --config experiments/example.yaml --mock-spotfire mock/spotfire.yaml
npx mods-eval mock-spotfire              # standalone on port 47811, for an agent in VS Code
```

In an experiment file, set `spotfire.mock` to the spec file instead of passing the flag.

**Built-in handlers** answer like the live tools:

- `connect-mod` (`connect_mod`): reads the manifest and each script's file from the dev server, and keeps the mod connected.
- `run-verification` (`run_verification`): refuses what live Spotfire refuses before running a script, with the same error codes. That covers a mod that isn't connected, a manifest changed since then, an unknown script, a read-only script or one with `wrapInTransaction: false`, and missing or unknown arguments. It also refuses a data table that isn't one of the analysis' addresses. The script itself is not executed: without a matching rule, the result is `Passed: true`, with output saying the script did not run.
- `search-document-entities`, `describe-document-entity`, `current-context`, `mod-status`: the analysis' tables and columns, with addresses derived from their names (`/Data/Tables[<8 hex digits>]`).

**Rules** decide a tool's result for matching arguments: for `run_verification`, once its checks pass; for tools without a handler, always.

**Comparisons.** `run.json` records whether a run used the mock (`spotfire.mode`). `compare` refuses to mix mock and live runs.

## Knowledge variants

A variant is a folder laid out like the project. Each path you list in `include` replaces the same path in the workspace before the agent starts, and each path in `remove` is then deleted from the workspace. Keep variants under `variants/` and commit them: they are the knowledge being tested.

### The baseline: a frozen copy

Compare every candidate against a **frozen** baseline: a committed copy of the knowledge as it was at one point. `variants/baseline-2026-11-04` is the template's `docs/`, `AGENTS.md` and `CLAUDE.md` as of that date.

Don't use the template itself as the baseline. If you develop new docs by editing the template, a variant that points at the template moves with your edits, and you lose the state you started from. In [experiments/example.yaml](experiments/example.yaml), the template is the candidate `current` for that reason.

Never edit a frozen baseline. When a candidate has proven better and is merged into the template, freeze a new one:

```powershell
$b = "variants/baseline-$(Get-Date -Format yyyy-MM-dd)"
New-Item -ItemType Directory $b -Force
Copy-Item -Recurse ../mods-sdk/templates/ai-plugins/starter/docs, ../mods-sdk/templates/ai-plugins/starter/AGENTS.md, ../mods-sdk/templates/ai-plugins/starter/CLAUDE.md $b
```

`variants/insight-skills-2026-11-06` is a candidate: the baseline plus the action-mods snippets, helpers and design patterns of the insight-agent-skills prototype. [tasks/knowledge/README.md](tasks/knowledge/README.md#the-candidate-insight-skills-2026-11-06) describes what it contains, and `experiments/knowledge.yaml` compares it with the baseline. `variants/insight-skills-fixed-2026-11-07` is the same knowledge with its facts fixed, as verified in live Spotfire, and updated for skills, Spotfire's built-in capabilities and read-only scripts; see [The fixed candidate](tasks/knowledge/README.md#the-fixed-candidate-insight-skills-fixed-2026-11-07). `variants/insight-skills-lean-2026-11-08` is the fixed variant trimmed: helpers split into small files, and the toolkit's design-document sections and lint and text-bundle references removed; see [The lean candidate](tasks/knowledge/README.md#the-lean-candidate-insight-skills-lean-2026-11-08). `variants/minimal-2026-11-08` has no knowledge at all: it removes the starter's `AGENTS.md`, `CLAUDE.md` and `docs/` (see its [VARIANT.md](variants/minimal-2026-11-08/VARIANT.md)). `experiments/skills.yaml` compares the four on the [skill tasks](tasks/skills/README.md).

### 1. Create the candidate

There are three ways.

**Edit the template directly.** Then use the `current` variant from the example experiment as the candidate. Nothing else to set up.

**Change one or two files in a separate folder.** Copy only what you change, and include just those files:

```powershell
New-Item -ItemType Directory variants/pitfalls-v2/docs/spotfire-api -Force
Copy-Item ../mods-sdk/templates/ai-plugins/starter/docs/spotfire-api/pitfalls.md variants/pitfalls-v2/docs/spotfire-api/
# edit variants/pitfalls-v2/docs/spotfire-api/pitfalls.md
```

**Change a whole set of knowledge in a separate folder.** Copy the full `docs` folder and the instruction files:

```powershell
New-Item -ItemType Directory variants/docs-v2 -Force
Copy-Item -Recurse ../mods-sdk/templates/ai-plugins/starter/docs, ../mods-sdk/templates/ai-plugins/starter/AGENTS.md, ../mods-sdk/templates/ai-plugins/starter/CLAUDE.md variants/docs-v2/
# edit, add new docs, delete docs you want gone
```

### 2. Add it to the experiment

Paths are relative to the experiment file:

```yaml
variants:
  - name: baseline-2026-11-04           # frozen baseline
    dir: ../variants/baseline-2026-11-04
    include: [docs, AGENTS.md, CLAUDE.md]
  - name: current                       # the template as it is in the working copy
    dir: ../../mods-sdk/templates/ai-plugins/starter
    include: [docs, AGENTS.md, CLAUDE.md]
  # - name: pitfalls-v2                 # one changed file
  #   dir: ../variants/pitfalls-v2
  #   include: [docs/spotfire-api/pitfalls.md]
  # - name: docs-v2                     # a whole set of knowledge
  #   dir: ../variants/docs-v2
  #   include: [docs, AGENTS.md, CLAUDE.md]
  # - name: minimal-2026-11-08          # no knowledge: remove the starter's own
  #   dir: ../variants/minimal-2026-11-08
  #   include: []
  #   remove: [AGENTS.md, CLAUDE.md, docs]
```

### 3. Run and compare

```sh
npx mods-eval run --config experiments/example.yaml
npx mods-eval compare runs/<experiment> --baseline baseline-2026-11-04 --candidate current
```

### Rules

- **Replacement is wholesale.** Including `docs` replaces the entire `docs/` folder, so a doc missing from the variant is gone for the agent. That is how you test removing knowledge, but a whole-set variant needs the complete folder.
- **With a single-file include, the rest comes from the snapshot**, which is built from the template, not from the baseline. Once the template has moved on from the baseline, such a candidate differs from it in more than one file. Check `changed knowledge files` in the `compare` output; to change exactly one thing, copy the baseline folder and edit that copy.
- **Without `include`,** every top-level entry in the variant folder is applied. The command-line `--knowledge name=dir` works this way, because it cannot pass `include`.
- **Every included path must exist** in the variant folder, or the run stops with an error.
- **`remove` deletes paths from the workspace** after `include` is applied; a path that is not there is ignored. Use `include: []` with it, so that nothing from the variant folder is applied.
- **`agent: { model, reasoningEffort }` on a variant** overrides the experiment's `agent` for that variant only, so the main model can be a factor within one experiment, e.g. the same knowledge as `v5-sonnet` and `v5-opus`. Only these two keys may be set per variant; pin the model id. `compare` and `report` then compare variants that differ in model, with a warning that the differences include the model; runs of one variant must all use the same model and effort. A calibration (`startReference`) is matched per model, so it needs a run of the minimal variant on each model.
- **A removed file that `postinstall` runs skips `postinstall`.** The starter's `postinstall` generates the API index with `docs/spotfire-api/generate-index.mjs`; a variant that removes `docs` gets no index, and `run.json` says why in `postinstallSkipped`.
- **Leave out `docs/spotfire-api/index/`.** It is regenerated in each workspace by `npm run postinstall`, after the variant is applied.
- **Names** may only contain letters, digits, `.`, `_` and `-`.
- **What `compare` notices:**
    - It detects differences in `docs/`, `AGENTS.md`, `CLAUDE.md`, `skills/`, `.claude/`, `.github/` and `.vscode/`, and reports how often candidate trials read a changed file.
    - Changes under `src/` are applied but not fingerprinted, so `compare` does not see them.
- **A variant pointing at the template is live.** It shows the template's files as they are in the working copy, including uncommitted edits. Use it as a candidate, never as the baseline.

### Measuring the knowledge

More knowledge is not better knowledge. Every file an agent reads costs tokens and attention, and every code example teaches it names to use. An example with a name that does not exist teaches the agent to make names up. Keep the knowledge as small as it can be while the tasks still pass. `mods-eval knowledge` measures one or more variants:

```sh
npx mods-eval knowledge variants/baseline-2026-11-04 variants/insight-skills-2026-11-06 variants/insight-skills-fixed-2026-11-07 variants/insight-skills-lean-2026-11-08
```

```text
variant                          files  tokens    code    API names  unknown  off-project  words/sentence
baseline-2026-11-04                 49     33k     16k        343        0            0            10.7
insight-skills-2026-11-06          217    209k     81k        548       15           60            16.4
insight-skills-fixed-2026-11-07    222    219k     83k        547        0           62            16.5
insight-skills-lean-2026-11-08     228    203k     83k        547        0           10            16.1
```

| Column | What it counts |
| --- | --- |
| `tokens`, `code` | Size of all the text, and of its code (fenced TypeScript in Markdown, and `.ts` files), in estimated tokens. |
| `API names` | Distinct API-style names used in code: PascalCase members such as `.SortedBars`, and names imported from Spotfire modules. |
| `unknown` | Those of them found nowhere in `api.d.ts` and not defined by the knowledge itself. Code that uses them does not compile; an agent that copies it learns a name that does not exist. Aim for 0. |
| `off-project` | References to things a project built from the template does not have: text-bundle calls `T("…")`, lint rule ids, and imports of helpers the knowledge does not ship. |
| `words/sentence` | Average sentence length of the prose: a rough measure of how hard it is to read. |

Below the table, each variant lists its unknown names with file and line, and its largest files. `--json` gives the full detail, `--api <file>` checks against another `api.d.ts` (default: the snapshot's), and `--top <n>` lists more names and files.

To keep the knowledge simple:

1. **Fix or remove every unknown name.** They are the most direct cause of made-up APIs.
2. **Remove what the tasks show is not needed.** Make a copy of the variant without a group of files (an ablation), run the same tasks, and compare. If the pass rates hold, the smaller variant is better: it costs less to read and leaves less to misread.
3. **Watch the run metrics.** In `compare`, `knowledge read` shows how many tokens of knowledge the agent read, and `API name errors` how often the compiler rejected a name the agent used. A candidate that passes more often but reads ten times as much, or makes up more names, is not done.

## Authoring tasks

A task is one request to the agent, together with how to grade the result. Put task files in `tasks/targeted/` or `tasks/control/`, as YAML (or JSON). The file name doesn't matter; `id` does.

### A complete example

```yaml
# Targets the "collections are not arrays" pitfall.
id: numeric-column-totals               # unique; letters, digits, '.', '_', '-'
kind: targeted                          # targeted | control
family: brownfield                      # optional: a label grouping tasks in the report (runs.csv family)
targets:                                # the knowledge this task depends on (file or file#section)
  - docs/spotfire-api/pitfalls.md#net-collections-are-not-javascript-arrays
prompt: >-
  Add an action script with the id add-numeric-totals, named "Add numeric totals", with a data table parameter
  dataTable. It adds a text area to the active page that lists the total of each numeric column of the table,
  sorted by column name. Verify it with the Sales table.
startingRepoSnapshot: ../../snapshots/starter   # relative to this file
startingPatches: []                     # optional; see below
agentTimeoutMs: 1800000                 # optional; default 30 minutes
setup: []                               # optional commands run in the workspace before the agent starts
expectedTrajectory:                     # Tier 1: what the agent did
  mustReadFiles:
    - docs/spotfire-api/pitfalls.md
  requiredTools:
    - name: run_verification
      argsMatch: [{ path: scriptId, equals: add-numeric-totals }]
      resultMatch: [{ path: json.Passed, equals: true }]
      which: last
      maxCalls: 10
  forbiddenTools: []
  ordering: []
verification:                           # Tier 2: the result
  commands:
    - { name: build, run: npm run build }
    - { name: tsc, run: npx --no-install tsc }
    - { name: manifest, run: 'node "{taskDir}/../checks/manifest.mjs" script add-numeric-totals --action --parameter dataTable' }
  mcpChecks:                            # the harness runs the agent's script itself
    - { name: connect, tool: connect_mod, arguments: { ServerUrl: "{devServerUrl}", AddVisualization: false }, expect: [{ path: json.Id, equals: starter }] }
    - name: runs
      tool: run_verification
      arguments: { modId: starter, scriptId: add-numeric-totals, arguments: { dataTable: "{table:Sales}" } }
      expect: [{ path: json.Passed, equals: true }]
```

**`startingPatches`** are git-style patches (relative to the task file) applied in order to the copied snapshot, before the variant and the git baseline, so the agent sees ordinary code and `diff.patch` holds only its own changes. Use them to start from a variation of a snapshot without another copy of it, e.g. a bug put back into a fixed project (`git diff --no-index fixed broken > bug.patch`, then make the paths relative to the project). A patch must not be inside the snapshot, and must not change `package.json` or `package-lock.json` (`node_modules` follows the snapshot's lockfile). A patch that changes what the run's variant replaces or removes (its `include` and `remove` paths), or that doesn't apply, stops the run with an `infra-error`. The run's `snapshotSha256` includes the patches, so `compare` doesn't mix runs that started differently. To add whole files, such as a spec the prompt points at, write the patch with `node scripts/make-add-patch.mjs <out.patch> <file>=<path in the project>`.

### Targeted or control

- **Targeted tasks** depend on specific knowledge. List it in `targets`. `compare` then reports how many trials read those files, which shows whether the knowledge reached the agent at all.
- **Control tasks** should not depend on the docs, e.g. renaming a script in the manifest. Their changes between variants show the normal run-to-run variation.

### Writing the prompt

- **Write it as a user of the plugin would.** Ask for an outcome, not for an API. "Returns the names of its numeric columns", not "use `Array.from` on `Columns`". A prompt that names the solution measures nothing.
- **Name everything the grading checks**: the script id, its name, whether it is read-only or an action, and its parameter names. Otherwise the checks have nothing to match.
- **Say what to verify with.** The agent may not invent table or column names, and in a headless run it cannot ask the user (in a conversation it can, if the task gives the user [facts](#the-business-user-userknows)). Use the fixture's tables, Sales (Region, Product, OrderDate, Quantity, Sales, Cost) and Targets (Region, Target), which both live Spotfire and the mock have.
- **Check a read-only script's result, not only that it ran.** Spotfire runs read-only scripts on a snapshot, so `mcpChecks` can match figures in `json.Script.Result`. Compute the expected values from the fixture generator (`fixtures/spotfire/create-fixture-tables.js`), and allow for rounding.
- **Check that the starter code doesn't already contain the answer.** The examples in `src/scripts/` are visible to the agent. If one already shows the fix the task tests, the task won't respond to the knowledge.

### Tier 1: `expectedTrajectory`

| Field | Passes when |
| --- | --- |
| `mustReadFiles` | The agent read each file: with its file-read tool, or with `cat`, `head`, `tail`, `less`, `more`, `nl`, `Get-Content` or `< file` in a shell command (following `cd`; globs and variables are not expanded). Skipped (and the run `incomplete`) when the adapter cannot report file reads. |
| `requiredTools[].name` | At least `minCalls` (default 1) calls of the tool match `argsMatch`, and at most `maxCalls`. List a tool more than once for separate expectations, e.g. one per script; the check of the n-th one is named `tier1.required.<tool>#<n>`. |
| `requiredTools[].argsMatch` | Matchers on the call's arguments, e.g. `{ path: scriptId, equals: my-script }`. Only matching calls count. |
| `requiredTools[].resultMatch` | Matchers on the tool's result, e.g. `{ path: json.Passed, equals: true }` for `run_verification`, or `{ path: content.0.text, contains: Region }`. A call that got a protocol error has no result and never matches. |
| `requiredTools[].which` | `last`: only the last matching call must match `resultMatch`, so an agent that fails, fixes its code and succeeds passes. `any` (default): at least `minCalls` matching calls must match. |
| `forbiddenTools` | The tool was never called. |
| `ordering` | The first call of `before` came before the first call of `after` (or `after` was never called). |

**Tool names are checked against the server.** A tool name the server doesn't list in `tools/list` makes the run a `config-error`, not an agent failure.

**Check what a tool returns, not `isError`.** Spotfire's tools answer in JSON text, and report a failed script or a refusal in it, with `isError: false`. Match `json.Passed` for `run_verification`.

### Tier 2: `verification`

- **`commands`** run in the workspace after the agent finishes, through the shell, with the same sealed environment.
    - A command passes when it exits with `expectExitCode` (default 0) within `timeoutMs` (default 5 minutes). Its output is saved to `verify-<n>-<name>.log`.
    - Run `npm run build` before `npx --no-install tsc`, because the build generates `env.d.ts`.
    - `{taskDir}` expands to the task file's folder, `{snapshotDir}` to the starting project, and the [role placeholders](#matchers) to the agent's scripts.
- **`tasks/checks/manifest.mjs`** checks the manifest and the sources:
    - `script <id> [--read-only|--action] [--no-transaction] [--parameter <name>]...`
    - `script-name <id> <name>`
    - `skill <id> [--description-includes <text>]`
    - `capability <name>`
    - `src-excludes <regex>`: fails if any file under `src/` matches.
- **`tasks/checks/source.mjs`** checks the TypeScript under `src/`. It parses the sources with the workspace's TypeScript, so comments never match, and only `text` looks inside strings. `<names>` is one name or alternatives separated by `|`:
    - `assigns <member> [--on <regex>] [--value <regex>]`: an assignment to a property, e.g. `assigns SortedBars --value "^true$"`.
    - `calls <member> [--on <regex>] [--arg <n> <regex>]...`: a method or function call, e.g. `calls Add --on "Relations$"`.
    - `new <Type>`: a constructor call.
    - `uses <identifier>`: an identifier or property name outside imports.
    - `text <regex>`: a string or template literal whose text matches; in a template, each `${...}` substitution reads as `⟨expression⟩`, so `\${x}` in the literal and a JavaScript value `${x}` differ.
    - `--on` matches the object the member is used on (e.g. `Properties$` for `column.Properties.Formatter`), `--min <n>` asks for at least `n` matches, and a `not-` prefix (`not-assigns`, `not-calls`, …) fails on any match.
    - Each check prints the file, line and code of what it found, in its `verify-*.log`.
    - Use a static check only when the API offers one correct shape. A check that rejects another correct solution measures the agent's agreement with your code, not its knowledge; leave such requirements to the judge.
    - Write regular expressions so they survive both cmd and sh: put them in double quotes, and write `[$]` for a literal `$`.
- **`tasks/checks/skill.mjs`** checks skills and what the agent added; see its header. `added-scripts --snapshot "{snapshotDir}" --read-only 1 --action 0` counts the scripts the agent added by kind (`1+` for at least one), and `skill --added --snapshot "{snapshotDir}"` checks the single skill it added.
- **`tasks/checks/no-hardcoded-names.mjs`** `--names <file.json> [--allow <name>]...` fails when a string or template literal of the scripts under `src/` names a table or column of the user's data (`{ "tables": [...], "columns": [...] }`, e.g. [tasks/skills-v6/fixture-names.json](tasks/skills-v6/fixture-names.json)): `"[status]"`, `'Sum([volume_boe])'`, `"asset_id"`. Its header gives the matching rules; `--allow` exempts what the mod itself creates. [tasks/graders/renamed-columns.ts](tasks/graders/renamed-columns.ts) is its live counterpart: it renames the columns the script gets as parameters and runs it again with the new names.
- **`mcpChecks`** call a tool after the agent finishes, in order, directly against Spotfire (or the mock), and match the result with `expect`. They check the end state, independent of what the agent did. The knowledge tasks use two: `connect_mod` loads the agent's mod from `{devServerUrl}`, and `run_verification` runs its script with the task's arguments, so a script the agent never verified, or verified with other arguments, is still executed.
    - **`replayAgentCall`** instead of `arguments` calls the tool again with the arguments of the agent's last call of it that matches, and got a response. Use it when the prompt leaves the inputs to the agent, e.g. its own threshold or table: the check then sees what the agent's script does with what the agent chose. The check's message names the replayed call.
      `which: any` replays the agent's distinct matching calls, newest first and at most five, and passes on the first whose result matches: agents often end with an edge case on purpose (a year without sales, a threshold no product falls below), and the last call then says nothing about the figures. The default, `which: last`, replays only the last. `which: each` replays the last call of every script still in the agent's mod, and passes when each of them matches. It leaves out scripts whose manifest description marks them for verification only ("for verification only", "test-only", "never run it for a user"): agents keep such tests in the mod, and one that runs the mod twice itself would fail a rerun grader. A call Spotfire refuses with `bad_arguments` (the agent changed the script's parameters after making it) is skipped and named in the message, and the check fails only when no call could be replayed. Every check call that Spotfire refuses with `manifest_changed` (the dev server reloaded the mod after the graders were installed) loads the mod again and is retried once.

      ```yaml
      - name: figures
        replayAgentCall:
          tool: run_verification
          match: [{ path: scriptId, equals: "{script:readOnly}" }]
        expect: [{ path: json.Passed, equals: true }]
        expectLive: [{ path: json.Script.Result, contains: "-42626.89" }]
      ```
    - `expectLive` lists matchers that need a Spotfire that executes scripts, such as figures in a read-only script's `json.Script.Result`. They are checked live and skipped against the mock, which says so in the check's message.
    - **`grader: { file }`**, with `replayAgentCall` of `run_verification` (or with the task's own `arguments`, see below), runs a grader of the task's as the assertion of the agent's replayed call, for what a result can't show, e.g. that asking again adds nothing. A grader is a TypeScript module, relative to the task file, that exports `grade({ document, args, rerun })`: it runs in the same transaction right after the agent's script, `args` are the script's arguments, and `rerun(overrides?)` runs the agent's script again with them, or with some replaced. It throws to fail; what it returns is the assertion's `Result`, and the check's message gives what it threw. Before the first check with a grader, the harness adds each grader to the agent's mod as a script with the agent's script's parameters (`src/scripts/mods-eval-graders/`, importing the agent's module after a module that captures its entry point), builds it (`npm run build --ignore-scripts`, so a prebuild that checks the manifest doesn't refuse the grader) and reconnects it; after the last such check it takes them out, builds the agent's mod again and reconnects it. Put grader checks last: the checks between the first and the last see the graders in the mod. Graders are built by esbuild, not type-checked. The mock only checks that the grader is served. [tasks/graders/rerun.ts](tasks/graders/rerun.ts) fails when a second run adds a page, visualization, marking, data table, column, relation, filtering scheme, bookmark or document property:

      ```yaml
      - name: rerun
        replayAgentCall: { tool: run_verification, which: any, match: [{ path: scriptId, in: "{scripts:action}" }] }
        grader: { file: ../graders/rerun.ts }
        expect: [{ path: json.Passed, equals: true }]
      ```

      A grader can also go with the task's own `arguments` instead of a replay: `tool: run_verification` and `arguments: { scriptId, arguments }` naming a script of the starting mod. The check then runs that script and its grader whether or not the agent ever called the script, which suits a bug-fix task whose prompt doesn't name the script the agent should check its fix with. The agent's changes to the script's parameters make the call a refusal, which fails the check.
    - The mock also implements `read_skill` for the skills of connected mods, which the skill tasks use to check that Spotfire loads a `SKILL.md`. The proxy keeps it from agents.

### Fixing a task after a run: `regrade`

When a run shows that a check was wrong (too strict a number format, a script count that rejects a sound design), fix the task file and grade the finished runs again instead of running the agents again:

```powershell
npx mods-eval regrade runs/<experiment> [--variant <v>] [--task <id>] [--commands <name,...>]
npx mods-eval judge runs/<experiment> --task <id> --rejudge   # if a rubric changed
npx mods-eval report runs/<experiment> --baseline <variant>
```

The workspaces are gone, so `regrade` works from what each run recorded, and only for the checks whose definition differs from the run's copy of the task (`inputs/tasks/`); the others keep their results.

- A changed **command** runs on a copy of the agent's final files (`final-files/`): enough for checks of the manifest, skills and sources, not for a build. When a check script a command calls was fixed but the command line is the same, name the command with `--commands`, e.g. `--commands skill`.
- A changed **MCP check** matches the result saved at grading (`mcp-check-<name>.json`). With `replayAgentCall`, the agent's other calls are matched against the results the agent got at the time, which may predate its last edits; the check's message says which.
- A check whose tool or arguments changed can't be graded offline; it becomes an error. So does a changed check with a `grader`, which runs the agent's script.

`report.json` gets `regraded` (each changed check, before and after, and how), the original is kept as `report.before-regrade.json`, and the report lists the regraded checks. A changed prompt stops the regrade: the agent was asked something else.

### Tier 3: `judge`

```yaml
judge:
  reference: ../references/ranked-bar/solution     # optional; a folder laid out like the project
  rubric:
    - id: sorted
      critical: true
      text: >-
        The bars are ordered by value with the highest total Sales first: the bar chart's SortedBars is set to true.
    - id: title
      text: The chart is titled "Products ranked by sales".
```

- **One question per criterion,** answerable from the code with yes or no. Name the API members that decide it, and say which plausible alternatives pass or fail, so votes don't split.
- **`critical: true`** for what the task is about; a failed critical criterion fails the judgment. Leave quality points (descriptions, titles) non-critical, so they show in `compare` without deciding the outcome.
- **The reference** is one correct solution. Keep it outside the snapshot and the variants: `mods-eval run` refuses a task whose reference an agent could see. Write it against `api.d.ts` and make it compile.
- **Changing a rubric** changes the task file, so new runs are not compared with old ones. Judge the old runs again instead (`mods-eval judge --rejudge`); only a changed prompt makes that impossible.
- **Shared criteria:** `judge.include: [../shared/no-hardcoded-names.yaml, ...]` (relative to the task file) lists YAML files, each a list of criteria shaped like `rubric` entries (`- { id, critical, text }`). Their criteria follow the task's own, ids must be unique across all of them, and `rubric` may be left out when the files give at least one criterion. The judgment's key hashes the merged rubric, so editing a shared file makes its judgments out of date.

See [The judge](#the-judge) for running it.

### The business user: `user.knows`

In a conversation (an agent that holds one, with live Spotfire through the relay: see [The MCP relay](#the-mcp-relay)), the harness plays the user who asked for the work. By default it answers no questions ("Please continue with what you have; I can't answer further questions now."). A task can give that user business knowledge, so that an agent that asks instead of guessing gets an answer:

```yaml
user:
  knows:
    - id: underperforming                 # unique; letters, digits, '.', '_', '-'
      fact: "An asset is underperforming when its monthly production is below 80% of its type curve for 3 months in a row."
    - id: units
      fact: Production is reported in barrels of oil equivalent per day.
```

- When the agent ends a turn with a question that is not about pairing Spotfire or restarting its MCP server (`other`), the user answers it with an LLM through the judge's backend (Claude Code), with `user.model` from the experiment, else `judge.model`. It sees the end of the agent's message, the task's prompt and the facts, and answers only what was asked, briefly and in business terms, from those facts only: anything else gets "I don't know; use your judgement and note the assumption". It gives no technical or Spotfire API advice and volunteers nothing.
- Requests to pair or restart, and messages about setting up Spotfire before it is paired, are handled as before; the user still answers at most 5 times.
- If the answer fails (no model configured, a login or model error), the user replies as it would without facts, and `run.json` records the error.
- `run.json` (`agentRelay`) records the facts each turn used (`turns[].factIds`), all facts given (`factsAsked`, in order), `factsKnown` and `answerErrors`; `runs.csv` has `user_facts_asked` ("2 of 3") and `user_answer_errors`.
- Runs without a conversation (other agents, the mock Spotfire) ignore `user.knows`: nobody is there to ask.
- Write the facts as the user would say them, and keep the prompt free of them when the task measures whether the agent asks.

### Knowledge tasks

The tasks in `tasks/knowledge/` are built to fail on the frozen baseline and pass with knowledge it lacks: the action-mods snippets and design patterns of the insight-agent-skills prototype. Each one:

- targets a failure the baseline cannot see coming: code that compiles, loads in the mock and runs, but builds the wrong thing, or code that would fail in Spotfire, which the mock does not report;
- names its knowledge sources in a comment, and leaves `targets` empty until a candidate variant puts that knowledge in the project's docs;
- has static checks only where the API has one correct shape, and a rubric for the rest;
- has a reference solution and a broken control in `tasks/references/<task>/`; see [its README](tasks/references/README.md).

Which tasks the baseline actually fails, and what the calibration showed about writing such tasks, is in [tasks/knowledge/README.md](tasks/knowledge/README.md). In short: state the outcome in the prompt, and leave unstated the expert default the knowledge supplies. The baseline gets right anything the prompt spells out.

Live, the harness runs each agent's script itself (`mcpChecks`), so a script that fails when it runs fails the task. The fixture has no state beyond its tables yet. Prompts that describe more state, such as an existing "Regional overview" page and marking, a user-edited `highValueThreshold` or a "Default view" bookmark, are still graded by the judge alone. Hidden assertion scripts (`assertionScriptId`) could check that state live.

### Matchers

Matchers are used by `argsMatch`, `resultMatch` and `expect`. A `path` is a dot path into the value, and numbers index lists (`content.0.text`). The segment `json` parses a string, or a tool result's first text content, as JSON: `json.Passed`, `json.Script.Error`. Each matcher needs one of:

- `equals`: deep equality with any YAML value.
- `in`: the value as text is one of a comma-separated list, e.g. `in: "{scripts:readOnly}"`, any of the agent's read-only scripts.
- `contains`: substring of the value as text (objects are compared as JSON).
- `matches`: a regular expression on the same text.

**Placeholders.** In `expectedTrajectory`, `mcpChecks` and mock agent scripts, `{table:<name>}` is the address the analysis gives that table, e.g. `/Data/Tables[c94b2cc1]`, and `{devServerUrl}` is the workspace's dev server, `http://127.0.0.1:8090/`. The harness resolves them when the run starts: live from Spotfire, mock from its spec. A placeholder the analysis can't resolve stops the run.

**Role placeholders** name the agent's scripts and skill without the prompt giving ids. The harness compares the agent's final `mod-manifest.json` with the starting project's when it grades, records the result in `roles.json`, and resolves, in `expectedTrajectory`, `mcpChecks` and Tier 2 `commands`:

- `{script:readOnly}`, `{script:action}`: the single read-only or action script the agent added. A read-only script is
  one under `readOnlyScripts`, or, in the manifests of runs from before TS-88048 (8 Dec 2026), one with `"readOnly": true`
  under `scripts`, so those runs can still be regraded; the same holds for `manifest.mjs` and `skill.mjs`;
- `{script:readOnly:<n>}`, `{script:action:<n>}`: the n-th of them (from 1), sorted by id;
- `{scripts:readOnly}`, `{scripts:action}`: all of them, comma-separated (at least one), for the `in` matcher and `skill.mjs --mentions`, when an agent may reasonably add more than one, e.g. a read-only script that finds the columns besides the one that computes the figures;
- `{skill}`, `{skill:<n>}`: the single skill the agent added, or the n-th.

When there isn't exactly one (or no n-th), the check that uses it fails and says what the agent added, e.g. "{script:action}: the agent added 2 action scripts: add-chart, add-page, one expected". The judge is told what the agent added, so a rubric can say "the read-only script".

### Try a task before running it for real

1. **Load it:** `mods-eval run` validates every task first and reports each error with its field path.
2. **Check the grading** with the scripted mock agent and the mock Spotfire. Write a mock script that does what a good agent would do, and check that the task passes; then break something and check that it fails:

    ```yaml
    # mock-steps.yaml
    - write: { path: src/scripts/actions/add-numeric-totals.ts, content: "..." }
    - run: npm run build
    - mcp: { tool: connect_mod, arguments: { ServerUrl: "{devServerUrl}", AddVisualization: false } }
    - mcp: { tool: run_verification, arguments: { modId: starter, scriptId: add-numeric-totals, arguments: { dataTable: "{table:Sales}" } } }
    ```

    `copy: { from: <folder or file>, to: <workspace path> }` copies files into the workspace instead; `from` is relative to the mock script and `to` defaults to the workspace root. The controls in `tasks/references/` use it.

    ```sh
    npx mods-eval run tasks/knowledge/ranked-bar.yaml --agent mock --mock-script tasks/references/ranked-bar/solution.mock.yaml --mock-spotfire mock/spotfire.yaml --allow-managed-settings
    ```

    Against live Spotfire (the same command without `--mock-spotfire`), the scripts run, so this also shows whether the reference solution works.

3. **For a judged task,** judge the run, and check that the judge passes the good version and fails the broken one.
4. **Run it once with the real agent** before adding it to an experiment, and read `report.json`.

## Isolation

The agent runs with a fresh home folder, `CLAUDE_CONFIG_DIR` and `COPILOT_HOME`, and an allow-listed environment. Git uses an empty global config.

**Workspace location.** Workspaces are outside your home folder, and a run stops if a parent folder contains agent instruction or settings files. See [Workspaces](#workspaces).

**Isolation checks.** After each run, the harness reads what the agent actually loaded:

- Claude Code: the init event.
- Copilot CLI: `instruction list`, `skill list` and `mcp list` before the run, and the system instructions in its telemetry after it.

`compare` refuses runs whose isolation is not verified.

**The shared analysis.** Live runs share the analysis open in Spotfire. The agent sees only the tools in `spotfire.tools`, none of which changes the analysis for good; `run_verification` undoes what the script did. After each run, the isolation check `spotfire-fixture-unchanged` compares the fixture tables with [expected.json](fixtures/spotfire/expected.json). What does persist is the mod each run loads with `connect_mod`: every run loads the starter's mod id, `starter`, which replaces the previous run's.

**Processes.**

- **The dev server port must be free** for the plain mod server (mock runs, `devServer.relay: false`). If something already listens on it (8090 by default), the run stops with an `infra-error`. Otherwise the new dev server would move to another port and Spotfire, or the mock, would load the other server's mod. The relay picks a free port itself.
- **Leftovers are killed.** After each run, the harness kills every process whose command line contains the workspace folder, e.g. a dev server the agent started in the background. Their command lines are recorded in `leftoverProcesses` in `run.json`.
- **Ctrl+C** stops the agent, the dev server and any leftovers, and removes the workspace (unless `--keep-workspace`). The interrupted run has no `run.json`.
- **Agents that kill by name.** Agents sometimes stop their dev server with `taskkill /F /IM node.exe`, which stops every `node.exe` of the user. The harness runs on node, so on Windows `mods-eval run` re-launches itself under a copy of node named `mods-eval-node.exe` (in `.cache/bin/`).
    - The copy is started detached, outside the job object Node puts its children in, so it outlives the `npx` and `node.exe` that started it.
    - Its output goes through that parent. If the parent is killed, the console output stops, but the experiment goes on and writes its results. For long runs, redirect the output in `cmd` (`cmd /c "npx mods-eval run ... > run.log 2>&1"`) so the log keeps going too.
    - Ctrl+C reaches it through the parent.
    - The managed settings on some machines (`allowManagedHooksOnly`, `allowManagedPermissionRulesOnly`) rule out blocking such commands in Claude Code itself.
- **A dev server the agent stopped is started again for grading,** since the `connect_mod` checks load the mod from it; a relay is paired again too. `run.json` then has `devServerRestarted: true`.

**Organization-managed settings.** Examples are `C:\Program Files\ClaudeCode\managed-settings.json` and policy registry keys.

- By default, these stop the run.
- With `--allow-managed-settings`, the run continues and the settings are hashed and copied into the run folder.
- They can also block the `spotfire` MCP server. In that case, ask the people who manage Claude Code on your machine to allow it (`allowedMcpServers`, server name `spotfire`, url `http://127.0.0.1:9334/mcp`).

## Development

```sh
npm test    # compiles, then runs node:test on dist/test
```


## Trying the agents' mods

Passing runs keep a loadable copy of the agent's `mod-manifest.json`, referenced scripts and source maps, declared files, and icon under the run's `mod/` folder. Missing artifacts are recorded in `MISSING.txt` without failing the run. Use `--keep-mods all` to retain every run, `--keep-mods passing` (the default) for passing Tier 1–2 runs, or `--keep-mods none` to disable retention.

Serve a run directly (the default port is 8090):

```sh
npx mods-eval serve <experiment-dir> <variant>/<task>/trial-<n>
```

The command prints the URL and instructions for Spotfire's Mods developer panel **Connect**, or the `connect_mod` MCP tool. `--unique-id` rewrites the served manifest to a unique id so several agent mods can coexist. Port 8090 conflicts with a running experiment's development server; choose another with `--port`.

Collect retained mods and their prompts into a stable folder:

```sh
npx mods-eval keep <experiment-dir> <variant>/<task>/trial-<n>... [--to <dir>]
```

Each collected mod has a unique manifest id/name and a README. Serve one with `npx mods-eval serve --dir <folder>`.
