/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { notFixtureAnalysis } from "../src/spotfireLive.js";

test("runs only in an empty analysis or one with just the fixture's tables", () => {
    const fixture = ["Sales", "Targets"];
    assert.equal(notFixtureAnalysis({}, fixture), null);
    assert.equal(notFixtureAnalysis({ Sales: "/Data/Tables[a]" }, fixture), null);
    assert.equal(notFixtureAnalysis({ Sales: "a", Targets: "b" }, fixture), null);
    assert.equal(
        notFixtureAnalysis({ runs: "/Data/Tables[c]", checks: "/Data/Tables[d]" }, fixture),
        "the open analysis has data tables besides Sales and Targets (runs, checks): it is not the fixture analysis. " +
            "Open the fixture analysis, or a new empty one and the harness adds the fixture tables."
    );
    // Fixture tables added to someone's analysis by mistake don't make it the fixture analysis.
    assert.match(notFixtureAnalysis({ Sales: "a", Targets: "b", runs: "c" }, fixture)!, /besides Sales and Targets \(runs\)/);
});
