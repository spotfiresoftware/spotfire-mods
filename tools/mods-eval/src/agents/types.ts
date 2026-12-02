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
    /** The agent's `spotfire` MCP server as a stdio command, instead of the proxy at `proxyUrl` over HTTP. */
    mcpServer?: { command: string; args: string[] };
    /**
     * A conversation with a user: the agent may end its turn to ask for something and get an answer, and may keep
     * background commands (such as `npm run dev`) running across turns. Without it the agent has one turn.
     */
    conversation?: Conversation;
    sealed: SealedEnv;
    timeoutMs: number;
    /** Receives progress messages for --verbose. */
    progress?: (message: string) => void;
}

/** What the agent's client can do for the user in a conversation. */
export interface ConversationControls {
    /** Restarts the agent's `spotfire` MCP server, as the user would from the client's MCP server list. */
    restartMcpServer(): Promise<void>;
}

export interface Conversation {
    /** The user's answer to the message that ended the agent's turn, or null to end the session. */
    onTurnEnd(lastMessage: string, controls: ConversationControls): Promise<string | null>;
    /** An output file of a command the agent runs in the background. */
    onBackgroundOutput(file: string): void;
    /**
     * For a client that starts its MCP servers again every turn (Copilot CLI): whether the next turn starts the
     * `spotfire` server, i.e. a client that starts it once per session would still have it. Always when unset.
     */
    spotfireServerAvailable?(): Promise<boolean>;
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
    /** Whether `run` honours `AgentRunContext.conversation` and `mcpServer`. */
    readonly supportsConversation?: boolean;
    preflight(ctx: AgentRunContext): Promise<PreflightResult>;
    run(ctx: AgentRunContext): Promise<AgentRunResult>;
}
