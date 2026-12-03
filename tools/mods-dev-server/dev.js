#!/usr/bin/env node

/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

//@ts-check

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

/** @param {string} script @param {string[]} args */
function start(script, ...args) {
    const child = spawn(process.execPath, [path.resolve(script), ...args], {
        stdio: ["inherit", "inherit", "inherit", "ipc"],
        env: { ...process.env, SPOTFIRE_MODS_DEV_PID: String(process.pid) }
    });
    child.on("error", error => {
        console.error("Could not start development process:", error.message);
        stop(1);
    });
    child.on("exit", (code, signal) => {
        if (!stopping) {
            console.error(`Development process stopped unexpectedly (${signal || code}).`);
            stop(code || 1);
        }
    });
    children.push(child);
    return child;
}

/** @type {import("node:child_process").ChildProcess[]} */
const children = [];
let stopping = false;
// The relay asks for this when `npm run dev:stop` is run in another terminal.
start(path.join(__dirname, "mcp.js"), "--dev", ...process.argv.slice(2))
    .on("message", message => message === "stop-request" && stop(0));
start("node_modules/@spotfire/mods-sdk/dist/index.js", "build", "--watch", "--debug");

// The scripts' types come from env.d.ts, which the first build writes. Checking before
// it exists reports errors that are not there.
const typesWaitStarted = Date.now();
const typesTimer = setInterval(() => {
    if (stopping) {
        clearInterval(typesTimer);
    } else if (fs.existsSync("env.d.ts") || Date.now() - typesWaitStarted > 30000) {
        clearInterval(typesTimer);
        start("node_modules/typescript/bin/tsc", "--watch", "--preserveWatchOutput");
    }
}, 100);
const interactive = process.stdin.isTTY && typeof process.stdin.setRawMode === "function";
const wasRaw = process.stdin.isRaw;
if (interactive) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", data => {
        for (const character of data.toString()) {
            if (character === "\u0003") {
                stop(0);
            } else if (character.toLowerCase() === "r" && children[0].connected) {
                children[0].send("renew-pairing");
            } else if (character.toLowerCase() === "k" && children[0].connected) {
                children[0].send("keep-test");
            }
        }
    });
}
/** @param {number} code */
function stop(code) {
    if (stopping) {
        return;
    }
    stopping = true;
    if (interactive) {
        process.stdin.setRawMode(!!wasRaw);
        process.stdin.pause();
    }
    process.exitCode = code;
    for (const [index, child] of children.entries()) {
        if (child.exitCode === null && child.signalCode === null) {
            if (index === 0 && child.connected) {
                child.send("stop");
            } else {
                child.kill();
            }
        }
    }
    if (process.connected) {
        process.disconnect();
    }
    // A child that doesn't end when asked would keep the session running: end it.
    setTimeout(() => {
        for (const child of children) {
            if (child.exitCode === null && child.signalCode === null) {
                child.kill("SIGKILL");
            }
        }
    }, 8000).unref();
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
process.on("SIGHUP", () => stop(0));
process.on("message", message => {
    if (message === "stop") {
        stop(0);
    }
});
