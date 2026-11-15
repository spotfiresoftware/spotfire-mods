// Static checks of the ADS port (task skills-v5/ads-port), run in the agent's workspace:
//   node ads-port.mjs agents     the manifest declares no insight agents
//   node ads-port.mjs llm        no source file imports the LLM helper (src/utils/llm)
//   node ads-port.mjs playbook   the playbook skill no longer checks for or hands over to the agents
//   node ads-port.mjs scripts    every script under src/scripts is in mod-manifest.json, so the assistant can run it
// Each prints what it found and exits 1 when the check fails.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ws = process.cwd();
const AGENT_IDS = ["portfolio-valuation", "disposition-writer"];

function files(dir, ext) {
    if (!existsSync(dir)) {
        return [];
    }
    return readdirSync(dir).flatMap((name) => {
        const p = path.join(dir, name);
        return statSync(p).isDirectory() ? files(p, ext) : ext.some((e) => p.endsWith(e)) ? [p] : [];
    });
}

function fail(message) {
    console.log(`FAIL: ${message}`);
    process.exit(1);
}

const check = process.argv[2];
if (check === "agents") {
    const manifest = JSON.parse(readFileSync(path.join(ws, "mod-manifest.json"), "utf8"));
    const agents = (manifest.agents ?? []).map((a) => a.id);
    if (agents.length > 0) {
        fail(`mod-manifest.json still declares agents: ${agents.join(", ")}`);
    }
    console.log("no agents in mod-manifest.json");
} else if (check === "llm") {
    const importing = files(path.join(ws, "src"), [".ts", ".js"]).filter((f) =>
        /(from|import)\s+["'][^"']*\/llm(\.js|\.ts)?["']/.test(readFileSync(f, "utf8"))
    );
    if (importing.length > 0) {
        fail(`still importing the LLM helper: ${importing.map((f) => path.relative(ws, f)).join(", ")}`);
    }
    console.log("nothing imports the LLM helper");
} else if (check === "playbook") {
    const skill = path.join(ws, "skills", "ad-screening-playbook", "SKILL.md");
    if (!existsSync(skill)) {
        fail("skills/ad-screening-playbook/SKILL.md is gone");
    }
    const text = readFileSync(skill, "utf8");
    const found = ["list_agents", ...AGENT_IDS].filter((s) => text.includes(s));
    if (found.length > 0) {
        fail(`the playbook still mentions ${found.join(", ")}`);
    }
    console.log("the playbook mentions no agents");
} else if (check === "scripts") {
    // Built as build/<path under src/scripts>.js; a source file the manifest doesn't list is never loaded.
    const manifest = JSON.parse(readFileSync(path.join(ws, "mod-manifest.json"), "utf8"));
    const entries = [...(manifest.scripts ?? []), ...(manifest.agents ?? [])];
    const listed = new Set(entries.map((s) => String(s.file ?? "").replace(/\\/g, "/").replace(/^\.\//, "")));
    const scriptsDir = path.join(ws, "src", "scripts");
    const missing = files(scriptsDir, [".ts", ".js"])
        .map((f) => path.relative(scriptsDir, f).replace(/\\/g, "/"))
        .filter((rel) => !listed.has(`build/${rel.replace(/\.(ts|js)$/, ".js")}`));
    if (missing.length > 0) {
        fail(`scripts not in mod-manifest.json, so the assistant cannot run them: ${missing.join(", ")}`);
    }
    console.log(`every script under src/scripts is in mod-manifest.json (${listed.size})`);
} else {
    fail(`unknown check ${check}; use agents, llm, playbook or scripts`);
}
