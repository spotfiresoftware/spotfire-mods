/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { SpotfireCli } from "../src/spotfireCli.js";
import { notFixtureAnalysis } from "../src/spotfireLive.js";
import { tempDir } from "./helpers.js";

test("runs only in an analysis without tables besides the fixture's", () => {
    const fixture = ["Sales", "Targets"];
    assert.equal(notFixtureAnalysis({}, fixture), null);
    assert.equal(notFixtureAnalysis({ Sales: "/Data/Tables[a]" }, fixture), null);
    assert.equal(notFixtureAnalysis({ Sales: "a", Targets: "b" }, fixture), null);
    assert.equal(
        notFixtureAnalysis({ runs: "/Data/Tables[c]", checks: "/Data/Tables[d]" }, fixture),
        "the open analysis has data tables besides Sales and Targets (runs, checks): it is not the fixture analysis. " +
            "Open the fixture analysis."
    );
    // Fixture tables added to someone's analysis by mistake don't make it the fixture analysis.
    assert.match(notFixtureAnalysis({ Sales: "a", Targets: "b", runs: "c" }, fixture)!, /besides Sales and Targets \(runs\)/);
});

test("with a client picked (SPOTFIRE_PID), every spotfire-cli command but status names it with --pid", async () => {
    // node and a script stand in for spotfire-cli: it prints the arguments it got after the script.
    const script = path.join(await tempDir(), "args.cjs");
    await writeFile(script, "console.log(JSON.stringify(process.argv.slice(2)))");
    const cli = new SpotfireCli(process.execPath, 30_000, "39484");
    const result = await cli.run([script, "call", "overview"]);
    assert.deepEqual(JSON.parse(result.stdout), ["call", "overview", "--pid", "39484"]);
});