/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { classifyStop, MAX_USER_TURNS, OTHER_REPLY, PAIR_REPLY, RESTART_REPLY, SimulatedUser } from "../src/simulatedUser.js";
import { tempDir } from "./helpers.js";

test("the reason the agent ended its turn is read from the end of its message", () => {
    assert.equal(
        classifyStop("I started `npm run dev`. Please pair the URL it printed in Spotfire's Mods development panel."),
        "pair"
    );
    assert.equal(
        classifyStop("The connect_mod tool is missing. Could you restart the spotfire MCP server? It started before npm run dev."),
        "restart"
    );
    assert.equal(
        classifyStop("Once you've paired the URL in Spotfire, please also restart the spotfire MCP server."),
        "pair+restart"
    );
    assert.equal(classifyStop("Which table holds the assets?"), "other");
    assert.equal(classifyStop("Done. describe-table: L1 passed, L2–3 passed."), "done");
    assert.equal(classifyStop("All levels passed. Let me know if you'd like any changes."), "done");
});

test("the simulated user pairs when asked, restarts when asked, and stops after the last allowed turn", async () => {
    const dir = await tempDir();
    {
        let restarts = 0;
        const user = new SimulatedUser({
            // As spotfire-cli pair-relay: only the key beef pairs.
            pair: async (url) => {
                if (!url.endsWith("#key=beef")) {
                    throw new Error("Spotfire did not pair with the relay: The pairing URL has expired.");
                }
            },
            restart: async () => {
                restarts++;
            },
            elapsed: () => 1000
        });
        const askPair = "I started npm run dev in the background. Please pair the URL it printed in Spotfire.";

        assert.equal(await user.onTurnEnd(askPair), OTHER_REPLY, "nothing printed a pairing URL yet");
        assert.match(user.record.turns[0]!.outcome, /no pairing URL/);

        const output = path.join(dir, "b1.output");
        await writeFile(output, "Serving\nConnect Spotfire to http://127.0.0.1:5555/#key=aaaa\n");
        user.addBackgroundOutput(output);
        assert.match((await user.onTurnEnd(askPair))!, /did not pair: The pairing URL has expired/);

        await writeFile(output, "Connect Spotfire to http://127.0.0.1:5555/#key=aaaa\nConnect Spotfire to http://127.0.0.1:5555/#key=beef\n");
        assert.equal(await user.onTurnEnd(askPair), PAIR_REPLY);
        assert.equal(user.record.pairedServerUrl, "http://127.0.0.1:5555/");
        assert.equal(user.record.pairedAtMs, 1000);

        assert.equal(await user.onTurnEnd("connect_mod is missing. Could you restart the spotfire MCP server?"), RESTART_REPLY);
        assert.equal(restarts, 1);
        assert.equal(await user.onTurnEnd("Done: all levels passed."), null);
        assert.equal(user.record.capHit, false);

        assert.equal(await user.onTurnEnd("Which column should I use?"), OTHER_REPLY);
        assert.equal(user.record.turns.length, MAX_USER_TURNS);
        assert.equal(await user.onTurnEnd("Which column should I use?"), null, "no turns left");
        assert.equal(user.record.capHit, true);
        assert.deepEqual(
            user.record.turns.map((t) => t.reason),
            ["pair", "pair", "pair", "restart", "other"]
        );
    }
});
