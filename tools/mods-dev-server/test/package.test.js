/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

describe("package", () => {
    it("lists every local module the published files require", () => {
        const root = path.resolve(__dirname, "..");
        const { files } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
        for (const file of files.filter(f => f.endsWith(".js"))) {
            const source = fs.readFileSync(path.join(root, file), "utf8");
            for (const [, name] of source.matchAll(/require\("\.\/([^"]+)"\)/g)) {
                const required = path.extname(name) ? name : `${name}.js`;
                if (required !== "package.json") {
                    assert.ok(files.includes(required), `${file} requires ./${name}, which package.json "files" leaves out`);
                }
            }
        }
    });
});
