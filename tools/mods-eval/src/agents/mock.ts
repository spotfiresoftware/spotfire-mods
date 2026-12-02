/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isInside, workspaceRelative } from "../fsUtil.js";
import { McpClient } from "../mcpClient.js";
import { runShell } from "../proc.js";
import { envVarNames } from "../sealedEnv.js";
import type { AgentRunResult } from "../types.js";
import { apiNameErrorsIn } from "./claudeCode.js";
import type { AgentAdapter, AgentRunContext, PreflightResult } from "./types.js";

/** A scripted agent for testing the harness. It loads no configuration, so its isolation is verified by construction. */
export class MockAdapter implements AgentAdapter {
    readonly name = "mock" as const;

    async preflight(ctx: AgentRunContext): Promise<PreflightResult> {
        return {
            cliVersion: "mock",
            argv: ["mock"],
            envVarNames: envVarNames(ctx.sealed.env),
            checks: [{ name: "mock", status: "pass", detail: "the mock agent loads no external configuration" }],
            infraErrors: []
        };
    }

    async run(ctx: AgentRunContext): Promise<AgentRunResult> {
        const started = Date.now();
        const log: string[] = [];
        const fileReads = new Set<string>();
        const shellCommands: string[] = [];
        const nameErrors = new Set<string>();
        let exitCode = 0;
        let client: McpClient | null = null;
        const inWorkspace = (p: string) => {
            const full = path.resolve(ctx.workspaceDir, p);
            if (!isInside(full, ctx.workspaceDir)) {
                throw new Error(`mock step path escapes the workspace: ${p}`);
            }
            return full;
        };

        try {
            for (const step of ctx.agent.mockSteps ?? []) {
                if ("mcp" in step) {
                    if (!client) {
                        client = new McpClient(ctx.proxyUrl, { clientName: "mods-eval-mock" });
                        await client.initialize();
                        await client.waitForTools();
                    }
                    try {
                        const result = await client.callTool(step.mcp.tool, step.mcp.arguments ?? {});
                        log.push(`mcp ${step.mcp.tool}: ${JSON.stringify(result)}`);
                    } catch (e) {
                        log.push(`mcp ${step.mcp.tool} failed: ${(e as Error).message}`);
                    }
                } else if ("write" in step) {
                    const full = inWorkspace(step.write.path);
                    await mkdir(path.dirname(full), { recursive: true });
                    await writeFile(full, step.write.content);
                    log.push(`write ${step.write.path}`);
                } else if ("copy" in step) {
                    const full = inWorkspace(step.copy.to);
                    await cp(step.copy.from, full, { recursive: true, force: true });
                    log.push(`copy ${step.copy.from} -> ${step.copy.to}`);
                } else if ("read" in step) {
                    await readFile(inWorkspace(step.read));
                    fileReads.add(workspaceRelative(step.read, ctx.workspaceDir));
                    log.push(`read ${step.read}`);
                } else if ("run" in step) {
                    shellCommands.push(step.run);
                    const r = await runShell(step.run, { cwd: ctx.workspaceDir, env: ctx.sealed.env, timeoutMs: ctx.timeoutMs });
                    apiNameErrorsIn(r.stdout + "\n" + r.stderr).forEach((e) => nameErrors.add(e));
                    log.push(`run ${step.run}: exit ${r.exitCode}`);
                } else {
                    exitCode = step.exitCode;
                }
            }
        } finally {
            await client?.close();
        }

        const transcriptPath = path.join(ctx.runDir, "agent-transcript.log");
        await writeFile(transcriptPath, log.join("\n") + "\n");
        return {
            adapter: this.name,
            exitCode,
            timedOut: false,
            durationMs: Date.now() - started,
            usage: null,
            fileReads: [...fileReads].sort(),
            apiNameErrors: nameErrors.size,
            searches: [],
            shellCommands,
            transcriptPath,
            isolationChecks: [],
            infraErrors: []
        };
    }
}
