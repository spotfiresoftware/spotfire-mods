/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

export type TaskKind = "targeted" | "control";

export interface CommandSpec {
    name: string;
    run: string;
    /** Relative to the workspace. */
    cwd?: string;
    timeoutMs?: number;
    expectExitCode?: number;
}

/** Matches a value at a dot path (e.g. `content.0.text`) in an object. */
export interface ValueMatcher {
    path: string;
    equals?: unknown;
    /** The value is one of these, comma-separated, e.g. `{scripts:readOnly}`: any of the agent's read-only scripts. */
    in?: string;
    contains?: string;
    matches?: string;
}

export interface ToolExpectation {
    name: string;
    minCalls?: number;
    /** Fail when more calls than this match `argsMatch`, e.g. an agent retrying in a loop. */
    maxCalls?: number;
    argsMatch?: ValueMatcher[];
    /** Matched against the tool result (`content`, `isError`) of calls that match `argsMatch`. */
    resultMatch?: ValueMatcher[];
    /** Which matching call `resultMatch` applies to: any of them, or only the last (after the agent's fixes). */
    which?: "any" | "last";
}

export interface OrderingRule {
    before: string;
    after: string;
}

export interface ExpectedTrajectory {
    mustReadFiles: string[];
    requiredTools: ToolExpectation[];
    forbiddenTools: string[];
    ordering: OrderingRule[];
}

export interface McpCheck {
    name: string;
    /** With `replayAgentCall`, the tool of the agent's call. */
    tool: string;
    arguments: Record<string, unknown>;
    /**
     * Instead of `arguments`: call the tool again, after the agent finished, with the arguments of the agent's last
     * call of it that matches, e.g. its last `run_verification` of `{script:readOnly}`, so the check sees the result of
     * the agent's script on the agent's own inputs.
     */
    replayAgentCall?: {
        match: ValueMatcher[];
        /**
         * `last` (default): the agent's last matching call. `any`: passes if one of its recent calls matches. `each`:
         * the agent's last call of each script (by `scriptId`) still in its final manifest; passes if all match.
         */
        which?: "last" | "any" | "each";
    };
    /**
     * With replayAgentCall on run_verification: a grader, a TypeScript module that exports
     * `grade({ document, args, rerun })`, run as the replay's assertion script. The harness adds it to the agent's mod
     * for the check, with the replayed script's entry point available as `rerun`, and removes it afterwards.
     */
    grader?: { file: string };
    expect: ValueMatcher[];
    /** Matchers that need a Spotfire that executes the scripts, e.g. on a script's Result; not checked against the mock. */
    expectLive?: ValueMatcher[];
}

export interface Verification {
    commands: CommandSpec[];
    mcpChecks: McpCheck[];
}

/** One yes/no question the judge answers about the agent's code. */
export interface RubricCriterion {
    id: string;
    text: string;
    /** A failed critical criterion fails the judgment. */
    critical: boolean;
}

/** Tier 3: graded after the run by `mods-eval judge`, never seen by the agent. */
export interface JudgeSpec {
    rubric: RubricCriterion[];
    /** Absolute path of a folder with a reference solution, laid out like the project. */
    reference: string | null;
    /**
     * Absolute paths of files of shared criteria (lists shaped like `rubric`), whose criteria `rubric` already holds,
     * after the task's own.
     */
    include?: string[];
}

export interface EvalTask {
    id: string;
    kind: TaskKind;
    /** A label grouping tasks for analysis, e.g. `brownfield`, `debugging`; reported per run. */
    family?: string;
    /** Knowledge the task depends on, e.g. `docs/spotfire-api/pitfalls.md#casting`. */
    targets: string[];
    prompt: string;
    /** Absolute path. */
    startingRepoSnapshot: string;
    /**
     * Absolute paths of patches applied in order to the copied snapshot, before the variant and the git baseline, e.g.
     * a bug put back into a fixed project. They may not touch package.json, package-lock.json or what the variant replaces.
     */
    startingPatches?: string[];
    setup: CommandSpec[];
    agentTimeoutMs?: number;
    expectedTrajectory: ExpectedTrajectory;
    verification: Verification;
    judge: JudgeSpec | null;
    /** What the simulated user (the business expert who asked) knows, to answer the agent's questions with. */
    user?: TaskUser;
    sourcePath: string;
    sourceSha256: string;
}

/** A fact the simulated user knows about the business, e.g. what "underperforming" means. */
export interface UserFact {
    id: string;
    fact: string;
}

export interface TaskUser {
    knows: UserFact[];
}

export interface KnowledgeVariant {
    name: string;
    /** Absolute path to a folder laid out like the project. */
    dir: string;
    /** Paths under `dir` to apply. Defaults to every top-level entry. */
    include?: string[];
    /** Paths to delete from the workspace after `include` is applied, e.g. the starter's own docs. */
    remove?: string[];
    /**
     * A folder under `dir` to install as the knowledge shipped inside the mods SDK
     * (`node_modules/@spotfire/mods-sdk/knowledge/`), after `node_modules` is restored, instead of in the project.
     */
    sdkKnowledge?: string;
    /**
     * Agent settings for this variant only, over the experiment's `agent`, e.g. the main model, so that the model is a
     * factor within one experiment. Recorded with every run in `run.json` (agent.model, agent.reasoningEffort).
     */
    agent?: { model?: string; reasoningEffort?: string };
}

export type AdapterName = "claude-code" | "copilot-cli" | "mock";

export type MockStep =
    | { mcp: { tool: string; arguments?: Record<string, unknown> } }
    | { write: { path: string; content: string } }
    /** Copies a file or folder (absolute `from`) into the workspace. */
    | { copy: { from: string; to: string } }
    | { read: string }
    | { run: string }
    | { exitCode: number };

export interface AgentConfig {
    adapter: AdapterName;
    model: string;
    /** Claude Code `--effort` (low, medium, high, xhigh, max); Copilot CLI `--reasoning-effort`. Unset: the CLI's default. */
    reasoningEffort?: string;
    /** Claude Code `--permission-mode`. */
    permissionMode?: string;
    /** Claude Code tools the agent may not use, e.g. `WebSearch`, `WebFetch`. */
    disallowedTools?: string[];
    /** Absolute path to a settings file passed to Claude Code with `--settings`. */
    settingsFile?: string;
    mockSteps?: MockStep[];
}

export interface JudgeConfig {
    /** Model id for the judge, pinned separately from the agent's model. */
    model: string;
    /** Judgments per trial; each criterion takes the majority verdict. */
    votes: number;
}

export interface DevServerConfig {
    /**
     * Live Spotfire: start the project's MCP relay (`npm run dev`) on a free port, pair it with the open analysis and
     * reach Spotfire through it, the agent and the grading alike. False, or with a mock Spotfire: a plain mod server
     * (`npm run server:standalone`) on `port`, and the mock Spotfire or the MCP server at `spotfireUrl`.
     */
    relay: boolean;
    /** Overrides the command of the mode in use. */
    command: string | null;
    /** The plain mod server's port; the relay picks a free one. */
    port: number;
    readyTimeoutMs: number;
}

export type KeepMods = "all" | "passing" | "none";

export interface SimulatedUserConfig {
    /**
     * Whether the user, setting up Spotfire because the agent's message is about it, also restarts the agent's
     * `spotfire` server unasked (default true). False: only when the agent asks for a restart, as a VS Code user who
     * doesn't know the server failed would.
     */
    restartsUnasked: boolean;
    /** The model that answers the agent's questions from a task's `user.knows`; the judge's model when unset. */
    model?: string;
}

export interface ExperimentConfig {
    name: string;
    /** Absolute paths of task files. */
    tasks: string[];
    variants: KnowledgeVariant[];
    trials: number;
    agent: AgentConfig;
    /**
     * An MCP server that stands in for Spotfire instead of the relay, e.g. a test server; null for Spotfire Analyst,
     * which runs reach only through their relay.
     */
    spotfireUrl: string | null;
    /** Absolute path of a mock Spotfire spec; when set, runs use the mock instead of the relay or `spotfireUrl`. */
    spotfireMock: string | null;
    /** Live Spotfire: the folder of the fixture mod that builds the tables (default `fixtures/spotfire`). */
    spotfireFixtureDir?: string | null;
    /** The Spotfire tools the agent may use; the proxy hides the rest. */
    spotfireTools: string[];
    proxyPort: number;
    devServer: DevServerConfig | null;
    /** How the agent's client starts its `spotfire` server across turns; "session" when unset. */
    spotfireServer?: SpotfireServerLifecycle;
    /** The simulated user's behaviour. */
    user?: SimulatedUserConfig;
    /** Extra environment variable names passed to the agent, e.g. a registry setting. */
    passThroughEnv: string[];
    /** Settings for `mods-eval judge`; recorded with the experiment's runs. */
    judge: JudgeConfig | null;
    /** Which built mods to retain under each run directory. */
    keepMods?: KeepMods;
    /**
     * Absolute paths of experiment folders with runs without instruction files (a calibration), for the start
     * without instructions in `run --report`: see `report --start-reference`.
     */
    startReference?: string[];
    sourcePath: string | null;
    sourceSha256: string | null;
}

export interface TrajectoryEntry {
    seq: number;
    sessionId: string | null;
    requestId: string | number;
    tool: string;
    arguments: unknown;
    requestAt: string;
    responseAt: string | null;
    durationMs: number | null;
    result: unknown;
    isError: boolean | null;
    rpcError: { code: number; message: string; data?: unknown } | null;
}

export interface TrajectoryLog {
    upstreamUrl: string;
    startedAt: string;
    stoppedAt: string | null;
    initializeSeen: boolean;
    /** Tool names from `tools/list`, or null if the agent never listed tools. */
    listedTools: string[] | null;
    calls: TrajectoryEntry[];
    methodCounts: Record<string, number>;
    httpErrors: string[];
}

export interface AgentUsage {
    inputTokens: number | null;
    outputTokens: number | null;
    cacheReadTokens: number | null;
    cacheCreationTokens: number | null;
    costUsd: number | null;
    aiUnits: number | null;
    turns: number | null;
    /** Per model, including the subagents' models (Claude Code `modelUsage`). */
    models?: Record<string, ModelUsage> | null;
    /** Output tokens spent thinking, all models. */
    thinkingTokens?: number | null;
    /** Subagents the agent started (Claude Code `subagent_stats`), in total and by type. */
    subagentsSpawned?: number | null;
    subagentsByType?: Record<string, number> | null;
}

export interface ModelUsage {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    thinkingTokens: number;
    costUsd: number;
}

/** What the agent's session offered, from Claude Code's init event. */
export interface AgentSessionInfo {
    model: string | null;
    /** Subagent types the agent could start. */
    agents: string[];
    /** Skills the agent could load, including the project's `.claude/skills/`. */
    skills: string[];
    tools: string[];
}

export type IsolationStatus = "verified" | "unverified" | "failed";

/** One answer of the simulated user to a message that ended the agent's turn. */
export interface UserTurn {
    /** 1-based follow-up turn. */
    turn: number;
    reason: "pair" | "restart" | "pair+restart" | "other";
    /** What the user did: paired (or why not), restarted, nothing. */
    outcome: string;
    reply: string;
    /** Milliseconds since the agent started. */
    atMs: number;
    /** The end of the agent's message that the reason was read from. */
    excerpt: string;
    /** The task's `user.knows` facts the answer used; set when the user answered a question from them. */
    factIds?: string[];
}

export interface SimulatedUserRecord {
    turns: UserTurn[];
    /** The agent still asked after the last allowed turn; the run ended there. */
    capHit: boolean;
    /** When Spotfire was paired with the agent's relay, ms since the agent started; null if never. */
    pairedAtMs: number | null;
    /** The relay the user paired: its server URL, for connect_mod. */
    pairedServerUrl: string | null;
    /** MCP server restarts the user did. */
    restarts: number;
    /** When the user ran `npm run dev` because the agent asked, ms since the agent started; null if never. */
    userStartedDevServerAtMs?: number | null;
    /** The agent's last message has the "Level 2–3 verification skipped" warning. */
    endedWithSkipWarning?: boolean;
    /** Tasks with `user.knows`: how many facts the user knows. */
    factsKnown?: number;
    /** Tasks with `user.knows`: the facts the user gave in answers, unique, in the order first given. */
    factsAsked?: string[];
    /** Answers that failed (the user replied that it can't answer instead). */
    answerErrors?: string[];
    /** The end of the agent's last non-empty turn-ending message, for the judge. */
    lastAgentMessage?: string;
}

/**
 * How the agent's client starts the project's `spotfire` MCP server in a conversation: once per session, staying
 * failed until the user restarts it, as VS Code does ("session"); or again every turn ("turn", Copilot CLI's own
 * behaviour in prompt mode, as in copilot-v6.1-20261201).
 */
export type SpotfireServerLifecycle = "session" | "turn";

export interface SpotfireServerRecord {
    lifecycle: SpotfireServerLifecycle;
    /** Starts of the agent's server that attached to a relay. */
    attaches: number;
    /** Starts that could not attach, and attached servers whose relay stopped; ms since the agent started. */
    failures: { atMs: number; why: string }[];
    /** Agent turns without the server, because it had failed and the user had not restarted it ("session"). */
    turnsWithoutServer: number;
}

export interface AgentRelayRecord extends SimulatedUserRecord {
    /** The agent's `spotfire` server was the workspace's `.mcp.json` entry (else the relay's default attach). */
    projectMcpServer: boolean;
    /** The agent's server across its turns; absent in runs before it was recorded. */
    spotfireServer?: SpotfireServerRecord;
    /** Attaches to the relay from the agent's shell that the harness's guard refused (outside its spotfire server). */
    shellAttachesRefused?: number;
    /** The agent's MCP client completed initialize through the proxy, i.e. it ever reached a relay. */
    mcpSessionInitialized?: boolean;
    /** Relays the agent started (distinct processes seen during its run). */
    relaysStarted: number;
    /** When the first one appeared, ms since the agent started. */
    firstRelayAtMs: number | null;
    /** The server URLs the agent passed to connect_mod. */
    connectModUrls: string[];
    /** Whether the agent's last connect_mod used the paired relay's URL; null when it never called it or nothing was paired. */
    connectModUsedPairedUrl: boolean | null;
}

export interface IsolationCheck {
    name: string;
    status: "pass" | "fail" | "unknown";
    detail: string;
}

export interface AgentRunResult {
    adapter: AdapterName;
    exitCode: number | null;
    timedOut: boolean;
    durationMs: number;
    usage: AgentUsage | null;
    /** Workspace-relative POSIX paths, or absolute paths outside the workspace. Null if unknown. */
    fileReads: string[] | null;
    /**
     * Distinct compiler errors in the agent's tool output that name an API member or export that does not exist
     * (TS2339, TS2551, TS2305, TS2724, TS2694, TS2614): the agent used a name it made up. Null if unknown.
     */
    apiNameErrors?: number | null;
    searches: string[] | null;
    shellCommands: string[] | null;
    transcriptPath: string | null;
    /** Null for adapters that don't report it. */
    session?: AgentSessionInfo | null;
    isolationChecks: IsolationCheck[];
    infraErrors: string[];
}

export interface Fingerprint {
    files: Record<string, string>;
    aggregate: string;
}

export interface ManagedSettingsInfo {
    allowed: boolean;
    checked: string[];
    found: { location: string; sha256: string; copiedTo: string | null }[];
    aggregate: string | null;
    note: string;
}

export interface HarnessInfo {
    version: string;
    gitCommit: string | null;
    sourceHash: string;
}

export interface RunMetadata {
    experiment: string;
    taskId: string;
    taskFile: string;
    taskSha256: string;
    /** Hash of the starting snapshot's files; the lockfile's checksums cover the vendored packages. */
    snapshotSha256: string;
    /** The task's starting patches, applied in order; `snapshotSha256` includes their contents. */
    startingPatches?: string[];
    variant: KnowledgeVariant;
    trial: number;
    harness: HarnessInfo;
    agent: {
        adapter: AdapterName;
        model: string;
        cliVersion: string | null;
        settingsSha256: string | null;
        /** Absent on runs made before it was recorded; null: the CLI's default. */
        reasoningEffort?: string | null;
    };
    /** Which Spotfire the run talked to. Runs against a mock are not comparable with live runs. */
    spotfire:
        | {
              mode: "live";
              url: string;
              /** Absent on runs made before live Spotfire was supported. */
              serverVersion?: string;
              fixtureSha256?: string;
              tables?: Record<string, string>;
              agentTools?: string[];
          }
        | { mode: "mock"; specFile: string; specSha256: string; agentTools?: string[] };
    fingerprint: Fingerprint | null;
    managed: ManagedSettingsInfo | null;
    nodeModulesCacheKey: string | null;
    envVarNames: string[];
    argv: string[];
    isolation: IsolationStatus;
    isolationChecks: IsolationCheck[];
    startedAt: string;
    finishedAt: string | null;
    workspaceDir: string;
    /** Command lines of processes still running in the workspace after the run, which the harness killed. */
    leftoverProcesses: string[];
    /** Why the workspace's postinstall did not run, when the variant removed the file it runs. */
    postinstallSkipped?: string;
    /** Set when the agent stopped the dev server and the harness started it again before grading. */
    devServerRestarted?: boolean;
    /** Set when the dev server did not listen at the first start and the harness started it a second time. */
    devServerRetried?: boolean;
    /** The run's MCP relay, paired with the open analysis: its mod server, its tools, how long pairing and checking took. */
    relay?: { serverUrl: string; tools: number; pairMs?: number; checkMs?: number } | null;
    /** Relays of the same project the agent started, which the harness stopped before grading. */
    otherRelaysStopped?: number;
    /** Runs in which the agent starts the relay itself: what the simulated user did and what the agent started. */
    agentRelay?: AgentRelayRecord | null;
    /** Every relay the harness started (for the user or for grading): its log name, how long until it printed its
     * pairing URL or was given up on, and whether it printed one. */
    relayStarts?: { log: string; ms: number; printedUrl: boolean }[];
    /** Added to the task's prompt: where the running development server is. */
    promptNote?: string;
    /** Relative run-directory path of the retained loadable mod, when one was copied. */
    keptMod?: string | null;
    /**
     * Live runs with a relay: after grading, the workspace was put back to its start and its mod loaded again, so
     * the analysis lists the starting mod's skills, not this run's, for the next run. "reset", or why it failed.
     */
    devModReset?: string;
    /** What the agent's session offered: its subagent types, skills and tools. */
    agentSession?: AgentSessionInfo | null;
    infraErrors: string[];
}

export type CheckStatus = "pass" | "fail" | "skipped" | "error";

export interface CheckResult {
    tier: 1 | 2;
    id: string;
    status: CheckStatus;
    message: string;
    /** For `error`: a mistake in the task file, or a failure of the harness or Spotfire. */
    errorKind?: "config" | "infra";
}

export interface RunMetrics {
    durationMs: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
    costUsd: number | null;
    aiUnits: number | null;
    turns: number | null;
    mcpCalls: number;
    failedMcpCalls: number;
    toolCalls: Record<string, { calls: number; failed: number }>;
    buildAttempts: number | null;
    knowledgeFilesRead: string[] | null;
    /** Size of the knowledge files the agent read, in estimated tokens (4 characters each). */
    knowledgeTokensRead?: number | null;
    /** See AgentRunResult.apiNameErrors. */
    apiNameErrors?: number | null;
    /** See AgentUsage. */
    models?: Record<string, ModelUsage> | null;
    thinkingTokens?: number | null;
    subagentsSpawned?: number | null;
    subagentsByType?: Record<string, number> | null;
}

/** `incomplete`: nothing failed, but at least one check was skipped. */
export type Outcome = "pass" | "fail" | "incomplete" | "config-error" | "infra-error";

export interface EvalReport {
    taskId: string;
    kind: TaskKind;
    /** The task's family, when it has one. */
    family?: string;
    targets: string[];
    variant: string;
    trial: number;
    outcome: Outcome;
    checks: CheckResult[];
    metrics: RunMetrics;
    /** Set by `mods-eval regrade`: the checks graded again after the task file changed. */
    regraded?: {
        at: string;
        changed: { id: string; before: string; after: string; how: string }[];
        taskSha256: string;
        /** The Tier 1–2 outcome when the run was graded. */
        outcomeBefore?: Outcome;
    };
}
