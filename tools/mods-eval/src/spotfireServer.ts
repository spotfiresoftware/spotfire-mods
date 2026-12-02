/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// How the agent's client runs the project's `spotfire` MCP server across the turns of a conversation. VS Code starts
// it once per session: a server that could not attach (no development server yet), or whose development server
// stopped, stays failed until the user restarts it. Copilot CLI in prompt mode runs each turn as a new process, which
// starts the server again every turn and so hides that failure. With the "session" lifecycle the harness leaves the
// server out of the turns in which VS Code would have it failed; with "turn" every turn starts it, as before.
import type { SpotfireServerLifecycle, SpotfireServerRecord } from "./types.js";

export type { SpotfireServerLifecycle, SpotfireServerRecord };

export const RELAY_STOPPED = "the development server it was attached to stopped";

export class SpotfireServerState {
    readonly record: SpotfireServerRecord;
    /** Only attaches while this is set count: the agent's sessions, not grading's. */
    active = false;
    private status: "not started" | "running" | "failed" = "not started";
    private relayPid: number | null = null;

    constructor(
        private readonly opts: {
            lifecycle: SpotfireServerLifecycle;
            /** The process ids of the project's running relays. */
            relayPids: () => Promise<number[]>;
            /** Milliseconds since the agent started. */
            elapsed: () => number;
            progress?: (message: string) => void;
        }
    ) {
        this.record = { lifecycle: opts.lifecycle, attaches: 0, failures: [], turnsWithoutServer: 0 };
    }

    /** A start of the agent's server attached to a relay, or failed to (`why`). */
    async onAttach(ok: boolean, why: string | null): Promise<void> {
        if (!this.active) {
            return;
        }
        if (ok) {
            this.record.attaches++;
            const pids = await this.opts.relayPids();
            this.relayPid = pids.length === 1 ? pids[0]! : null;
            this.status = "running";
        } else {
            this.fail(why ?? "could not attach");
        }
    }

    /**
     * Whether the agent's next turn starts with the server. With "session", not while it has failed and the user has
     * not restarted it; a server whose relay has stopped since it attached has failed, as the attach adapter exits
     * with its relay.
     */
    async availableForTurn(): Promise<boolean> {
        if (this.opts.lifecycle === "turn") {
            return true;
        }
        if (this.status === "running" && this.relayPid !== null && !(await this.opts.relayPids()).includes(this.relayPid)) {
            this.fail(RELAY_STOPPED);
        }
        if (this.status !== "failed") {
            return true;
        }
        this.record.turnsWithoutServer++;
        return false;
    }

    /** The user restarted the server: its next start decides whether it runs. */
    restarted(): void {
        this.status = "not started";
        this.relayPid = null;
    }

    private fail(why: string): void {
        this.status = "failed";
        this.relayPid = null;
        this.record.failures.push({ atMs: this.opts.elapsed(), why: why.slice(0, 300) });
        this.opts.progress?.(`the agent's spotfire server failed: ${why.slice(0, 200)}`);
    }
}
