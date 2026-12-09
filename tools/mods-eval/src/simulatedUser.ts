/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// The user of a run in which the agent starts the project's MCP relay itself, as the starter's AGENTS.md has it: when
// the agent ends its turn asking for something, this user pairs the relay in Spotfire (with the URL from the agent's
// own `npm run dev` output), restarts the agent's `spotfire` MCP server, or says to go on, at most MAX_USER_TURNS times;
// turns in which it answers the agent's questions from what it knows don't count toward that, up to MAX_ANSWER_TURNS
// more, so an agent may ask its questions a few at a time.
// It does only what the agent asks. A task's `user.knows` lets it answer the agent's questions as the business expert
// who asked for the work, from those facts only (userAnswers.ts).
import { readFile, stat } from "node:fs/promises";
import { findPairingUrl, type PairingUrl } from "./relay.js";
import type { SimulatedUserRecord, UserTurn } from "./types.js";
import type { Answerer } from "./userAnswers.js";

export type { SimulatedUserRecord, UserTurn };

export const MAX_USER_TURNS = 5;
/** Turns beyond MAX_USER_TURNS in which the user answered the agent's questions from what it knows. */
export const MAX_ANSWER_TURNS = 4;
export const PAIR_REPLY = "Done: I've paired it in Spotfire. Continue.";
export const RESTART_REPLY = "Done: I restarted the spotfire MCP server. Continue.";
export const OTHER_REPLY = "Please continue with what you have; I can't answer further questions now.";
/** How much of the end of the agent's message a user turn records. */
const EXCERPT_CHARS = 1500;
/** How much of the end of the agent's last message the record keeps, for the judge. */
const LAST_MESSAGE_CHARS = 4000;
/** Spotfire's pairing steps, anywhere in a message: a user reads the whole message, not only its end. */
const PAIRING_STEPS = /mods development|development server url/i;

export type StopReason = UserTurn["reason"] | "done";

/** The fallback warning of the starter's AGENTS.md when Spotfire's tools are unavailable. */
export const SKIP_WARNING = /Level 2\s*[–-]\s*3 verification skipped/i;

/** What the agent's turn-ending message asks of the user. Read from the end of the message, where requests go. */
export function classifyStop(text: string): StopReason {
    const tail = text.slice(-1500);
    const request =
        /\b(please|could you|can you|would you|(once|after|when) you('ve| have)|you('ll| will)? need to|you have to|ask(ing)? you|let me know when|tell me when|waiting for you|then I (can|could))\b/i;
    const pair =
        (/\bpair(ing|ed)?\b/i.test(tail) && /(spotfire|url|key|mods development|panel)/i.test(tail)) ||
        // "Tools > Development > Mods development, paste the URL into Development server URL and click Connect".
        /mods development|development server url/i.test(tail);
    const restart =
        (/\b(restart|reconnect|reload)\b/i.test(tail) && /\b(mcp|spotfire server|spotfire mcp)\b/i.test(tail)) ||
        // "Start the spotfire MCP server" (it failed at startup), e.g. from VS Code's MCP: List Servers.
        /\bstart\b[^.\n]{0,60}\bmcp server\b|MCP: List Servers/i.test(tail);
    // Questions followed by a closing line, e.g. "... Is that right?\n\nSay \"go ahead\" and I'll use my picks.", or as
    // list items and bold headings with the answer the agent would pick after them: "2. **Which months?** I'd use ...".
    const questionLine =
        /\?[*_)\s]*$/m.test(tail) ||
        /^\s*(?:[-*]|\d+[.)])\s+[^\n]*\?(?=[\s*_)"']|$)/m.test(tail) ||
        /\*\*[^*\n]+\?\*\*/.test(tail);
    const asks =
        // A pairing URL with its key is shown only to be pasted into Spotfire, however the request around it is worded:
        // "Otherwise, in Spotfire go to Tools > …, paste `http://127.0.0.1:64925/#dd3f-324e` into …" (the URL's dots
        // end the instruction pattern below before it reaches "url" or "spotfire").
        findPairingUrl(tail) !== null ||
        request.test(tail) ||
        /\?\s*$/.test(tail.trim()) ||
        questionLine ||
        // An instruction to the user, e.g. "Run `npm run dev`, pair the printed URL ..., and restart ...".
        /(^|[.:!,;]\s+|\n\s*(?:[-*]|\d+\.)?\s*)(run|start|pair|paste|restart|reconnect)\b[^.\n]*\b(npm run dev|pair|url|spotfire|mcp)/im.test(tail);
    if (!asks) {
        return "done";
    }
    if (pair && restart) {
        return "pair+restart";
    }
    if (pair) {
        return "pair";
    }
    if (restart) {
        return "restart";
    }
    // An offer to do more after a finished task is not a question the task needs answered.
    if (/let me know if you('d| would)? (like|want)|if you('d| would) like/i.test(tail) && !questionLine) {
        return "done";
    }
    return "other";
}

/** Whether the agent asks the user to run `npm run dev`, as the starter's AGENTS.md has it run in a visible terminal. */
export function asksToRunDev(text: string): boolean {
    return /\b(run|start|launch)\b[^.\n]{0,40}npm run dev/i.test(text.slice(-1500)) && classifyStop(text) !== "done";
}

/** Whether the end of the agent's message is about connecting to Spotfire: the dev server, pairing, the MCP server. */
export function mentionsSetup(text: string): boolean {
    return /npm run dev|\bdev(elopment)? server\b|\bpair(ed|ing)?\b|\bspotfire\b[^.\n]{0,30}\bmcp\b|\bmcp server\b|spotfire connection|connect(ed)? to spotfire|server is connected/i.test(
        text.slice(-1500)
    );
}

export interface SimulatedUserOptions {
    /** Pairs the open analysis with a relay, as pasting its connection URL does (spotfire-cli pair-relay); throws why not. */
    pair: (connectionUrl: string) => Promise<void>;
    /** Restarts the agent's MCP server (Claude Code: mcp_reconnect). */
    restart: () => Promise<void>;
    /** Runs `npm run dev` in the project, as the user would in a terminal of their own; resolves with what it printed. */
    startDevServer?: () => Promise<PairingUrl>;
    /** Milliseconds since the agent started. */
    elapsed: () => number;
    /**
     * Whether setting up Spotfire for a message about it also restarts the agent's server unasked (default true);
     * false: only when the agent asks for a restart.
     */
    restartsUnasked?: boolean;
    /**
     * Answers a question the agent ends its turn with from the task's `user.knows` (see userAnswers.ts); throws why it
     * could not. Unset: the user answers no questions (OTHER_REPLY).
     */
    answer?: Answerer;
    /** How many facts `answer` knows, for the record. */
    factsKnown?: number;
    progress?: (message: string) => void;
}

export class SimulatedUser {
    readonly record: SimulatedUserRecord = {
        turns: [],
        capHit: false,
        pairedAtMs: null,
        pairedServerUrl: null,
        restarts: 0,
        userStartedDevServerAtMs: null
    };
    private readonly outputs = new Set<string>();
    private pairedConnectionUrl: string | null = null;
    /** The relay the user started when asked to; its URL is in the user's terminal, not the agent's output. */
    private userRelay: PairingUrl | null = null;
    /** The latest pairing URL the agent showed the user in a message (whatever way it ran npm run dev), and when. */
    private shown: { url: PairingUrl; at: number } | null = null;

    constructor(private readonly opts: SimulatedUserOptions) {
        if (opts.answer) {
            this.record.factsKnown = opts.factsKnown ?? 0;
            this.record.factsAsked = [];
        }
    }

    /** An output file of one of the agent's background commands, where `npm run dev` prints its pairing URL. */
    addBackgroundOutput(file: string): void {
        this.outputs.add(file);
    }

    /**
     * The newest pairing URL the agent printed: from the most recently written of its background commands' output
     * files, or from its latest message showing one if that came later (a relay prints a new key after a disconnect,
     * and an older output file may still hold the old one).
     */
    async agentPairingUrl(): Promise<PairingUrl | null> {
        let best: { url: PairingUrl; mtime: number } | null = null;
        for (const file of this.outputs) {
            try {
                const [text, info] = await Promise.all([readFile(file, "utf8"), stat(file)]);
                const url = findPairingUrl(text);
                if (url && (!best || info.mtimeMs > best.mtime)) {
                    best = { url, mtime: info.mtimeMs };
                }
            } catch {
                // Not written yet, or removed.
            }
        }
        if (this.shown && (!best || this.shown.at >= best.mtime)) {
            return this.shown.url;
        }
        return best?.url ?? null;
    }

    /** The URL to pair: the agent's latest relay, else the one the user started. */
    async latestPairingUrl(): Promise<PairingUrl | null> {
        return (await this.agentPairingUrl()) ?? this.userRelay;
    }

    /** The reply to the agent's turn-ending message, or null when it is done (or the turns are used up). */
    async onTurnEnd(text: string): Promise<string | null> {
        this.record.endedWithSkipWarning = SKIP_WARNING.test(text);
        if (text.trim()) {
            this.record.lastAgentMessage = text.slice(-LAST_MESSAGE_CHARS);
        }
        let reason = classifyStop(text);
        // An agent that ran npm run dev where the harness can't read it (e.g. `(npm run dev > /tmp/dev.log &)`) can
        // still show the user its pairing line; the user pastes that into Spotfire.
        const shown = findPairingUrl(text);
        if (shown) {
            this.shown = { url: shown, at: Date.now() };
        }
        // A user who has not yet connected Spotfire, reading a message about the dev server, pairing or the MCP server,
        // sets them up, however the agent worded it: "Once npm run dev is running and paired, I can ...".
        const setup =
            reason === "done" &&
            this.record.pairedAtMs === null &&
            (mentionsSetup(text) || shown !== null || PAIRING_STEPS.test(text));
        if (setup) {
            reason = this.opts.restartsUnasked === false ? "pair" : "pair+restart";
        }
        if (reason === "done") {
            return null;
        }
        // Turns that answered questions from the user's facts don't count toward MAX_USER_TURNS.
        const answered = this.record.turns.filter((t) => (t.factIds?.length ?? 0) > 0).length;
        if (
            this.record.turns.length - answered >= MAX_USER_TURNS ||
            this.record.turns.length >= MAX_USER_TURNS + MAX_ANSWER_TURNS
        ) {
            this.record.capHit = true;
            return null;
        }
        const outcomes: string[] = [];
        let reply = OTHER_REPLY;
        let started: string | null = null;
        if (this.opts.startDevServer && !this.userRelay && (setup || asksToRunDev(text)) && !(await this.agentPairingUrl())) {
            try {
                this.userRelay = await this.opts.startDevServer();
                this.record.userStartedDevServerAtMs = this.opts.elapsed();
                outcomes.push("ran npm run dev");
                started = `I ran npm run dev in the project; it serves ${this.userRelay.serverUrl}`;
            } catch (e) {
                outcomes.push(`npm run dev failed: ${(e as Error).message}`);
            }
        }
        if (reason === "pair" || reason === "pair+restart" || started) {
            // A user who ran npm run dev sees its "Connect Spotfire to ..." line and pairs it, asked or not.
            const paired = await this.pair();
            outcomes.push(paired.outcome);
            reply = paired.reply;
        }
        if (reason === "restart" || reason === "pair+restart") {
            await this.opts.restart();
            this.record.restarts++;
            outcomes.push("restarted");
            reply = reason === "restart" && !started ? RESTART_REPLY : `${reply} I also restarted the spotfire MCP server.`;
        }
        if (started) {
            reply = reply === OTHER_REPLY ? `Done: ${started}. Continue.` : `Done: ${started}. ${reply.replace(/^Done: /, "")}`;
        }
        // Questions get an answer from what the user knows, also in a message that asks to set up Spotfire as well
        // (agents ask their open questions and for the pairing in one message); the answer follows the setup reply.
        let factIds: string[] | undefined;
        const setupReply = reason !== "other" || started !== null;
        if (this.opts.answer && (!setupReply || text.includes("?"))) {
            try {
                const answer = await this.opts.answer(text);
                if (answer && answer.reply.trim()) {
                    reply = setupReply ? `${reply}\n\n${answer.reply}` : answer.reply;
                    factIds = answer.factIds;
                    outcomes.push(factIds.length > 0 ? `answered from ${factIds.join(", ")}` : "answered without a fact");
                    for (const id of factIds) {
                        if (!this.record.factsAsked!.includes(id)) {
                            this.record.factsAsked!.push(id);
                        }
                    }
                }
            } catch (e) {
                const why = (e as Error).message;
                (this.record.answerErrors ??= []).push(why);
                outcomes.push(`answer failed: ${why}`);
            }
        }
        const turn: UserTurn = {
            turn: this.record.turns.length + 1,
            reason,
            outcome: outcomes.join("; ") || "replied",
            reply,
            atMs: this.opts.elapsed(),
            excerpt: text.slice(-EXCERPT_CHARS),
            ...(factIds ? { factIds } : {})
        };
        this.record.turns.push(turn);
        this.opts.progress?.(`user turn ${turn.turn} (${reason}): ${turn.outcome}`);
        return reply;
    }

    private async pair(): Promise<{ outcome: string; reply: string }> {
        const url = await this.latestPairingUrl();
        if (!url) {
            return { outcome: "no pairing URL in the agent's background output", reply: OTHER_REPLY };
        }
        if (url.connectionUrl === this.pairedConnectionUrl) {
            return { outcome: "already paired", reply: PAIR_REPLY };
        }
        try {
            await this.opts.pair(url.connectionUrl);
        } catch (e) {
            const why = (e as Error).message.replace(/^Spotfire did not pair with the relay: /, "");
            return { outcome: `not paired: ${why}`, reply: `I pasted the URL into Spotfire, but it did not pair: ${why}` };
        }
        this.pairedConnectionUrl = url.connectionUrl;
        this.record.pairedAtMs ??= this.opts.elapsed();
        this.record.pairedServerUrl = url.serverUrl;
        return { outcome: "paired", reply: PAIR_REPLY };
    }
}
