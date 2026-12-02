/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { RELAY_STOPPED, SpotfireServerState } from "../src/spotfireServer.js";

function state(lifecycle: "session" | "turn") {
    let pids: number[] = [];
    const s = new SpotfireServerState({ lifecycle, relayPids: async () => pids, elapsed: () => 500 });
    s.active = true;
    return { s, setPids: (p: number[]) => (pids = p) };
}

test("as in VS Code, a server that failed at its start stays out of the turns until the user restarts it", async () => {
    const { s, setPids } = state("session");
    assert.equal(await s.availableForTurn(), true, "the first turn starts it");
    await s.onAttach(false, "No development server is running. Run npm run dev in the project first.");
    setPids([42]);
    assert.equal(await s.availableForTurn(), false, "a dev server started since doesn't bring it back");
    assert.equal(await s.availableForTurn(), false);
    s.restarted();
    assert.equal(await s.availableForTurn(), true);
    await s.onAttach(true, null);
    assert.equal(await s.availableForTurn(), true);
    assert.deepEqual(s.record, {
        lifecycle: "session",
        attaches: 1,
        failures: [{ atMs: 500, why: "No development server is running. Run npm run dev in the project first." }],
        turnsWithoutServer: 2
    });
});

test("an attached server fails when its relay stops, as the attach adapter exits with it", async () => {
    const { s, setPids } = state("session");
    setPids([42]);
    await s.onAttach(true, null);
    setPids([43]);
    assert.equal(await s.availableForTurn(), false);
    assert.equal(s.record.failures[0]!.why, RELAY_STOPPED);
});

test("with the turn lifecycle every turn starts the server; attaches outside the agent's run don't count", async () => {
    const { s } = state("turn");
    await s.onAttach(false, "no relay");
    assert.equal(await s.availableForTurn(), true);
    assert.equal(s.record.turnsWithoutServer, 0);
    s.active = false;
    await s.onAttach(false, "grading's session");
    assert.equal(s.record.failures.length, 1);
});
