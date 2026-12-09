"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { WebSocket } = require("ws");
const devServer = require("../server");

describe("Live reload of a server of several mods", function () {
    this.timeout(15000);

    /** @type {string} */
    let root;
    /** @type {import("http").Server} */
    let server;
    /** @type {WebSocket} */
    let socket;
    /** @type {string[]} */
    let messages;

    beforeEach(async function () {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "mods-dev-server-"));
        fs.cpSync(path.join(__dirname, "multi-mod"), root, { recursive: true });
        fs.mkdirSync(path.join(root, "a", "src"));
        fs.writeFileSync(path.join(root, "a", "src", "main.ts"), "");
        const silent = { log() {}, error() {}, warn() {}, info() {} };
        server = devServer.start({ root, host: "127.0.0.1", port: 0, open: false, logger: silent });
        await once(server, "listening");

        messages = [];
        socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/live-reload`);
        socket.on("message", (data) => messages.push(data.toString()));
        await once(socket, "open");

        // Let the watcher finish its initial scan, and the reload that scan triggers, before changing files.
        await delay(1500);
    });

    afterEach(function () {
        socket.close();
        server.close();
        fs.rmSync(root, { recursive: true, force: true });
    });

    it("tells a client that connects which mods there are", function () {
        assert.equal(messages[0], modList("a", "b"));
    });

    it("tells the mods, before reloading, when a mod is added", async function () {
        messages = [];
        fs.mkdirSync(path.join(root, "c"));
        fs.copyFileSync(path.join(root, "a", "mod-manifest.json"), path.join(root, "c", "mod-manifest.json"));

        await waitFor(() => messages.includes("reload"));
        assert.deepEqual(messages, [modList("a", "b", "c"), "reload"]);
    });

    it("tells the mods when a mod is removed", async function () {
        messages = [];
        fs.rmSync(path.join(root, "b"), { recursive: true });

        await waitFor(() => messages.includes("reload"));
        assert.deepEqual(messages, [modList("a"), "reload"]);
    });

    it("lets a mod folder be renamed, and tells the mods", async function () {
        messages = [];
        fs.renameSync(path.join(root, "a"), path.join(root, "a2"));

        await waitFor(() => messages.includes("reload"));
        assert.deepEqual(messages, [modList("a2", "b"), "reload"]);
    });

    it("only reloads when a file of a mod changes", async function () {
        messages = [];
        fs.appendFileSync(path.join(root, "a", "main.js"), "\n");

        await waitFor(() => messages.includes("reload"));
        assert.deepEqual(messages, ["reload"]);
    });
});

describe("Live reload of a server of one mod", function () {
    it("does not tell a client that connects of any mods", async function () {
        const silent = { log() {}, error() {}, warn() {}, info() {} };
        const root = path.join(__dirname, "test-files");
        const server = devServer.start({ root, host: "127.0.0.1", port: 0, open: false, logger: silent });
        try {
            await once(server, "listening");
            const messages = [];
            const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/live-reload`);
            socket.on("message", (data) => messages.push(data.toString()));
            await once(socket, "open");
            await delay(200);
            socket.close();
            assert.deepEqual(messages, []);
        } finally {
            server.close();
        }
    });
});

/** @param {...string} folders */
function modList(...folders) {
    return JSON.stringify({ mods: folders.map((folder) => `/${folder}/mod-manifest.json`) });
}

/** @param {number} ms */
function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @param {() => boolean} condition */
async function waitFor(condition) {
    while (!condition()) {
        await delay(50);
    }
}
