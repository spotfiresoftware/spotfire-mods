/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { exists } from "../src/fsUtil.js";
import { listFiles } from "../src/fsUtil.js";
import {
    applySdkKnowledge,
    applyVariant,
    copySnapshot,
    fingerprintWorkspace,
    hashSnapshot,
    isKnowledgePath,
    missingScriptFiles,
    rewriteMcpConfigs,
    saveFinalFiles
} from "../src/workspace.js";
import { tempDir } from "./helpers.js";

async function write(root: string, files: Record<string, string>): Promise<void> {
    for (const [rel, content] of Object.entries(files)) {
        await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
        await writeFile(path.join(root, rel), content);
    }
}

test("saveFinalFiles keeps added and changed sources and the manifest, not generated, deleted or binary files", async () => {
    const dir = await tempDir();
    const ws = path.join(dir, "ws");
    await write(ws, {
        "mod-manifest.json": "{}",
        "src/new.ts": "new",
        "src/renamed.ts": "renamed",
        "env.d.ts": "generated",
        "build/actions/new.js": "built",
        "icon.bin": "a\0b"
    });
    const dest = path.join(dir, "final");
    const copied = await saveFinalFiles(
        ws,
        ["A\tsrc/new.ts", "R087\tsrc/old.ts\tsrc/renamed.ts", "D\tsrc/gone.ts", "M\tenv.d.ts", "A\tbuild/actions/new.js", "A\ticon.bin"],
        dest
    );
    assert.deepEqual(copied, ["mod-manifest.json", "src/new.ts", "src/renamed.ts"]);
    assert.deepEqual(await listFiles(dest), ["mod-manifest.json", "src/new.ts", "src/renamed.ts"]);
    assert.equal(await readFile(path.join(dest, "src", "renamed.ts"), "utf8"), "renamed");
});

test("a variant replaces each included path wholesale, so removed docs are gone", async () => {
    const dir = await tempDir();
    const snapshot = path.join(dir, "snapshot");
    const variant = path.join(dir, "variant");
    const ws = path.join(dir, "ws");
    await write(snapshot, {
        "AGENTS.md": "old agents",
        "docs/a.md": "a",
        "docs/removed.md": "gone",
        "src/x.ts": "x",
        "node_modules/m/index.js": "skip me"
    });
    await write(variant, { "AGENTS.md": "new agents", "docs/a.md": "a2", "docs/new.md": "new", "src/ignored.ts": "" });

    await copySnapshot(snapshot, ws);
    assert.equal(await exists(path.join(ws, "node_modules")), false);
    const applied = await applyVariant({ name: "v", dir: variant, include: ["docs", "AGENTS.md"] }, ws);

    assert.deepEqual(applied, ["docs", "AGENTS.md"]);
    assert.equal(await readFile(path.join(ws, "AGENTS.md"), "utf8"), "new agents");
    assert.equal(await readFile(path.join(ws, "docs/a.md"), "utf8"), "a2");
    assert.equal(await exists(path.join(ws, "docs/removed.md")), false);
    assert.equal(await exists(path.join(ws, "src/ignored.ts")), false, "src was not included");
    assert.equal(await exists(path.join(ws, "src/x.ts")), true);
});

test("a variant without include applies every top-level entry, and a missing include is an error", async () => {
    const dir = await tempDir();
    const variant = path.join(dir, "variant");
    const ws = path.join(dir, "ws");
    await write(variant, { "CLAUDE.md": "c" });
    await mkdir(ws);
    assert.deepEqual(await applyVariant({ name: "v", dir: variant }, ws), ["CLAUDE.md"]);
    await assert.rejects(applyVariant({ name: "v", dir: variant, include: ["docs"] }, ws), /does not exist/);
});

test("a variant can remove files of the project, after applying what it includes", async () => {
    const dir = await tempDir();
    const variant = path.join(dir, "variant");
    const ws = path.join(dir, "ws");
    await write(variant, { "README.md": "about the variant" });
    await write(ws, { "AGENTS.md": "a", "CLAUDE.md": "@AGENTS.md", "docs/x.md": "x", "README.md": "r", "src/s.ts": "s" });
    const applied = await applyVariant({ name: "minimal", dir: variant, include: [], remove: ["AGENTS.md", "CLAUDE.md", "docs", "gone"] }, ws);
    assert.deepEqual(applied, []);
    assert.deepEqual((await listFiles(ws)).sort(), ["README.md", "src/s.ts"]);
    assert.equal(await readFile(path.join(ws, "README.md"), "utf8"), "r");
    assert.deepEqual(Object.keys((await fingerprintWorkspace(ws)).files), []);
});

test("missingScriptFiles follows npm run to the files a script runs with node", async () => {
    const dir = await tempDir();
    await write(dir, { "tools/ok.mjs": "" });
    const scripts = {
        postinstall: "npm run api-index && node tools/ok.mjs",
        "api-index": 'node "docs/spotfire-api/generate-index.mjs"',
        loop: "npm run loop"
    };
    assert.deepEqual(await missingScriptFiles(scripts, "postinstall", dir), ["docs/spotfire-api/generate-index.mjs"]);
    await write(dir, { "docs/spotfire-api/generate-index.mjs": "" });
    assert.deepEqual(await missingScriptFiles(scripts, "postinstall", dir), []);
    assert.deepEqual(await missingScriptFiles(scripts, "loop", dir), []);
    assert.deepEqual(await missingScriptFiles(scripts, "nope", dir), []);
});

test("the fingerprint covers agent-visible files only and changes with them", async () => {
    const dir = await tempDir();
    await write(dir, { "AGENTS.md": "a", "docs/x.md": "x", "docs/y.md": "y", "src/z.ts": "z", ".vscode/mcp.json": "{}" });
    const before = await fingerprintWorkspace(dir);
    assert.deepEqual(Object.keys(before.files).sort(), [".vscode/mcp.json", "AGENTS.md", "docs/x.md", "docs/y.md"]);

    await writeFile(path.join(dir, "docs/y.md"), "y2");
    await writeFile(path.join(dir, "src/z.ts"), "z2");
    const after = await fingerprintWorkspace(dir);
    const changed = Object.keys(after.files).filter((k) => after.files[k] !== before.files[k]);
    assert.deepEqual(changed, ["docs/y.md"]);
    assert.notEqual(after.aggregate, before.aggregate);
});

test("the snapshot hash ignores generated and installed files but not sources", async () => {
    const dir = await tempDir();
    await write(dir, { "src/a.ts": "a", "package-lock.json": "{}", "docs/x.md": "x" });
    const before = await hashSnapshot(dir);
    await write(dir, {
        "node_modules/m/i.js": "",
        "vendor/p.tgz": "",
        "build/a.js": "",
        "env.d.ts": "",
        "docs/spotfire-api/index/README.md": ""
    });
    assert.equal(await hashSnapshot(dir), before);
    await writeFile(path.join(dir, "src/a.ts"), "a2");
    assert.notEqual(await hashSnapshot(dir), before);
});

test("MCP configs are pointed at the proxy without the authorization header", async () => {
    const dir = await tempDir();
    await write(dir, {
        ".vscode/mcp.json": JSON.stringify({
            inputs: [],
            servers: {
                spotfire: {
                    type: "http",
                    url: "http://127.0.0.1:9333/mcp",
                    headers: { Authorization: "Bearer ${input:spotfire-developer-token}" }
                },
                other: { type: "http", url: "http://example.invalid/mcp" }
            }
        })
    });
    const rewritten = await rewriteMcpConfigs(dir, "http://127.0.0.1:9333/mcp", "http://127.0.0.1:9334/mcp");
    assert.deepEqual(rewritten, [".vscode/mcp.json"]);
    const config = JSON.parse(await readFile(path.join(dir, ".vscode/mcp.json"), "utf8"));
    assert.equal(config.servers.spotfire.url, "http://127.0.0.1:9334/mcp");
    assert.deepEqual(config.servers.spotfire.headers, {});
    assert.equal(config.servers.other.url, "http://example.invalid/mcp");
});

test("a stdio spotfire server (the relay's attach adapter) is left as it is", async () => {
    const dir = await tempDir();
    const stdio = {
        mcpServers: {
            spotfire: { type: "stdio", command: "node", args: ["node_modules/@spotfire/mods-dev-server/mcp.js", "--attach"] }
        }
    };
    await write(dir, { ".mcp.json": JSON.stringify(stdio) });
    assert.deepEqual(await rewriteMcpConfigs(dir, "http://127.0.0.1:9333/mcp", "http://127.0.0.1:9334/mcp"), []);
    assert.deepEqual(JSON.parse(await readFile(path.join(dir, ".mcp.json"), "utf8")), stdio);
});

test("sdkKnowledge goes into the installed mods SDK, with the API index its generator writes, and counts as knowledge", async () => {
    const variant = await tempDir();
    const ws = await tempDir();
    await write(variant, {
        "docs/guides/a.md": "# A",
        // The generator writes next to itself, as the SDK's would.
        "docs/spotfire-api/generate-index.mjs":
            'import { mkdirSync, writeFileSync } from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";' +
            'const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "index"); mkdirSync(out, { recursive: true });' +
            'writeFileSync(path.join(out, "README.md"), "index");'
    });
    await write(ws, { "node_modules/@spotfire/mods-sdk/package.json": "{}" });
    assert.equal(await applySdkKnowledge({ name: "v", dir: variant }, ws, process.env), null, "no sdkKnowledge, nothing done");
    assert.equal(await applySdkKnowledge({ name: "v", dir: variant, sdkKnowledge: "docs" }, ws, process.env), 3);
    const kb = path.join(ws, "node_modules", "@spotfire", "mods-sdk", "knowledge");
    assert.equal(await readFile(path.join(kb, "guides", "a.md"), "utf8"), "# A");
    assert.equal(await readFile(path.join(kb, "spotfire-api", "index", "README.md"), "utf8"), "index");
    assert.equal(isKnowledgePath("node_modules/@spotfire/mods-sdk/knowledge/guides/a.md"), true);
    assert.equal(isKnowledgePath("node_modules/@spotfire/mods-api/action-mods/api.d.ts"), false);
    const fp = await fingerprintWorkspace(ws);
    assert.ok(Object.keys(fp.files).includes("node_modules/@spotfire/mods-sdk/knowledge/guides/a.md"));
});