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
 * - `{scripts:readOnly}`, `{scripts:action}`: all of them, comma-separated (at least one), for the `in` matcher and
 *   `skill.mjs --mentions`, when the agent may add more than one, e.g. a read-only script that finds the columns;
 * - `{skill}`, `{skill:N}`: the single skill the agent added, or the Nth;
 * - `{assertionScripts}`: the agent's assertion scripts, comma-separated (possibly empty).
 *
 * An assertion script is a script the agent added and passed to `run_verification` only as `assertionScriptId`, never
 * as `scriptId`: a test of its own, not one of the roles.
 */
export interface AgentRoles {
    readOnly: string[];
    action: string[];
    skills: string[];
    /** Scripts the agent added only to check another script in `run_verification`; not in readOnly or action. */
    assertion?: string[];
    /** Every script id in the agent's final manifest. */
    scripts?: string[];
    /** Scripts whose manifest description says they are for verification or testing only, never for a user. */
    verificationOnly?: string[];
    /** Why the roles are unknown, e.g. the manifest is not valid JSON; then every role placeholder fails. */
    error?: string;
}

interface ManifestLike {
    scripts?: { id?: unknown; readOnly?: unknown; description?: unknown }[];
    readOnlyScripts?: { id?: unknown; description?: unknown }[];
    skills?: { id?: unknown }[];
}

type ScriptLike = { id?: unknown; description?: unknown; isReadOnly: boolean };

/**
 * A manifest's scripts, then its read-only scripts. A read-only script is listed under `readOnlyScripts`; the
 * manifests of runs before TS-88048 marked it `readOnly: true` under `scripts`, which still counts, so that those runs
 * can be regraded.
 */
function scriptsOf(m: ManifestLike): ScriptLike[] {
    const list = <T>(xs: T[] | undefined): T[] => (Array.isArray(xs) ? xs : []).filter((x) => x && typeof x === "object");
    return [
        ...list(m.scripts).map((s) => ({ id: s.id, description: s.description, isReadOnly: s.readOnly === true })),
        ...list(m.readOnlyScripts).map((s) => ({ id: s.id, description: s.description, isReadOnly: true }))
    ];
}

/** A description that keeps a script out of a user's hands: for checking the mod, not for a skill to run. */
const VERIFICATION_ONLY = /\b(?:(?:for|only for) (?:verification|testing)(?: only)?|verification[- ]only|test[- ]only|never run (?:it |this )?for (?:a |the )?user)\b/i;

const ROLE = /\{(scripts?:(?:readOnly|action)(?::\d+)?|skill(?::\d+)?|assertionScripts)\}/g;

/** The agent's `run_verification` arguments, from the trajectory. */
export interface VerificationCall {
    arguments: unknown;
}

/** Scripts named as `assertionScriptId` in the calls and never as `scriptId`. */
export function assertionScriptsOf(calls: VerificationCall[]): Set<string> {
    const asScript = new Set<string>();
    const asAssertion = new Set<string>();
    for (const c of calls) {
        const a = (c.arguments ?? {}) as Record<string, unknown>;
        if (typeof a.scriptId === "string") {
            asScript.add(a.scriptId);
        }
        if (typeof a.assertionScriptId === "string") {
            asAssertion.add(a.assertionScriptId);
        }
    }
    return new Set([...asAssertion].filter((id) => !asScript.has(id)));
}

export function rolesOf(final: ManifestLike, start: ManifestLike, verificationCalls: VerificationCall[] = []): AgentRoles {
    const ids = (xs: { id?: unknown }[] | undefined) => (Array.isArray(xs) ? xs : []).map((x) => x?.id).filter((x): x is string => typeof x === "string");
    const startScripts = new Set(ids(scriptsOf(start)));
    const startSkills = new Set(ids(start.skills));
    const assertions = assertionScriptsOf(verificationCalls);
    const all = scriptsOf(final).filter((s) => typeof s.id === "string");
    const added = all.filter((s) => !startScripts.has(s.id as string));
    const roles = added.filter((s) => !assertions.has(s.id as string));
    return {
        readOnly: roles.filter((s) => s.isReadOnly).map((s) => s.id as string).sort(),
        action: roles.filter((s) => !s.isReadOnly).map((s) => s.id as string).sort(),
        skills: ids(final.skills).filter((id) => !startSkills.has(id)).sort(),
        assertion: added.filter((s) => assertions.has(s.id as string)).map((s) => s.id as string).sort(),
        scripts: all.map((s) => s.id as string),
        verificationOnly: added
            .filter((s) => typeof s.description === "string" && VERIFICATION_ONLY.test(s.description))
            .map((s) => s.id as string)
            .sort()
    };
}

/** The roles from the workspace's (or final files') mod-manifest.json against the starting project's. */
export async function readRoles(
    finalDir: string,
    snapshotDir: string,
    verificationCalls: VerificationCall[] = []
): Promise<AgentRoles> {
    let start: ManifestLike;
    try {
        start = JSON.parse(await readFile(path.join(snapshotDir, "mod-manifest.json"), "utf8"));
    } catch {
        start = {};
    }
    try {
        return rolesOf(JSON.parse(await readFile(path.join(finalDir, "mod-manifest.json"), "utf8")), start, verificationCalls);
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
    if (key === "assertionScripts") {
        return { id: (roles.assertion ?? []).join(",") };
    }
    const [head, second, third] = key.split(":");
    const [ids, kind, index] =
        head === "skill"
            ? [roles.skills, "skill", second]
            : second === "readOnly"
              ? [roles.readOnly, "read-only script", third]
              : [roles.action, "action script", third];
    if (head === "scripts") {
        return ids.length > 0 && index === undefined
            ? { id: ids.join(",") }
            : { error: `{${key}}: ${index === undefined ? describe(kind, ids) : "no index allowed"}, at least one expected` };
    }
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
        `read-only scripts: ${list(roles.readOnly)}; action scripts: ${list(roles.action)}; skills: ${list(roles.skills)}` +
        ((roles.assertion ?? []).length > 0 ? `; assertion scripts (its own tests): ${roles.assertion!.join(", ")}` : "")
    );
}
