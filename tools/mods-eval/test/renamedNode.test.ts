/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { RENAMED_NODE_ENV, RENAMED_NODE_FILE, renamedNodeTarget } from "../src/renamedNode.js";

test("the harness re-runs under a renamed node only on Windows, from node.exe, and only once", () => {
    const bin = path.join("C:\\x", "bin");
    assert.equal(renamedNodeTarget("C:\\Program Files\\nodejs\\node.exe", "win32", {}, bin), path.join(bin, RENAMED_NODE_FILE));
    assert.equal(renamedNodeTarget("C:\\Program Files\\nodejs\\NODE.EXE", "win32", {}, bin), path.join(bin, RENAMED_NODE_FILE));
    assert.equal(renamedNodeTarget("C:\\x\\bin\\mods-eval-node.exe", "win32", {}, bin), null);
    assert.equal(renamedNodeTarget("C:\\Program Files\\nodejs\\node.exe", "win32", { [RENAMED_NODE_ENV]: "1" }, bin), null);
    assert.equal(renamedNodeTarget("/usr/bin/node", "linux", {}, bin), null);
});
