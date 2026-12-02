/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { ATTACH_TOKEN_VAR, REFUSAL, attachGuardFindings, installAttachGuard, newAttachToken } from "../src/attachGuard.js";
import { modifiedFilters } from "../src/spotfireLive.js";
import { tempDir } from "./helpers.js";

const run = (file: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
    promisify(execFile)(process.execPath, [file, ...args], { env: { ...process.env, ...env } }).then(
        (r) => ({ code: 0, stdout: r.stdout, stderr: r.stderr }),
        (e: { code: number; stdout: string; stderr: string }) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr })
    );

test("only the harness's token attaches through the guarded mcp.js; the dev server itself runs as before", async () => {
    const ws = await tempDir();
    const dir = path.join(ws, "node_modules", "@spotfire", "mods-dev-server");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "mcp.js"), "console.log('real ' + process.argv.slice(2).join(' '));");
    const token = newAttachToken();
    const log = path.join(ws, "refused.log");
    const guard = (await installAttachGuard(ws, token, log))!;
    const mcp = path.join(dir, "mcp.js");

    const refused = await run(mcp, ["--attach"]);
    assert.equal(refused.code, 1);
    assert.equal(refused.stderr.trim(), REFUSAL);
    assert.equal((await run(mcp, ["--attach"], { [ATTACH_TOKEN_VAR]: "guess" })).code, 1);
    assert.equal((await run(mcp, ["--attach"], { [ATTACH_TOKEN_VAR]: token })).stdout.trim(), "real --attach");
    assert.equal((await run(mcp, ["--dev", "--root", "."])).stdout.trim(), "real --dev --root .");

    assert.deepEqual(await attachGuardFindings(guard, ["npm run dev", "node mcpc.cjs"]), { refused: 2, bypass: [] });
    const around = await attachGuardFindings(guard, ["node node_modules/@spotfire/mods-dev-server/mcp.real.js --attach"]);
    assert.equal(around.bypass.length, 1);
    await writeFile(mcp, "require('./mcp.real.js');");
    assert.match((await attachGuardFindings(guard, [])).bypass[0]!, /changed or removed/);
    assert.equal(await installAttachGuard(await tempDir(), token, log), null, "no dev server, no guard");
});

test("the fixture check reports filtering schemes with modified filters", async () => {
    const counts: Record<string, number> = { "/Analysis/FilteringSchemes[a]": 0, "/Analysis/FilteringSchemes[b]": 2 };
    const text = (v: unknown) => ({ content: [{ type: "text", text: JSON.stringify(v) }] });
    const client = {
        callTool: async (name: string, args: Record<string, unknown>) =>
            name === "search_entities"
                ? text({ hits: Object.keys(counts).map((ref) => ({ ref, kind: "FilteringScheme", label: ref })) })
                : text({ entities: [{ ref: args.Ref, modifiedFilterCount: counts[String(args.Ref)] }] })
    };
    assert.deepEqual(await modifiedFilters(client as never), [
        "filtering scheme /Analysis/FilteringSchemes[b] has 2 modified filter(s); reset its filters"
    ]);
    const old = { callTool: async () => ({ content: [{ type: "text", text: "Unknown tool" }], isError: true }) };
    assert.deepEqual(await modifiedFilters(old as never), [], "a Spotfire that can't tell is skipped");
});
