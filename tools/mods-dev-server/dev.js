#!/usr/bin/env node

/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

//@ts-check

const { spawn } = require("node:child_process");
const path = require("node:path");

const children = [
    [path.join(__dirname, "mcp.js"), "--dev", ...process.argv.slice(2)],
    ["node_modules/@spotfire/mods-sdk/dist/index.js", "build", "--watch", "--debug"],
    ["node_modules/typescript/bin/tsc", "--watch"]
].map(([script, ...args]) => spawn(process.execPath, [path.resolve(script), ...args], {
    stdio: ["inherit", "inherit", "inherit", "ipc"]
}));

let stopping = false;
/** @param {number} code */
function stop(code) {
    if (stopping) {
        return;
    }
    stopping = true;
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
}

for (const child of children) {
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
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
process.on("message", message => {
    if (message === "stop") {
        stop(0);
    }
});
