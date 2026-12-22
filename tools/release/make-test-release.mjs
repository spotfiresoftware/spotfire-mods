/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Builds a test release: packs @spotfire/mods-sdk, mods-api and mods-dev-server from this repository into
// tools/release/out/mods-coding-agent-<label>/ with the installers, the TESTING files and CHANGELOG.md, and zips it.
//   node tools/release/make-test-release.mjs test.25
// Each package is packed as a prerelease of this branch's version with the label, e.g. mods-sdk 1.4.0-test.25, so a
// project upgraded to the next test release installs its packages rather than npm's cached copies, and the SDK says
// which build it is. The label is a word, a dot and a number: `test.10` sorts after `test.9`, `test10` before `test9`.
// Not `preview`: those versions are published on npm, and a tarball of the same version would clash in npm's cache.
import { execSync, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const tools = path.resolve(here, "..");
const label = process.argv[2];
if (!label || !/^[a-z]+\.[0-9]+$/.test(label) || label.startsWith("preview.")) {
    console.error("Usage: node tools/release/make-test-release.mjs <label>   (such as test.25; not preview.N)");
    process.exit(2);
}
const name = `mods-coding-agent-${label}`;
const out = path.join(here, "out", name);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

/** Runs an npm command in a folder and returns what it printed; its progress output goes to the console. */
const npm = (args, cwd) => execSync(`npm ${args}`, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

console.log(npm("run build", path.join(tools, "mods-sdk")));
for (const pkg of ["mods-sdk", "mods-api", "mods-dev-server"]) {
    const dir = path.join(tools, pkg);
    const manifest = path.join(dir, "package.json");
    const original = readFileSync(manifest, "utf8");
    const { version } = JSON.parse(original);
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
        throw new Error(`${pkg} is at ${version}; a test release needs a plain X.Y.Z version to add ${label} to`);
    }
    let file;
    try {
        npm(`pkg set "version=${version}-${label}"`, dir);
        // Only the packed SDK is marked: `new` and `coding-agent add|update` then vendor the release's tarballs.
        if (pkg === "mods-sdk") npm(`pkg set "spotfireModsTestRelease=${label}"`, dir);
        file = JSON.parse(npm(`pack --ignore-scripts --json --pack-destination "${out}"`, dir))[0].filename;
    } finally {
        writeFileSync(manifest, original);
    }
    console.log(`packed ${file}`);
}
for (const f of ["install.ps1", "install.sh", "TESTING.md", "TESTING-multi-mod.md", "CHANGELOG.md"]) {
    copyFileSync(path.join(here, f), path.join(out, f));
}

// The files go at the root of the zip. Windows' own tar (bsdtar, not Git Bash's GNU tar) and macOS's tar write zip
// files; elsewhere, zip.
const zip = path.join(here, "out", `${name}.zip`);
rmSync(zip, { force: true });
const files = readdirSync(out);
if (process.platform === "win32") {
    execFileSync(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-a", "-c", "-f", zip, "-C", out, ...files]);
} else if (process.platform === "darwin") {
    execFileSync("tar", ["-a", "-c", "-f", zip, "-C", out, ...files]);
} else {
    execFileSync("zip", ["-q", "-r", zip, ...files], { cwd: out });
}
if (!existsSync(zip)) throw new Error(`no ${zip}`);
console.log(`Release: ${out}`);
console.log(`Zip:     ${zip}`);
