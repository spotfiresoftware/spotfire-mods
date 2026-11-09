/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * What the agent added to the mod, found by comparing its final mod-manifest.json with the starting project's. Tasks
 * name the agent's scripts and skill by role, never by id, so the prompt does not have to give ids:
 * - `{script:readOnly}`, `{script:action}`: the single read-only or action script the agent added;
 * - `{script:readOnly:N}`, `{script:action:N}`: the Nth (from 1) of those, sorted by id;
 * - `{skill}`, `{skill:N}`: the single skill the agent added, or the Nth.
 */
export interface AgentRoles {
    readOnly: string[];
    action: string[];
    skills: string[];
    /** Why the roles are unknown, e.g. the manifest is not valid JSON; then every role placeholder fails. */
    error?: string;
}

interface ManifestLike {
    scripts?: { id?: unknown; readOnly?: unknown }[];
    skills?: { id?: unknown }[];
}

const ROLE = /\{(script:(?:readOnly|action)(?::\d+)?|skill(?::\d+)?)\}/g;

export function rolesOf(final: ManifestLike, start: ManifestLike): AgentRoles {
    const ids = (xs: { id?: unknown }[] | undefined) => (Array.isArray(xs) ? xs : []).map((x) => x?.id).filter((x): x is string => typeof x === "string");
    const startScripts = new Set(ids(start.scripts));
    const startSkills = new Set(ids(start.skills));
    const added = (Array.isArray(final.scripts) ? final.scripts : []).filter(
        (s) => typeof s?.id === "string" && !startScripts.has(s.id)
    );
    return {
        readOnly: added.filter((s) => s.readOnly === true).map((s) => s.id as string).sort(),
        action: added.filter((s) => s.readOnly !== true).map((s) => s.id as string).sort(),
        skills: ids(final.skills).filter((id) => !startSkills.has(id)).sort()
    };
}

/** The roles from the workspace's (or final files') mod-manifest.json against the starting project's. */
export async function readRoles(finalDir: string, snapshotDir: string): Promise<AgentRoles> {
    let start: ManifestLike;
    try {
        start = JSON.parse(await readFile(path.join(snapshotDir, "mod-manifest.json"), "utf8"));
    } catch {
        start = {};
    }
    try {
        return rolesOf(JSON.parse(await readFile(path.join(finalDir, "mod-manifest.json"), "utf8")), start);
    } catch (e) {
        return { readOnly: [], action: [], skills: [], error: `cannot read the agent's mod-manifest.json: ${(e as Error).message}` };
    }
}

export function usesRoles(value: unknown): boolean {
    return JSON.stringify(value ?? null).match(ROLE) !== null;
}

function describe(kind: string, ids: string[]): string {
    return ids.length === 0 ? `the agent added no ${kind}` : `the agent added ${ids.length} ${kind}s: ${ids.join(", ")}`;
}

/** The id a role placeholder stands for, or why there is none. */
export function resolveRole(key: string, roles: AgentRoles): { id: string } | { error: string } {
    if (roles.error) {
        return { error: roles.error };
    }
    const [head, second, third] = key.split(":");
    const [ids, kind, index] =
        head === "skill"
            ? [roles.skills, "skill", second]
            : second === "readOnly"
              ? [roles.readOnly, "read-only script", third]
              : [roles.action, "action script", third];
    if (index === undefined) {
        return ids.length === 1 ? { id: ids[0]! } : { error: `{${key}}: ${describe(kind, ids)}, one expected` };
    }
    const n = Number(index);
    return n >= 1 && n <= ids.length ? { id: ids[n - 1]! } : { error: `{${key}}: ${describe(kind, ids)}` };
}

/**
 * Replaces the role placeholders in every string inside `value`. The problems (a role with no script, or several)
 * are collected in `errors`; the placeholder is then left as it is.
 */
export function resolveRoles<T>(value: T, roles: AgentRoles, errors: Set<string> = new Set()): T {
    const replace = (s: string) =>
        s.replace(ROLE, (whole, key: string) => {
            const r = resolveRole(key, roles);
            if ("error" in r) {
                errors.add(r.error);
                return whole;
            }
            return r.id;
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

/** A line for people and the judge, e.g. "read-only script: margin-check; action scripts: none; skill: margins". */
export function describeRoles(roles: AgentRoles): string {
    if (roles.error) {
        return roles.error;
    }
    const list = (ids: string[]) => (ids.length === 0 ? "none" : ids.join(", "));
    return (
        `read-only scripts: ${list(roles.readOnly)}; action scripts: ${list(roles.action)}; skills: ${list(roles.skills)}`
    );
}
