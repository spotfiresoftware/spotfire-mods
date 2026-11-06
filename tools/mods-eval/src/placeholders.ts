/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import type { AgentConfig, EvalTask } from "./types.js";

/**
 * Values only known when a run starts: `{table:Sales}` is the address Spotfire gives the Sales table, e.g.
 * `/Data/Tables[c94b2cc1]`, and `{devServerUrl}` the URL of the workspace's dev server.
 */
export interface RunPlaceholders {
    tables: Record<string, string>;
    devServerUrl: string | null;
}

const PLACEHOLDER = /\{(table:[^{}]+|devServerUrl)\}/g;

/** Replaces the placeholders in every string inside `value`; unknown ones are collected in `missing`. */
export function resolvePlaceholders<T>(value: T, vars: RunPlaceholders, missing: Set<string> = new Set()): T {
    const replace = (s: string) =>
        s.replace(PLACEHOLDER, (whole, key: string) => {
            const found = key === "devServerUrl" ? vars.devServerUrl : vars.tables[key.slice("table:".length)];
            if (found === null || found === undefined) {
                missing.add(whole);
                return whole;
            }
            return found;
        });
    const walk = (v: unknown): unknown => {
        if (typeof v === "string") {
            return replace(v);
        }
        if (Array.isArray(v)) {
            return v.map(walk);
        }
        if (v !== null && typeof v === "object") {
            return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
        }
        return v;
    };
    return walk(value) as T;
}

/** The task with its expectations and checks resolved for this run; the prompt and the files are not touched. */
export function resolveTask(task: EvalTask, vars: RunPlaceholders, missing: Set<string>): EvalTask {
    return {
        ...task,
        expectedTrajectory: resolvePlaceholders(task.expectedTrajectory, vars, missing),
        verification: {
            ...task.verification,
            mcpChecks: resolvePlaceholders(task.verification.mcpChecks, vars, missing)
        }
    };
}

export function resolveAgent(agent: AgentConfig, vars: RunPlaceholders, missing: Set<string>): AgentConfig {
    return agent.mockSteps ? { ...agent, mockSteps: resolvePlaceholders(agent.mockSteps, vars, missing) } : agent;
}
