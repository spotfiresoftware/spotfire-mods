/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { SseParser, type SseEvent } from "../src/sse.js";

function parse(chunks: string[]): SseEvent[] {
    const events: SseEvent[] = [];
    const parser = new SseParser((e) => events.push(e));
    chunks.forEach((c) => parser.push(c));
    parser.end();
    return events;
}

test("parses events split across chunks", () => {
    const events = parse(["event: mess", "age\nda", "ta: {\"a\":1}\n", "\n"]);
    assert.deepEqual(events, [{ event: "message", id: null, data: '{"a":1}' }]);
});

test("handles CRLF split between chunks, comments and multi-line data", () => {
    const events = parse([": ping\r\n\r\ndata: one\r", "\ndata: two\r\n\r\n", "data: three\n\n"]);
    assert.deepEqual(
        events.map((e) => e.data),
        ["one\ntwo", "three"]
    );
});

test("dispatches a final event without a trailing blank line", () => {
    assert.deepEqual(
        parse(["data: last"]).map((e) => e.data),
        ["last"]
    );
});
