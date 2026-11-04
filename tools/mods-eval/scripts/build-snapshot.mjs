/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Rebuilds snapshots/starter from this repository, without any private registry:
//   npm run snapshot                  regenerate the project from the mods-sdk ai-plugin template and the local
//                                     mods-sdk, mods-api and mods-dev-server packages; keep package-lock.json
//   npm run snapshot -- --update-lock resolve the public dependencies again instead of keeping package-lock.json
// Only package-lock.json is committed: it pins the public dependencies. Everything else is generated.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const harness = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tools = path.resolve(harness, "..");
const snapshot = path.join(harness, "snapshots", "starter");
const vendor = path.join(snapshot, "vendor");
const lockPath = path.join(snapshot, "package-lock.json");
const packages = [
    { dir: "mods-sdk", name: "@spotfire/mods-sdk" },
    { dir: "mods-api", name: "@spotfire/mods-api" },
    { dir: "mods-dev-server", name: "@spotfire/mods-dev-server" }
];
const updateLock = process.argv.includes("--update-lock");

function run(command, cwd) {
    console.log(`> ${command}   (in ${path.relative(harness, cwd) || "."})`);
    const r = spawnSync(command, { cwd, shell: true, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (r.status !== 0) {
        process.stdout.write(r.stdout ?? "");
        throw new Error(`failed (exit ${r.status}): ${command}`);
    }
    return r.stdout;
}

const sdk = path.join(tools, "mods-sdk");
if (!existsSync(path.join(sdk, "node_modules"))) {
    run("npm ci --no-audit --no-fund", sdk);
}
run("npm run build", sdk);

const savedLock = !updateLock && existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, "utf8")) : null;
rmSync(snapshot, { recursive: true, force: true });
mkdirSync(path.dirname(snapshot), { recursive: true });
run(`node "${path.join(sdk, "dist", "index.js")}" new ai-plugin -o "${snapshot}" --quiet`, harness);

mkdirSync(vendor, { recursive: true });
const pkgPath = path.join(snapshot, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
for (const p of packages) {
    // --ignore-scripts: mods-sdk's prepack runs its test suite; the build above is what gets packed.
    const out = run(`npm pack --ignore-scripts --json --pack-destination "${vendor}"`, path.join(tools, p.dir));
    const [{ filename }] = JSON.parse(out);
    pkg.devDependencies[p.name] = `file:vendor/${filename}`;
}
writeFileSync(pkgPath, JSON.stringify(pkg, null, 4) + "\n");

if (savedLock) {
    // Recomputed by npm install, so a changed local package gets a new checksum and the harness a new cache key.
    for (const entry of Object.values(savedLock.packages ?? {})) {
        if (typeof entry.resolved === "string" && entry.resolved.startsWith("file:vendor/")) {
            delete entry.integrity;
        }
    }
    writeFileSync(lockPath, JSON.stringify(savedLock, null, 4) + "\n");
}
run("npm install --no-audit --no-fund", snapshot);

// Generated per workspace by the harness; keep the snapshot as a fresh project.
for (const generated of ["build", "env.d.ts", path.join("docs", "spotfire-api", "index")]) {
    rmSync(path.join(snapshot, generated), { recursive: true, force: true });
}
console.log(`\nSnapshot ready: ${snapshot}`);
