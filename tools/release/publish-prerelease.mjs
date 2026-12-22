/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Publishes a preview of @spotfire/mods-api, mods-dev-server and mods-sdk on npm, under the `preview` dist-tag:
// each as this branch's version with `-preview.<N>`, the same N for all three (e.g. mods-sdk 1.4.0-preview.1).
//   node tools/release/publish-prerelease.mjs 1             # dry run: checks, tests, and what each package contains
//   node tools/release/publish-prerelease.mjs 1 --publish   # publishes; npm asks for the second factor
// It builds the SDK, runs the SDK's and the development server's tests, and publishes in the order api, dev-server,
// sdk, so the SDK, whose `new` installs the other two, comes last. The package.json files get their versions back
// afterwards. Versions on npm can't be reused, and unpublishing is only allowed within 72 hours: run the dry run first,
// and check the files it lists.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const tools = path.resolve(here, "..");
const repo = path.resolve(tools, "..");
const TAG = "preview";
const PACKAGES = ["mods-api", "mods-dev-server", "mods-sdk"];
// The public registry, also for the @spotfire scope, which a developer's npm config may point at an internal one.
const REGISTRY = "https://registry.npmjs.org/";
const TO_NPM = `--registry=${REGISTRY} --@spotfire:registry=${REGISTRY}`;

const args = process.argv.slice(2);
const publish = args.includes("--publish");
const n = args.find((arg) => !arg.startsWith("--"));
if (!n || !/^(0|[1-9][0-9]*)$/.test(n) || args.some((arg) => arg.startsWith("--") && arg !== "--publish")) {
    console.error("Usage: node tools/release/publish-prerelease.mjs <N> [--publish]   (N: the preview number, e.g. 1)");
    process.exit(2);
}

/** Runs a command and returns what it printed; its progress output goes to the console. */
const run = (command, cwd = repo) => execSync(command, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
/** A problem that stops a publish, and is a warning in a dry run. */
const problem = (message) => {
    if (publish) throw new Error(message);
    console.warn(`Warning (an error with --publish): ${message}`);
};

const packages = PACKAGES.map((pkg) => {
    const dir = path.join(tools, pkg);
    const manifest = path.join(dir, "package.json");
    const original = readFileSync(manifest, "utf8");
    const json = JSON.parse(original);
    if (!/^\d+\.\d+\.\d+$/.test(json.version)) {
        throw new Error(`${json.name} is at ${json.version}; a preview needs a plain X.Y.Z version to add -${TAG}.${n} to`);
    }
    return { pkg, dir, manifest, original, json, name: json.name, version: `${json.version}-${TAG}.${n}` };
});
const sdk = packages.find((p) => p.pkg === "mods-sdk");
const api = packages.find((p) => p.pkg === "mods-api");

// What's published is what's committed and pushed, so its gitHead can be found later.
if (run(`git status --porcelain -- ${PACKAGES.map((pkg) => `tools/${pkg}`).join(" ")}`).trim()) {
    problem("tools/mods-api, mods-dev-server or mods-sdk has uncommitted changes");
}
if (!run("git branch -r --contains HEAD").trim()) {
    problem("HEAD isn't on any remote branch; push it first");
}

// A prerelease SDK only matches a peer range with a prerelease of its own X.Y.Z, such as >=1.4.0-0.
const peer = api.json.peerDependencies?.["@spotfire/mods-sdk"] ?? "";
const sdkBase = sdk.json.version;
if (!peer.split("||").some((part) => part.trim() === `>=${sdkBase}-0`)) {
    throw new Error(
        `mods-api's peer on @spotfire/mods-sdk is "${peer}", which npm won't match with ${sdk.version}: add "|| >=${sdkBase}-0"`
    );
}

// Versions on npm can't be reused.
for (const p of packages) {
    let published;
    try {
        published = execSync(`npm view "${p.name}@${p.version}" version ${TO_NPM}`, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    } catch (e) {
        if (!/E404/.test(String(e.stderr))) {
            problem(`couldn't check whether ${p.name}@${p.version} is on npm: ${String(e.stderr).split("\n")[0]}`);
        }
        continue;
    }
    if (published) throw new Error(`${p.name}@${p.version} is already on npm; use another N`);
}

console.log(run("npm run build", sdk.dir));
console.log(run("npm test", sdk.dir));
console.log(run("npm test", path.join(tools, "mods-dev-server")));

const done = [];
try {
    for (const p of packages) {
        try {
            run(`npm pkg set "version=${p.version}"`, p.dir);
            // Built and tested above: --ignore-scripts skips the SDK's prepack, which would do both again.
            const command = `npm publish --tag ${TAG} --access public --ignore-scripts ${TO_NPM}${publish ? "" : " --dry-run"}`;
            console.log(`\n${p.name}@${p.version}: ${command}`);
            execSync(command, { cwd: p.dir, stdio: "inherit" });
            done.push(`${p.name}@${p.version}`);
        } finally {
            writeFileSync(p.manifest, p.original);
        }
    }
} catch (e) {
    if (publish && done.length) {
        console.error(`\nStopped after publishing ${done.join(", ")}. Publish the rest with the same N before telling anyone:`);
        console.error("a half-published set breaks `new` for whoever installs in between.");
    }
    throw e;
}

if (publish) {
    console.log(`\nPublished under "${TAG}": ${done.join(", ")}`);
    console.log(`Check: npm dist-tag ls @spotfire/mods-sdk ${TO_NPM} (and mods-api, mods-dev-server)`);
    console.log(`Then, in an empty folder: npx ${TO_NPM} @spotfire/mods-sdk@${sdk.version} new ai-plugin --out-dir p`);
    console.log("  cd p && npm install && npm run build && npm run dev");
} else {
    console.log(`\nDry run done: nothing was published. Publish with: node tools/release/publish-prerelease.mjs ${n} --publish`);
}
