/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import type { AgentConfig, AgentRunResult, AdapterName, EvalTask, IsolationCheck } from "../types.js";
import type { SealedEnv } from "../sealedEnv.js";

export const MCP_SERVER_NAME = "spotfire";

export interface AgentRunContext {
    task: EvalTask;
    agent: AgentConfig;
    workspaceDir: string;
    /** Artifacts folder for this run. */
    runDir: string;
    proxyUrl: string;
    sealed: SealedEnv;
    timeoutMs: number;
    /** Receives progress messages for --verbose. */
    progress?: (message: string) => void;
}

export interface PreflightResult {
    cliVersion: string | null;
    /** Command line the run will use, with secrets removed. */
    argv: string[];
    /** Names of the variables the agent process gets. */
    envVarNames: string[];
    checks: IsolationCheck[];
    infraErrors: string[];
}

export interface AgentAdapter {
    readonly name: AdapterName;
    preflight(ctx: AgentRunContext): Promise<PreflightResult>;
    run(ctx: AgentRunContext): Promise<AgentRunResult>;
}
