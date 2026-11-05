/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import path from "node:path";

const READ_COMMANDS = new Set(["cat", "head", "tail", "less", "more", "nl", "gc", "get-content"]);
const REDIRECT = /^\d*(>>|>|<<|<)&?\d*/;

/**
 * Absolute paths of the files a shell command line reads with `cat`, `head`, `tail`, `less`, `more`, `nl` or
 * `Get-Content`, including `< file`. Follows `cd` with a literal path. Other commands are not interpreted, and
 * arguments with globs or variables are ignored.
 */
export function filesReadByShell(command: string, cwd: string): string[] {
    const files: string[] = [];
    let dir: string | null = cwd;
    for (const words of segments(stripHeredocs(command))) {
        const name = words[0]!.toLowerCase();
        if (name === "cd") {
            // `cd` alone or `cd -` goes somewhere unknown.
            const target = words[1] ?? "-";
            dir = dir !== null && isLiteral(target) && !target.startsWith("-") ? path.resolve(dir, target) : null;
            continue;
        }
        const reads = READ_COMMANDS.has(name);
        for (let i = 1; i < words.length; i++) {
            const word = words[i]!;
            const redirect = REDIRECT.exec(word);
            if (redirect) {
                let target = word.slice(redirect[0].length);
                if (target === "" && !redirect[0].includes("&")) {
                    target = words[++i] ?? "";
                }
                if (redirect[1] === "<") {
                    add(target);
                }
                continue;
            }
            if (reads && !word.startsWith("-") && !/^\d+$/.test(word)) {
                add(word);
            }
        }
    }
    return files;

    function add(file: string): void {
        if (file && isLiteral(file) && (dir !== null || path.isAbsolute(file))) {
            files.push(path.resolve(dir ?? "", file));
        }
    }
}

function isLiteral(word: string): boolean {
    return !/[*?[\]$`~{}]/.test(word);
}

/** Drops here-document bodies, so their lines are not read as commands. */
function stripHeredocs(command: string): string {
    const out: string[] = [];
    let terminator: string | null = null;
    for (const line of command.split(/\r?\n/)) {
        if (terminator !== null) {
            if (line.trim() === terminator) {
                terminator = null;
            }
            continue;
        }
        out.push(line);
        terminator = /<<-?\s*['"]?(\w+)['"]?/.exec(line)?.[1] ?? null;
    }
    return out.join("\n");
}

/** Splits at `;`, `&&`, `||`, `|`, `&` and newlines outside quotes, into words with the quotes removed. */
function segments(command: string): string[][] {
    const result: string[][] = [[]];
    let word = "";
    let inWord = false;
    let quote: string | null = null;
    const endWord = () => {
        if (inWord) {
            result.at(-1)!.push(word);
        }
        word = "";
        inWord = false;
    };
    for (const ch of command) {
        if (quote !== null) {
            if (ch === quote) {
                quote = null;
            } else {
                word += ch;
            }
        } else if (ch === "'" || ch === '"') {
            quote = ch;
            inWord = true;
        } else if (ch === "&" && /[<>]$/.test(word)) {
            word += ch;
        } else if (ch === ";" || ch === "|" || ch === "&" || ch === "\n") {
            endWord();
            if (result.at(-1)!.length > 0) {
                result.push([]);
            }
        } else if (/\s/.test(ch)) {
            endWord();
        } else {
            word += ch;
            inWord = true;
        }
    }
    endWord();
    return result.filter((s) => s.length > 0);
}
