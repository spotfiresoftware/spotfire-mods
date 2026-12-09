/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Counts, for each trial of an experiment, the agent's files that add a visualization (`Visuals.AddNew`, text areas
// left out: they have no marking) without giving it a marking: neither assigning `Data.MarkingReference` nor calling
// `AutoConfigure()`, which sets the analysis's default marking (checked in Spotfire, 9 Dec 2026). A chart without a
// marking can't be selected in. Reads final-files/src of each trial without comments, leaving out tests and the
// harness's graders. A file-level check: a visual added in one file and configured in another counts by its file.
//   node scripts/check-marking.mjs runs/claude-v6.8-20261209
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = process.argv[2];
if (!root || !existsSync(root)) {
    console.error("usage: node scripts/check-marking.mjs <runs/experiment folder>");
    process.exit(2);
}
const dirs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((d) => statSync(path.join(dir, d)).isDirectory()) : []);
function* files(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) {
            if (e.name !== "mods-eval-graders") yield* files(p);
        } else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") && e.name !== "env.d.ts") {
            yield p;
        }
    }
}
let adding = 0;
let allMarked = 0;
for (const variant of dirs(root).filter((d) => !["inputs", "report"].includes(d))) {
    for (const task of dirs(path.join(root, variant))) {
        for (const trial of dirs(path.join(root, variant, task))) {
            const src = path.join(root, variant, task, trial, "final-files", "src");
            if (!existsSync(src)) continue;
            const adders = [];
            const missing = [];
            for (const f of files(src)) {
                const text = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
                const added = [...text.matchAll(/Visuals\.AddNew\s*\(\s*([\w.]+)/g)].map((m) => m[1]);
                if (added.every((t) => /TextArea$/.test(t))) continue;
                adders.push(path.basename(f));
                if (!/MarkingReference\s*=(?!=)|\.AutoConfigure\s*\(\s*\)/.test(text)) missing.push(path.basename(f));
            }
            if (adders.length === 0) continue;
            adding++;
            if (missing.length === 0) allMarked++;
            console.log(`${variant} ${task} ${trial}: adds visuals in ${adders.length} file(s); without a marking: ${missing.join(", ") || "-"}`);
        }
    }
}
console.log(`trials that add visuals: ${adding}; every such script sets a marking: ${allMarked}`);
