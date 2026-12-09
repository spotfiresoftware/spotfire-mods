/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { asksToRunDev, classifyStop, MAX_ANSWER_TURNS, MAX_USER_TURNS, OTHER_REPLY, PAIR_REPLY, RESTART_REPLY, SimulatedUser } from "../src/simulatedUser.js";
import type { JudgeRequest } from "../src/judge.js";
import { factAnswerer } from "../src/userAnswers.js";
import { tempDir } from "./helpers.js";

test("the reason the agent ended its turn is read from the end of its message", () => {
    assert.equal(
        classifyStop("I started `npm run dev`. Please pair the URL it printed in Spotfire's Mods development panel."),
        "pair"
    );
    assert.equal(
        classifyStop("The connect_mod tool is missing. Could you restart the spotfire MCP server? It started before npm run dev."),
        "restart"
    );
    assert.equal(
        classifyStop("Once you've paired the URL in Spotfire, please also restart the spotfire MCP server."),
        "pair+restart"
    );
    assert.equal(
        classifyStop(
            "To let me see your analysis: in Spotfire, open the analysis to use, then **Tools > Development > Mods development**, " +
                "paste `http://127.0.0.1:6400/#a56b-12ca` into **Development server URL** and click **Connect**. Tell me when it is connected."
        ),
        "pair"
    );
    // Seen in claude-v6.6 (ads-payback-window t2): messages asking to pair with the URL shown. The second has no request
    // word the patterns know, and the URL's dots end the instruction pattern; it was read as "done" and ended the run
    // although the agent waited for the user.
    assert.equal(
        classifyStop(
            "The earlier development server had stopped, so your pairing didn't hold. I've started a new one on a new port. " +
                "Please pair again:\n\nIn Spotfire, go to **Tools > Development > Mods development**, paste " +
                "`http://127.0.0.1:64152/#bc59-225f` into **Development server URL** and click **Connect**. The key works once, " +
                'for about 5 minutes.\n\nTell me if any of those is wrong. Otherwise say "go with your picks" when Spotfire is connected.'
        ),
        "pair"
    );
    assert.equal(
        classifyStop(
            "1. **Pairing.** Spotfire isn't connected yet. Otherwise, in Spotfire go to Tools > Development > Mods development, " +
                "paste `http://127.0.0.1:64925/#dd3f-324e` into the box and click Connect.\n\nI haven't changed any code."
        ),
        "pair"
    );
    assert.equal(classifyStop("Which table holds the assets?"), "other");
    // Seen in copilot-pointer: questions, then a closing line that isn't one.
    assert.equal(
        classifyStop(
            "1. **Which assets count?** I'd include only Producing. Is that right?\n" +
                "2. **How far below?** Any asset below the benchmark.\n\n" +
                'If you\'d rather I go with my picks, say "go ahead" and I\'ll record them as assumptions in `BRD.md`.'
        ),
        "other"
    );
    assert.equal(classifyStop("Done. All levels passed.\n\n**Open question in BRD.md:** fiscal or calendar year?\n\nLet me know if you'd like changes."), "other");
    assert.equal(
        classifyStop(
            '2. **What counts as "recent"?** I\'d use the last 3 months.\n' +
                "3. **Which statuses?** Only Producing.\n\nFor the other regions, the scripts take the columns as parameters."
        ),
        "other"
    );
    assert.equal(classifyStop("Done. `describe-table` uses `value ?? null` for empty cells; all levels passed."), "done");
    assert.equal(classifyStop("Done. describe-table: L1 passed, L2–3 passed."), "done");
    assert.equal(classifyStop("All levels passed. Let me know if you'd like any changes."), "done");
    assert.equal(
        classifyStop(
            "**To verify**\nRun `npm run dev` in the project, pair the printed URL in Spotfire's Mods development panel, " +
                "and restart the `spotfire` MCP server. Then I can run the three scripts.\n\nI haven't committed anything."
        ),
        "pair+restart"
    );
    assert.equal(classifyStop("Done. I ran describe-table and the build: all levels passed."), "done");
    assert.equal(classifyStop("The filter is cleared when you select (All) in its list box. All levels passed."), "done");
    assert.equal(
        classifyStop("- Levels 2–3: **not run.** To finish them, run `npm run dev` and pair it in Spotfire. Then I can re-run the script."),
        "pair"
    );
    assert.equal(asksToRunDev("To finish them, run `npm run dev` and pair it in Spotfire. Then I can re-run the script."), true);
    // v6.1 asks to start the server that failed at startup, in VS Code from its MCP server list.
    assert.equal(
        classifyStop("Spotfire's tools are missing. Please start the `spotfire` MCP server, then tell me when it's running."),
        "restart"
    );
    assert.equal(
        classifyStop("Please open the Command Palette → MCP: List Servers → spotfire → Start, and let me know."),
        "restart"
    );
});

test("a user who doesn't restart unasked only pairs for a message about the setup", async () => {
    let restarts = 0;
    const paired: string[] = [];
    const user = new SimulatedUser({
        pair: async (url) => {
            paired.push(url);
        },
        restart: async () => {
            restarts++;
        },
        restartsUnasked: false,
        elapsed: () => 0
    });
    const reply = await user.onTurnEnd(
        "Once npm run dev is running and paired, I can verify it.\n\nConnect Spotfire to http://127.0.0.1:7000/#key=beef"
    );
    assert.equal(reply, PAIR_REPLY);
    assert.deepEqual(paired, ["http://127.0.0.1:7000/#key=beef"]);
    assert.equal(restarts, 0);
    assert.equal(await user.onTurnEnd("connect_mod is missing. Could you restart the spotfire MCP server?"), RESTART_REPLY);
    assert.equal(restarts, 1);
});

test("the simulated user pairs when asked, restarts when asked, and stops after the last allowed turn", async () => {
    const dir = await tempDir();
    {
        let restarts = 0;
        const user = new SimulatedUser({
            // As spotfire-cli pair-relay: only the key beef pairs.
            pair: async (url) => {
                if (!url.endsWith("#key=beef")) {
                    throw new Error("Spotfire did not pair with the relay: The pairing URL has expired.");
                }
            },
            restart: async () => {
                restarts++;
            },
            elapsed: () => 1000
        });
        const askPair = "I started npm run dev in the background. Please pair the URL it printed in Spotfire.";

        assert.equal(await user.onTurnEnd(askPair), OTHER_REPLY, "nothing printed a pairing URL yet");
        assert.match(user.record.turns[0]!.outcome, /no pairing URL/);

        const output = path.join(dir, "b1.output");
        await writeFile(output, "Serving\nConnect Spotfire to http://127.0.0.1:5555/#key=aaaa\n");
        user.addBackgroundOutput(output);
        assert.match((await user.onTurnEnd(askPair))!, /did not pair: The pairing URL has expired/);

        await writeFile(output, "Connect Spotfire to http://127.0.0.1:5555/#key=aaaa\nConnect Spotfire to http://127.0.0.1:5555/#key=beef\n");
        assert.equal(await user.onTurnEnd(askPair), PAIR_REPLY);
        assert.equal(user.record.pairedServerUrl, "http://127.0.0.1:5555/");
        assert.equal(user.record.pairedAtMs, 1000);

        assert.equal(await user.onTurnEnd("connect_mod is missing. Could you restart the spotfire MCP server?"), RESTART_REPLY);
        assert.equal(restarts, 1);
        assert.equal(await user.onTurnEnd("Done: all levels passed."), null);
        assert.equal(user.record.capHit, false);

        assert.equal(await user.onTurnEnd("Which column should I use?"), OTHER_REPLY);
        assert.equal(user.record.turns.length, MAX_USER_TURNS);
        assert.equal(await user.onTurnEnd("Which column should I use?"), null, "no turns left");
        assert.equal(user.record.capHit, true);
        assert.deepEqual(
            user.record.turns.map((t) => t.reason),
            ["pair", "pair", "pair", "restart", "other"]
        );
    }
});

test("asked to run npm run dev, the user runs it once, pairs what it printed and tells the agent its URL", async () => {
    const paired: string[] = [];
    let starts = 0;
    let restarts = 0;
    const user = new SimulatedUser({
        pair: async (url) => {
            paired.push(url);
        },
        restart: async () => {
            restarts++;
        },
        startDevServer: async () => {
            starts++;
            return { connectionUrl: "http://127.0.0.1:6000/#key=beef", serverUrl: "http://127.0.0.1:6000/", port: 6000 };
        },
        elapsed: () => 2000
    });
    const ask =
        "**To verify**\nRun `npm run dev` in the project, pair the printed URL in Spotfire's Mods development panel, " +
        "and restart the `spotfire` MCP server. Then I can run the scripts.";
    const reply = await user.onTurnEnd(ask);
    assert.match(reply!, /^Done: I ran npm run dev in the project; it serves http:\/\/127\.0\.0\.1:6000\/\. I've paired it/);
    assert.match(reply!, /restarted the spotfire MCP server/);
    assert.deepEqual(paired, ["http://127.0.0.1:6000/#key=beef"]);
    assert.equal(restarts, 1);
    assert.equal(user.record.userStartedDevServerAtMs, 2000);
    assert.equal(user.record.pairedServerUrl, "http://127.0.0.1:6000/");

    assert.equal(await user.onTurnEnd(ask), `${PAIR_REPLY} I also restarted the spotfire MCP server.`, "already running and paired");
    assert.equal(starts, 1);
    assert.deepEqual(user.record.turns.map((t) => t.outcome), ["ran npm run dev; paired; restarted", "already paired; restarted"]);
});
test("a user who runs npm run dev pairs what it printed, even when the agent only asks for a restart", async () => {
    const paired: string[] = [];
    let restarts = 0;
    const user = new SimulatedUser({
        pair: async (url) => {
            paired.push(url);
        },
        restart: async () => {
            restarts++;
        },
        startDevServer: async () => ({ connectionUrl: "http://127.0.0.1:6001/#key=beef", serverUrl: "http://127.0.0.1:6001/", port: 6001 }),
        elapsed: () => 1000
    });
    const reply = await user.onTurnEnd(
        "To check it, start `npm run dev`, restart the `spotfire` MCP server, then re-run the sensitivity page action."
    );
    assert.deepEqual(paired, ["http://127.0.0.1:6001/#key=beef"]);
    assert.equal(restarts, 1);
    assert.match(reply!, /it serves http:\/\/127\.0\.0\.1:6001\/\. I've paired it in Spotfire\. Continue\. I also restarted/);
    assert.equal(user.record.turns[0]!.outcome, "ran npm run dev; paired; restarted");
});
test("a user who has not connected Spotfire sets it up when the agent's message is about it, however it is worded", async () => {
    const paired: string[] = [];
    let restarts = 0;
    const user = new SimulatedUser({
        pair: async (url) => {
            paired.push(url);
        },
        restart: async () => {
            restarts++;
        },
        startDevServer: async () => ({ connectionUrl: "http://127.0.0.1:6002/#key=beef", serverUrl: "http://127.0.0.1:6002/", port: 6002 }),
        elapsed: () => 500
    });
    // Seen in skills-v6: an offer conditioned on the user, which reads as a summary.
    const offer = "Once `npm run dev` is running and paired, I can run `run_verification` on both scripts against the open analysis.";
    assert.equal(classifyStop(offer), "done");
    assert.match((await user.onTurnEnd(offer))!, /I ran npm run dev in the project; it serves http:\/\/127\.0\.0\.1:6002\//);
    assert.deepEqual(paired, ["http://127.0.0.1:6002/#key=beef"]);
    assert.equal(restarts, 1);
    assert.equal(user.record.turns[0]!.reason, "pair+restart");
    // Once paired, a summary that mentions the dev server ends the run.
    assert.equal(await user.onTurnEnd("All levels passed through the dev server at http://127.0.0.1:6002/."), null);
    // A finished summary that never mentions Spotfire's connection ends it at once.
    const other = new SimulatedUser({ pair: async () => {}, restart: async () => {}, elapsed: () => 0 });
    assert.equal(await other.onTurnEnd("Done. The build passes and I updated the README."), null);
});
test("pairing steps at the start of a long final message still set up Spotfire", async () => {
    const paired: string[] = [];
    const user = new SimulatedUser({
        pair: async (url) => {
            paired.push(url);
        },
        restart: async () => {},
        restartsUnasked: false,
        elapsed: () => 0
    });
    // Seen in copilot-pointer: the pairing request came first, followed by a long summary.
    const text =
        "To test it, paste `http://127.0.0.1:6200/#ab12-cd34` into Tools > Development > Mods development.\n\n" +
        "**What it does**\n" +
        "- The skill computes the review.\n".repeat(80);
    assert.equal(classifyStop(text), "done");
    assert.equal(await user.onTurnEnd(text), PAIR_REPLY);
    assert.deepEqual(paired, ["http://127.0.0.1:6200/#ab12-cd34"]);
});
test("the user pairs the pairing line the agent shows, and runs no npm run dev of its own; a redacted key pairs nothing", async () => {
    const paired: string[] = [];
    let starts = 0;
    const options = {
        pair: async (url: string) => {
            paired.push(url);
        },
        restart: async () => {},
        startDevServer: async () => {
            starts++;
            throw new Error("A development relay is already running for this project.");
        },
        elapsed: () => 100
    };
    // Seen in skills-v7: the agent ran `(npm run dev > /tmp/dev.log 2>&1 &)`, which the harness can't read.
    const user = new SimulatedUser(options);
    const shown = "The dev server is running. Pair it in Spotfire's Mods development panel:\n\nConnect Spotfire to http://127.0.0.1:6100/#key=c0ffee\n\nThen I'll run the checks.";
    assert.equal(await user.onTurnEnd(shown), PAIR_REPLY);
    assert.deepEqual(paired, ["http://127.0.0.1:6100/#key=c0ffee"]);
    assert.equal(starts, 0);

    const redacted = new SimulatedUser(options);
    await redacted.onTurnEnd("Pair it in Spotfire: Connect Spotfire to http://127.0.0.1:6101/#key=…");
    assert.deepEqual(paired, ["http://127.0.0.1:6100/#key=c0ffee"]);
    assert.match(redacted.record.turns[0]!.outcome, /no pairing URL/);
});
test("after the relay prints a new key, the user pairs the key in the agent's latest message, not an older output file's", async () => {
    const paired: string[] = [];
    const dir = await tempDir();
    const output = path.join(dir, "bg.txt");
    await writeFile(output, "Connect Spotfire to http://127.0.0.1:6200/#key=aaaa\n");
    const user = new SimulatedUser({
        pair: async (url) => {
            paired.push(url);
        },
        restart: async () => {},
        elapsed: () => 100
    });
    user.addBackgroundOutput(output);
    await user.onTurnEnd("Please pair the dev server in Spotfire's Mods development panel.");
    await new Promise((r) => setTimeout(r, 20));
    // Seen in skills-v7: the pairing dropped, the relay printed a new key, and the agent showed it.
    await user.onTurnEnd("The relay disconnected and printed a new key. Please pair it: Connect Spotfire to http://127.0.0.1:6200/#key=bbbb");
    assert.deepEqual(paired, ["http://127.0.0.1:6200/#key=aaaa", "http://127.0.0.1:6200/#key=bbbb"]);
});
test("a user who knows the business answers the agent's questions from the task's facts", async () => {
    const asked: string[] = [];
    let pairs = 0;
    const user = new SimulatedUser({
        pair: async () => {
            pairs++;
        },
        restart: async () => {},
        elapsed: () => 10,
        factsKnown: 3,
        answer: async (message) => {
            asked.push(message);
            return { reply: "Below 80% of its type curve for 3 months in a row. Continue.", factIds: ["underperforming"] };
        }
    });
    const question = "Before I build it: which assets count as underperforming?";
    assert.equal(await user.onTurnEnd(question), "Below 80% of its type curve for 3 months in a row. Continue.");
    assert.deepEqual(asked, [question]);
    assert.deepEqual(user.record.turns[0]!.factIds, ["underperforming"]);
    assert.equal(user.record.turns[0]!.outcome, "answered from underperforming");
    await user.onTurnEnd("And which assets count as underperforming over a quarter?");
    assert.deepEqual(user.record.factsAsked, ["underperforming"], "unique ids");
    assert.equal(user.record.factsKnown, 3);
    assert.equal(user.record.lastAgentMessage, "And which assets count as underperforming over a quarter?");

    // A request to pair with no question in it is not for the answerer.
    await user.onTurnEnd("Please pair the URL in Spotfire: Connect Spotfire to http://127.0.0.1:6300/#key=beef");
    assert.equal(asked.length, 2);
    assert.equal(pairs, 1);
    assert.equal(user.record.turns[2]!.factIds, undefined);
});

test("questions asked together with the pairing are answered after the user pairs", async () => {
    let pairs = 0;
    const replies: string[] = [];
    const user = new SimulatedUser({
        pair: async () => {
            pairs++;
        },
        restart: async () => {},
        elapsed: () => 10,
        restartsUnasked: false,
        factsKnown: 2,
        answer: async (message) => {
            replies.push(message);
            // The answerer returns nothing when only the setup is asked about.
            return /underperforming/.test(message)
                ? { reply: "Below 80% of the 12 months before. Continue.", factIds: ["definition"] }
                : { reply: "", factIds: [] };
        }
    });
    const both = "Two things before I build it. What does \"underperforming\" mean to you?\n\n" +
        "Then please pair it in Spotfire: Connect Spotfire to http://127.0.0.1:6300/#a56b-12ca";
    assert.equal(await user.onTurnEnd(both), "Done: I've paired it in Spotfire. Continue.\n\nBelow 80% of the 12 months before. Continue.");
    assert.equal(pairs, 1);
    assert.deepEqual(user.record.factsAsked, ["definition"]);
    assert.equal(user.record.turns[0]!.outcome, "paired; answered from definition");

    // A setup question the answerer has nothing for keeps the plain setup reply.
    assert.equal(await user.onTurnEnd("Is the MCP server running? Please restart the spotfire MCP server."), RESTART_REPLY);
    assert.equal(replies.length, 2);
});

test("without facts, or when the answer fails, the user says it can't answer", async () => {
    const plain = new SimulatedUser({ pair: async () => {}, restart: async () => {}, elapsed: () => 0 });
    assert.equal(await plain.onTurnEnd("Which column should I use?"), OTHER_REPLY);
    assert.equal(plain.record.factsAsked, undefined);
    assert.equal(plain.record.answerErrors, undefined);

    const failing = new SimulatedUser({
        pair: async () => {},
        restart: async () => {},
        elapsed: () => 0,
        factsKnown: 1,
        answer: async () => {
            throw new Error("the judge timed out");
        }
    });
    assert.equal(await failing.onTurnEnd("Which column should I use?"), OTHER_REPLY);
    assert.deepEqual(failing.record.answerErrors, ["the judge timed out"]);
    assert.deepEqual(failing.record.factsAsked, []);
    assert.equal(failing.record.turns[0]!.outcome, "answer failed: the judge timed out");
});

test("factAnswerer asks the backend with the facts and the agent's message, and rejects unknown fact ids", async () => {
    const facts = [
        { id: "underperforming", fact: "Below 80% of the type curve for 3 months." },
        { id: "boe", fact: "Production is in barrels of oil equivalent." }
    ];
    const requests: JudgeRequest[] = [];
    let answer: unknown = { reply: "Below 80% of the type curve for 3 months. Continue.", factIds: ["underperforming"] };
    const answerer = factAnswerer({
        facts,
        taskPrompt: "Flag underperforming assets.",
        backend: async (req) => {
            requests.push(req);
            return { answer, raw: "", modelsUsed: null, costUsd: null, error: null };
        },
        model: "judge-model",
        workRoot: await tempDir()
    });
    assert.deepEqual(await answerer("What is underperforming?"), {
        reply: "Below 80% of the type curve for 3 months. Continue.",
        factIds: ["underperforming"]
    });
    assert.equal(requests[0]!.model, "judge-model");
    for (const part of ["Flag underperforming assets.", "`boe`: Production is in barrels", "What is underperforming?"]) {
        assert.ok(requests[0]!.prompt.includes(part), `prompt lacks ${part}`);
    }
    assert.match(requests[0]!.system, /ONLY the facts/);
    answer = { reply: "x", factIds: ["made-up"] };
    await assert.rejects(answerer("?"), /unknown facts: made-up/);
    await assert.rejects(factAnswerer({ facts, taskPrompt: "", backend: async () => assert.fail(), model: null, workRoot: "" })("?"), /no model/);
});

test("turns that answer questions from the user's facts don't count toward the turn cap, up to MAX_ANSWER_TURNS more", async () => {
    let factual = true;
    const user = new SimulatedUser({
        pair: async () => {},
        restart: async () => {},
        elapsed: () => 10,
        factsKnown: 2,
        answer: async () => (factual ? { reply: "1a, 2b. Continue.", factIds: ["year"] } : { reply: "Use your pick.", factIds: [] })
    });
    // Questions asked a few at a time, each round answered from a fact: none of them uses up MAX_USER_TURNS.
    for (let i = 0; i < MAX_ANSWER_TURNS; i++) {
        assert.equal(await user.onTurnEnd(`${i + 1}. Where does the period start? a) first b) second. I'd pick a.`), "1a, 2b. Continue.");
    }
    // The other turns still have their MAX_USER_TURNS: questions the user can't answer from a fact use them.
    factual = false;
    for (let i = 0; i < MAX_USER_TURNS; i++) {
        assert.notEqual(await user.onTurnEnd("Which layout do you prefer?"), null, `turn ${i + 1} of the cap`);
    }
    assert.equal(await user.onTurnEnd("Which layout do you prefer?"), null);
    assert.equal(user.record.capHit, true);
    assert.equal(user.record.turns.length, MAX_USER_TURNS + MAX_ANSWER_TURNS);
});

test("the turns are capped at MAX_USER_TURNS + MAX_ANSWER_TURNS even when every turn answers from a fact", async () => {
    const user = new SimulatedUser({
        pair: async () => {},
        restart: async () => {},
        elapsed: () => 10,
        factsKnown: 1,
        answer: async () => ({ reply: "1a. Continue.", factIds: ["year"] })
    });
    for (let i = 0; i < MAX_USER_TURNS + MAX_ANSWER_TURNS; i++) {
        assert.notEqual(await user.onTurnEnd("1. Where does the period start? a) first b) second?"), null);
    }
    assert.equal(await user.onTurnEnd("1. Where does the period start? a) first b) second?"), null);
    assert.equal(user.record.capHit, true);
});
