/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Writes a git-style patch that adds files to a task's starting project, for `startingPatches`: e.g. a spec the
// prompt points at.
//   node scripts/make-add-patch.mjs <out.patch> <source file>=<path in the project> [...]
// e.g. node scripts/make-add-patch.mjs tasks/skills-v5/starts/screening-playbook-spec.patch \
//        tasks/skills-v5/specs/screening-playbook.md=spec/screening-playbook.md
import { readFileSync, writeFileSync } from "node:fs";

const [out, ...pairs] = process.argv.slice(2);
if (!out || pairs.length === 0 || pairs.some((p) => !p.includes("="))) {
    console.error("usage: node scripts/make-add-patch.mjs <out.patch> <source file>=<path in the project> [...]");
    process.exit(2);
}
let patch = "";
for (const pair of pairs) {
    const [source, target] = pair.split("=");
    const text = readFileSync(source, "utf8");
    const lines = text.split("\n");
    if (lines.at(-1) === "") {
        lines.pop();
    }
    patch += `diff --git a/${target} b/${target}\nnew file mode 100644\n--- /dev/null\n+++ b/${target}\n`;
    patch += `@@ -0,0 +1,${lines.length} @@\n` + lines.map((l) => `+${l}`).join("\n") + "\n";
    if (!text.endsWith("\n")) {
        patch += "\\ No newline at end of file\n";
    }
}
writeFileSync(out, patch);
console.log(`wrote ${out}`);
