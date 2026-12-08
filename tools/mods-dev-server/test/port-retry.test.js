"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const http = require("node:http");
const path = require("node:path");
const { WebSocket } = require("ws");
const devServer = require("../server");

describe("Port already in use", function () {
    this.timeout(10000);

    it("serves live reload on the port it picks instead", async function () {
        const occupied = http.createServer().listen(0, "127.0.0.1");
        await once(occupied, "listening");
        const silent = { log() {}, error() {}, warn() {}, info() {} };
        const server = devServer.start({
            root: path.join(__dirname, "multi-mod"),
            host: "127.0.0.1",
            port: occupied.address().port,
            open: false,
            logger: silent
        });
        try {
            await new Promise(resolve => server.once("listening", resolve));
            const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/live-reload`);
            await once(socket, "open");
            socket.close();
        } finally {
            server.close();
            occupied.close();
        }
    });
});
