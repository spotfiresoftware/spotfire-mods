// Checks an experiment against decision criteria set before the run: a candidate variant against a baseline, from the
// report's CSV tables (run `mods-eval report` first).
//   node scripts/analyze-experiment.mjs runs/<experiment> --baseline <variant> --candidate <variant>
//       [--cost-drop 0.15] [--task-loss 1] [--api-drop 0.5] [--listing-drop 0.5] [--seed 1]
// Prints a Markdown summary: per task passes, mean cost, API lookups and wrong API names, knowledge listings; the pooled
// cost ratio (geometric mean of the per-task ratios of mean cost) with a bootstrap 95% interval (runs resampled within
// each task and variant); and each criterion as met or not.
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        baseline: { type: "string" },
        candidate: { type: "string" },
        "cost-drop": { type: "string", default: "0.15" },
        "task-loss": { type: "string", default: "1" },
        "api-drop": { type: "string", default: "0.5" },
        "listing-drop": { type: "string", default: "0.5" },
        samples: { type: "string", default: "2000" },
        seed: { type: "string", default: "1" }
    }
});
const [dir] = positionals;
if (!dir || !values.baseline || !values.candidate) {
    console.error("usage: analyze-experiment.mjs <experiment-dir> --baseline <variant> --candidate <variant>");
    process.exit(2);
}

/** Parses the report's CSV (UTF-8 with BOM, CRLF, quoted fields). */
export function readCsv(file) {
    const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    const rows = [];
    let field = "";
    let row = [];
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') {
                field += '"';
                i++;
            } else if (c === '"') {
                quoted = false;
            } else {
                field += c;
            }
        } else if (c === '"') {
            quoted = true;
        } else if (c === ",") {
            row.push(field);
            field = "";
        } else if (c === "\n" || c === "\r") {
            if (c === "\r" && text[i + 1] === "\n") i++;
            row.push(field);
            field = "";
            if (row.length > 1 || row[0] !== "") rows.push(row);
            row = [];
        } else {
            field += c;
        }
    }
    if (field !== "" || row.length) {
        row.push(field);
        rows.push(row);
    }
    const [header, ...data] = rows;
    return data.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

const report = path.join(dir, "report");
const runs = readCsv(path.join(report, "runs.csv"));
const reads = readCsv(path.join(report, "knowledge-reads.csv"));
const num = (v) => (v === "" || v === undefined ? null : Number(v));
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

let seed = Number(values.seed);
const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
};

const B = values.baseline;
const C = values.candidate;
const tasks = [...new Set(runs.filter((r) => r.variant === B || r.variant === C).map((r) => r.task))].sort();
const of = (variant, task) => runs.filter((r) => r.variant === variant && r.task === task);
const readmeReads = (variant, task) =>
    reads.filter((r) => r.variant === variant && r.task === task && r.file === "docs/design-patterns/README.md").length;

const rows = tasks.map((task) => {
    const b = of(B, task);
    const c = of(C, task);
    const stat = (rs, variant) => ({
        n: rs.length,
        passes: rs.filter((r) => r.passed === "true").length,
        cost: rs.map((r) => num(r.cost_usd)).filter((x) => x !== null),
        knowledge: mean(rs.map((r) => (num(r.cost_knowledge_usd) ?? 0) + (num(r.cost_instructions_usd) ?? 0))),
        lookups: rs.reduce((a, r) => a + (num(r.api_dts_lookups) ?? 0), 0),
        nameErrors: rs.reduce((a, r) => a + (num(r.api_name_errors) ?? 0), 0),
        listings: rs.reduce((a, r) => a + (num(r.knowledge_listings) ?? 0), 0),
        readme: readmeReads(variant, task)
    });
    return { task, b: stat(b, B), c: stat(c, C) };
});

const comparable = rows.filter((r) => r.b.cost.length && r.c.cost.length);
const pooled = (pick) => {
    const ratios = comparable.map((r) => mean(pick(r.c.cost)) / mean(pick(r.b.cost)));
    return Math.exp(mean(ratios.map(Math.log)));
};
const resample = (xs) => xs.map(() => xs[Math.floor(rand() * xs.length)]);
const ratio = pooled((xs) => xs);
const samples = [];
for (let i = 0; i < Number(values.samples); i++) {
    const ratios = comparable.map((r) => mean(resample(r.c.cost)) / mean(resample(r.b.cost)));
    samples.push(Math.exp(mean(ratios.map(Math.log))));
}
samples.sort((a, b) => a - b);
const lo = samples[Math.floor(0.025 * samples.length)];
const hi = samples[Math.floor(0.975 * samples.length) - 1];

const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
const fmt = (x, d = 2) => (x === null || x === undefined || Number.isNaN(x) ? "–" : x.toFixed(d));
const L = [];
L.push(`# ${path.basename(dir)}: ${C} against ${B}`, "");
L.push("| Task | Passes | Mean cost | Knowledge cost | API lookups | Wrong API names | Folder listings | design-patterns/README.md reads |");
L.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
for (const r of rows) {
    L.push(
        `| ${r.task} | ${r.b.passes}/${r.b.n} → ${r.c.passes}/${r.c.n} | $${fmt(mean(r.b.cost))} → $${fmt(mean(r.c.cost))} | ` +
            `$${fmt(r.b.knowledge, 3)} → $${fmt(r.c.knowledge, 3)} | ${r.b.lookups} → ${r.c.lookups} | ${r.b.nameErrors} → ${r.c.nameErrors} | ` +
            `${r.b.listings} → ${r.c.listings} | ${r.b.readme} → ${r.c.readme} |`
    );
}
const tb = sum((r) => r.b.passes);
const tc = sum((r) => r.c.passes);
const n = (f) => sum(f);
L.push(
    `| **Total** | ${tb}/${n((r) => r.b.n)} → ${tc}/${n((r) => r.c.n)} | | | ${n((r) => r.b.lookups)} → ${n((r) => r.c.lookups)} | ` +
        `${n((r) => r.b.nameErrors)} → ${n((r) => r.c.nameErrors)} | ${n((r) => r.b.listings)} → ${n((r) => r.c.listings)} | ` +
        `${n((r) => r.b.readme)} → ${n((r) => r.c.readme)} |`,
    ""
);
L.push(`Pooled cost ratio (geometric mean of per-task mean-cost ratios): **${fmt(ratio, 3)}**, bootstrap 95% interval ${fmt(lo, 3)}–${fmt(hi, 3)} (${comparable.length} tasks).`, "");

const drop = (a, b) => (a === 0 ? (b === 0 ? 1 : 0) : 1 - b / a);
const criteria = [
    ["No task loses more than " + values["task-loss"] + " pass", rows.every((r) => r.b.passes - r.c.passes <= Number(values["task-loss"]))],
    ["Total passes not lower", tc >= tb],
    [`Cost per run at least ${Number(values["cost-drop"]) * 100}% lower, interval below 1`, ratio <= 1 - Number(values["cost-drop"]) && hi < 1],
    [`API lookups at least ${Number(values["api-drop"]) * 100}% fewer`, drop(n((r) => r.b.lookups), n((r) => r.c.lookups)) >= Number(values["api-drop"])],
    [`Wrong API names at least ${Number(values["api-drop"]) * 100}% fewer`, drop(n((r) => r.b.nameErrors), n((r) => r.c.nameErrors)) >= Number(values["api-drop"])],
    [`Folder listings at least ${Number(values["listing-drop"]) * 100}% fewer`, drop(n((r) => r.b.listings), n((r) => r.c.listings)) >= Number(values["listing-drop"])],
    [`design-patterns/README.md reads at least ${Number(values["listing-drop"]) * 100}% fewer`, drop(n((r) => r.b.readme), n((r) => r.c.readme)) >= Number(values["listing-drop"])]
];
L.push("| Criterion | Met |", "| --- | --- |");
for (const [text, ok] of criteria) {
    L.push(`| ${text} | ${ok ? "yes" : "**no**"} |`);
}
console.log(L.join("\n"));
