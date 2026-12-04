/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// The simulated user's answers to the agent's questions, from the facts a task's `user.knows` lists: the business
// expert who asked for the work knows the business, not the code. Asked through the judge's backend.
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tail } from "./fsUtil.js";
import type { JudgeBackend } from "./judge.js";
import type { UserFact } from "./types.js";

export interface UserAnswer {
    reply: string;
    /** The facts the reply used. */
    factIds: string[];
}

/** Answers the agent's turn-ending message; throws why it could not. Null: nothing to answer. */
export type Answerer = (message: string) => Promise<UserAnswer | null>;

export const UNKNOWN_REPLY = "I don't know; use your judgement and note the assumption";

/** How much of the end of the agent's message the user reads. */
const MAX_MESSAGE_CHARS = 4000;

export const USER_ANSWER_SYSTEM = `You are the business user who asked a coding agent for a piece of work: a domain \
expert, not a programmer. The agent ended its turn with a message that asks you something. Reply as that user:
- Answer only the questions the message asks, briefly, in plain business language.
- Use ONLY the facts listed under "What you know". For any question they don't cover, say "${UNKNOWN_REPLY}".
- Never give technical, code or Spotfire API instructions, and never choose implementation details for the agent.
- Never volunteer facts that the message didn't ask about.
- Requests to start the development server, pair Spotfire or restart an MCP server are handled separately: don't \
answer them. If the message asks you nothing else, return an empty reply.
- End by telling the agent to continue.
Return your reply and the ids of the facts it uses (an empty list when it uses none).`;

export function userAnswerPrompt(message: string, taskPrompt: string, facts: UserFact[]): string {
    return [
        "# What you asked the agent for",
        "",
        taskPrompt.trim(),
        "",
        "# What you know",
        "",
        ...facts.map((f) => `- \`${f.id}\`: ${f.fact.trim()}`),
        "",
        "# The agent's message (its end)",
        "",
        tail(message.trim(), MAX_MESSAGE_CHARS),
        ""
    ].join("\n");
}

export function userAnswerSchema(facts: UserFact[]): object {
    return {
        type: "object",
        properties: {
            reply: { type: "string" },
            factIds: { type: "array", items: { type: "string", enum: facts.map((f) => f.id) } }
        },
        required: ["reply", "factIds"],
        additionalProperties: false
    };
}

/** Validates the model's answer; unknown fact ids are an error, repeated ones are dropped. */
export function parseUserAnswer(answer: unknown, facts: UserFact[]): UserAnswer {
    const o = (answer ?? {}) as { reply?: unknown; factIds?: unknown };
    if (typeof o.reply !== "string") {
        throw new Error(`the answer has no reply: ${tail(JSON.stringify(answer) ?? "", 200)}`);
    }
    if (!Array.isArray(o.factIds) || o.factIds.some((id) => typeof id !== "string")) {
        throw new Error(`the answer has no list of fact ids: ${tail(JSON.stringify(answer), 200)}`);
    }
    const unknown = (o.factIds as string[]).filter((id) => !facts.some((f) => f.id === id));
    if (unknown.length > 0) {
        throw new Error(`the answer names unknown facts: ${unknown.join(", ")}`);
    }
    return { reply: o.reply.trim(), factIds: [...new Set(o.factIds as string[])] };
}

/** Answers from `facts` with `model` through `backend`, in a fresh folder under `workRoot` for each answer. */
export function factAnswerer(opts: {
    facts: UserFact[];
    taskPrompt: string;
    backend: JudgeBackend;
    model: string | null;
    workRoot: string;
}): Answerer {
    return async (message) => {
        if (!opts.model) {
            throw new Error("no model to answer with: set judge.model (or user.model) in the experiment");
        }
        await mkdir(opts.workRoot, { recursive: true });
        const workDir = await mkdtemp(path.join(opts.workRoot, "user-answer-"));
        try {
            const reply = await opts.backend({
                system: USER_ANSWER_SYSTEM,
                prompt: userAnswerPrompt(message, opts.taskPrompt, opts.facts),
                schema: userAnswerSchema(opts.facts),
                model: opts.model,
                workDir
            });
            if (reply.error) {
                throw new Error(reply.error);
            }
            return parseUserAnswer(reply.answer, opts.facts);
        } finally {
            await rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }).catch(() => {});
        }
    };
}
