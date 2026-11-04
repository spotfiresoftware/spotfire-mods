/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

export interface SseEvent {
    event: string | null;
    id: string | null;
    data: string;
}

/** Incremental parser for a `text/event-stream` body. */
export class SseParser {
    private buffer = "";
    private event: string | null = null;
    private id: string | null = null;
    private data: string[] = [];

    constructor(private readonly onEvent: (e: SseEvent) => void) {}

    push(chunk: string): void {
        this.buffer += chunk;
        let nl: number;
        while ((nl = this.buffer.search(/\r\n|\r|\n/)) >= 0) {
            const line = this.buffer.slice(0, nl);
            // A lone trailing \r may be the first half of \r\n; wait for more input.
            if (this.buffer[nl] === "\r" && nl === this.buffer.length - 1) {
                return;
            }
            const sep = this.buffer.startsWith("\r\n", nl) ? 2 : 1;
            this.buffer = this.buffer.slice(nl + sep);
            this.line(line);
        }
    }

    end(): void {
        if (this.buffer.length > 0) {
            this.line(this.buffer);
            this.buffer = "";
        }
        this.dispatch();
    }

    private line(line: string): void {
        if (line === "") {
            this.dispatch();
            return;
        }
        if (line.startsWith(":")) {
            return;
        }
        const colon = line.indexOf(":");
        const field = colon < 0 ? line : line.slice(0, colon);
        let value = colon < 0 ? "" : line.slice(colon + 1);
        if (value.startsWith(" ")) {
            value = value.slice(1);
        }
        if (field === "data") {
            this.data.push(value);
        } else if (field === "event") {
            this.event = value;
        } else if (field === "id") {
            this.id = value;
        }
    }

    private dispatch(): void {
        if (this.data.length > 0) {
            this.onEvent({ event: this.event, id: this.id, data: this.data.join("\n") });
        }
        this.data = [];
        this.event = null;
    }
}
