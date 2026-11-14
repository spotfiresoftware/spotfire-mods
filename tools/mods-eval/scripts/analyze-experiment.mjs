// Checks an experiment against decision criteria set before the run: a candidate variant against a baseline, from the
// report's CSV tables (run `mods-eval report` first).
//   node scripts/analyze-experiment.mjs runs/<experiment> --baseline <variant> --candidate <variant>
//       [--profile knowledge|script-first|delegate] [--seed 1]
//   knowledge (default, skills-v3): [--cost-drop 0.15] [--task-loss 1] [--api-drop 0.5] [--listing-drop 0.5]
//   script-first (skills-v4, v5 against v4.1): --target-task <id> [--target-min 4] [--target-baseline-max 1]
//       [--cost-max 1.10] [--task-loss 1] [--starter-drop 0.5] [--hard-tasks <id,id,...>] [--hard-max-rate 0.8] [--hard-min 2]
//   families (skills-v5): a table per task family x variant (the variant names the model) of passes, mean cost and
//       duration, delegation (runs with a subagent, gathered / returned tokens, carried tokens saved); no criteria.
//       --baseline and --candidate are still required and only order the output.
//   delegate (skills-v4, delegated reading against reading directly): [--cost-drop 0.10] [--duration-max 1.25]
//       [--subagent <type>] [--subagent-model haiku] [--subagent-share 0.9] [--task-loss 1]
// Prints a Markdown summary: per task passes, mean cost and duration, API lookups and wrong API names, knowledge
// listings; the pooled cost ratio (geometric mean of the per-task ratios of mean cost) with a bootstrap 95% interval
// (runs resampled within each task and variant), the pooled duration ratio; and each criterion of the profile as met
// or not.
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        baseline: { type: "string" },
        candidate: { type: "string" },
        profile: { type: "string", default: "knowledge" },
        "cost-drop": { type: "string" },
        "cost-max": { type: "string", default: "1.10" },
        "task-loss": { type: "string", default: "1" },
        "api-drop": { type: "string", default: "0.5" },
        "listing-drop": { type: "string", default: "0.5" },
        "target-task": { type: "string" },
        "target-min": { type: "string", default: "4" },
        "target-baseline-max": { type: "string", default: "1" },
        "starter-drop": { type: "string", default: "0.5" },
        "hard-tasks": { type: "string", default: "" },
        "hard-max-rate": { type: "string", default: "0.8" },
        "hard-min": { type: "string", default: "2" },
        "duration-max": { type: "string", default: "1.25" },
        subagent: { type: "string", default: "doc-reader" },
        "subagent-model": { type: "string", default: "haiku" },
        "subagent-share": { type: "string", default: "0.9" },
        samples: { type: "string", default: "2000" },
        seed: { type: "string", default: "1" }
    }
});
const [dir] = positionals;
if (!dir || !values.baseline || !values.candidate) {
    console.error("usage: analyze-experiment.mjs <experiment-dir> --baseline <variant> --candidate <variant> [--profile ...]");
    process.exit(2);
}
const PROFILES = ["knowledge", "script-first", "delegate", "families"];
if (!PROFILES.includes(values.profile)) {
    console.error(`--profile must be one of ${PROFILES.join(", ")}`);
    process.exit(2);
}
if (values.profile === "script-first" && !values["target-task"]) {
    console.error("--profile script-first needs --target-task <id>, the task that measures the rule");
    process.exit(2);
}
const costDrop = Number(values["cost-drop"] ?? (values.profile === "delegate" ? "0.10" : "0.15"));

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
// Listings of the starter's example: the skills/ folder and the folders under it (not files), in every run.
const starterListings = (variant, task) =>
    reads
        .filter((r) => r.variant === variant && r.task === task && /^skills(\/[^/.]+)?\/?$/.test(r.file))
        .reduce((a, r) => a + (num(r.reads) ?? 1), 0);

const rows = tasks.map((task) => {
    const b = of(B, task);
    const c = of(C, task);
    const stat = (rs, variant) => ({
        n: rs.length,
        passes: rs.filter((r) => r.passed === "true").length,
        cost: rs.map((r) => num(r.cost_usd)).filter((x) => x !== null),
        duration: rs.map((r) => num(r.duration_s)).filter((x) => x !== null),
        knowledge: mean(rs.map((r) => (num(r.cost_knowledge_usd) ?? 0) + (num(r.cost_instructions_usd) ?? 0))),
        lookups: rs.reduce((a, r) => a + (num(r.api_dts_lookups) ?? 0), 0),
        nameErrors: rs.reduce((a, r) => a + (num(r.api_name_errors) ?? 0), 0),
        listings: rs.reduce((a, r) => a + (num(r.knowledge_listings) ?? 0), 0),
        starter: starterListings(variant, task),
        readme: readmeReads(variant, task),
        // Runs that started the subagent, and of those the runs where a model of the given family did work.
        delegated: rs.filter((r) => new RegExp(`(^|;)${values.subagent}:`).test(r.subagent_types)).length,
        onModel: rs.filter(
            (r) => new RegExp(`(^|;)${values.subagent}:`).test(r.subagent_types) && r.models.split(";").some((m) => m.includes(values["subagent-model"]))
        ).length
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
const withDuration = rows.filter((r) => r.b.duration.length && r.c.duration.length);
const durationRatio = withDuration.length
    ? Math.exp(mean(withDuration.map((r) => Math.log(mean(r.c.duration) / mean(r.b.duration)))))
    : null;
if (values.profile === "families") {
    const variants = [B, C, ...new Set(runs.map((r) => r.variant))].filter((v, i, a) => a.indexOf(v) === i);
    const families = [...new Set(runs.map((r) => r.family || "(none)"))].sort();
    const F = [`# ${path.basename(dir)}: task families`, ""];
    F.push("| Family | Variant | Model | Runs | Passes | Mean cost | Mean duration (s) | Runs with a subagent | Gathered / returned | Carried tokens saved (mean) |");
    F.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const family of families) {
        for (const variant of variants) {
            const rs = runs.filter((r) => (r.family || "(none)") === family && r.variant === variant);
            if (rs.length === 0) continue;
            const g = rs.reduce((a, r) => a + (num(r.subagent_gathered_tokens) ?? 0), 0);
            const ret = rs.reduce((a, r) => a + (num(r.subagent_returned_tokens) ?? 0), 0);
            const delegated = rs.filter((r) => (num(r.subagents_spawned) ?? 0) > 0).length;
            F.push(
                `| ${family} | ${variant} | ${[...new Set(rs.map((r) => r.model))].join(", ")} | ${rs.length} | ` +
                    `${rs.filter((r) => r.passed === "true").length}/${rs.length} | $${fmt(mean(rs.map((r) => num(r.cost_usd)).filter((x) => x !== null)))} | ` +
                    `${fmt(mean(rs.map((r) => num(r.duration_s)).filter((x) => x !== null)), 0)} | ${delegated}/${rs.length} | ` +
                    `${delegated ? `${Math.round(g / delegated)} / ${Math.round(ret / delegated)}` : "–"} | ` +
                    `${fmt(mean(rs.map((r) => num(r.estimated_main_carried_tokens_saved) ?? 0)), 0)} |`
            );
        }
    }
    console.log(F.join("\n"));
    process.exit(0);
}const L = [];
L.push(`# ${path.basename(dir)}: ${C} against ${B} (criteria: ${values.profile})`, "");
L.push(
    "| Task | Passes | Mean cost | Mean duration (s) | Knowledge cost | API lookups | Wrong API names | Folder listings | Starter listings | design-patterns/README.md reads |"
);
L.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const r of rows) {
    L.push(
        `| ${r.task} | ${r.b.passes}/${r.b.n} → ${r.c.passes}/${r.c.n} | $${fmt(mean(r.b.cost))} → $${fmt(mean(r.c.cost))} | ` +
            `${fmt(mean(r.b.duration), 0)} → ${fmt(mean(r.c.duration), 0)} | ` +
            `$${fmt(r.b.knowledge, 3)} → $${fmt(r.c.knowledge, 3)} | ${r.b.lookups} → ${r.c.lookups} | ${r.b.nameErrors} → ${r.c.nameErrors} | ` +
            `${r.b.listings} → ${r.c.listings} | ${r.b.starter} → ${r.c.starter} | ${r.b.readme} → ${r.c.readme} |`
    );
}
const tb = sum((r) => r.b.passes);
const tc = sum((r) => r.c.passes);
const n = (f) => sum(f);
L.push(
    `| **Total** | ${tb}/${n((r) => r.b.n)} → ${tc}/${n((r) => r.c.n)} | | | | ${n((r) => r.b.lookups)} → ${n((r) => r.c.lookups)} | ` +
        `${n((r) => r.b.nameErrors)} → ${n((r) => r.c.nameErrors)} | ${n((r) => r.b.listings)} → ${n((r) => r.c.listings)} | ` +
        `${n((r) => r.b.starter)} → ${n((r) => r.c.starter)} | ${n((r) => r.b.readme)} → ${n((r) => r.c.readme)} |`,
    ""
);
L.push(
    `Pooled cost ratio (geometric mean of per-task mean-cost ratios): **${fmt(ratio, 3)}**, bootstrap 95% interval ${fmt(lo, 3)}–${fmt(hi, 3)} (${comparable.length} tasks). ` +
        `Pooled duration ratio: **${fmt(durationRatio, 3)}**.`,
    ""
);

const drop = (a, b) => (a === 0 ? (b === 0 ? 1 : 0) : 1 - b / a);
const taskLoss = Number(values["task-loss"]);
const pct = (x) => `${Math.round(Number(x) * 100)}%`;
const criteria = [];
if (values.profile === "knowledge") {
    criteria.push(
        ["No task loses more than " + taskLoss + " pass", rows.every((r) => r.b.passes - r.c.passes <= taskLoss)],
        ["Total passes not lower", tc >= tb],
        [`Cost per run at least ${pct(costDrop)} lower, interval below 1`, ratio <= 1 - costDrop && hi < 1],
        [`API lookups at least ${pct(values["api-drop"])} fewer`, drop(n((r) => r.b.lookups), n((r) => r.c.lookups)) >= Number(values["api-drop"])],
        [`Wrong API names at least ${pct(values["api-drop"])} fewer`, drop(n((r) => r.b.nameErrors), n((r) => r.c.nameErrors)) >= Number(values["api-drop"])],
        [`Folder listings at least ${pct(values["listing-drop"])} fewer`, drop(n((r) => r.b.listings), n((r) => r.c.listings)) >= Number(values["listing-drop"])],
        [`design-patterns/README.md reads at least ${pct(values["listing-drop"])} fewer`, drop(n((r) => r.b.readme), n((r) => r.c.readme)) >= Number(values["listing-drop"])]
    );
} else if (values.profile === "script-first") {
    const target = rows.find((r) => r.task === values["target-task"]);
    const others = rows.filter((r) => r !== target);
    const hard = values["hard-tasks"].split(",").filter(Boolean).map((t) => rows.find((r) => r.task === t)).filter(Boolean);
    const rate = (s) => (s.n ? s.passes / s.n : 0);
    criteria.push(
        [
            `${values["target-task"]}: candidate at least ${values["target-min"]} passes, baseline at most ${values["target-baseline-max"]}`,
            !!target && target.c.passes >= Number(values["target-min"]) && target.b.passes <= Number(values["target-baseline-max"])
        ],
        ["Other tasks: none loses more than " + taskLoss + " pass", others.every((r) => r.b.passes - r.c.passes <= taskLoss)],
        ["Other tasks: total passes not lower", others.reduce((a, r) => a + r.c.passes, 0) >= others.reduce((a, r) => a + r.b.passes, 0)],
        [`Cost per run at most ${pct(values["cost-max"])} of the baseline's (pooled ratio)`, ratio <= Number(values["cost-max"])],
        [`Starter listings at least ${pct(values["starter-drop"])} fewer`, drop(n((r) => r.b.starter), n((r) => r.c.starter)) >= Number(values["starter-drop"])]
    );
    if (hard.length) {
        criteria.push(
            [
                `Hard tasks: at least ${values["hard-min"]} of ${hard.length} below ${pct(values["hard-max-rate"])} passes for the baseline`,
                hard.filter((r) => rate(r.b) < Number(values["hard-max-rate"])).length >= Number(values["hard-min"])
            ],
            ["Hard tasks: candidate passes not lower", hard.reduce((a, r) => a + r.c.passes, 0) >= hard.reduce((a, r) => a + r.b.passes, 0)]
        );
    }
} else {
    const delegated = n((r) => r.c.delegated);
    const onModel = n((r) => r.c.onModel);
    criteria.push(
        ["No task loses more than " + taskLoss + " pass", rows.every((r) => r.b.passes - r.c.passes <= taskLoss)],
        ["Total passes not lower", tc >= tb],
        [`Cost per run at least ${pct(costDrop)} lower, interval below 1`, ratio <= 1 - costDrop && hi < 1],
        [`Duration at most ${pct(values["duration-max"])} of the baseline's (pooled ratio)`, durationRatio !== null && durationRatio <= Number(values["duration-max"])],
        [
            `${values.subagent} ran on ${values["subagent-model"]} in at least ${pct(values["subagent-share"])} of the runs that started it (${onModel}/${delegated})`,
            delegated > 0 && onModel / delegated >= Number(values["subagent-share"])
        ]
    );
}
L.push("| Criterion | Met |", "| --- | --- |");
for (const [text, ok] of criteria) {
    L.push(`| ${text} | ${ok ? "yes" : "**no**"} |`);
}
console.log(L.join("\n"));