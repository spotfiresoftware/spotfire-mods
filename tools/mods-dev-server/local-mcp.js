/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

//@ts-check

const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

/** @param {string} root */
function statePath(root) {
    let project = fs.realpathSync(root);
    if (process.platform === "win32") {
        project = project.toLowerCase();
    }
    const directory = path.join(os.homedir(), ".spotfire-mods-relay");
    const relative = path.relative(project, directory);
    if (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
        throw new Error("Relay state must be outside the served project directory.");
    }
    const hash = crypto.createHash("sha256").update(project).digest("hex");
    return path.join(directory, hash);
}

/** @param {string} prefix */
function activeStates(prefix) {
    let names;
    try {
        names = fs.readdirSync(path.dirname(prefix));
    } catch (error) {
        if (error.code === "ENOENT") {
            return [];
        }
        throw error;
    }
    const pattern = new RegExp(`^${path.basename(prefix)}-(\\d+)\\.json$`);
    return names.flatMap(name => {
        const match = pattern.exec(name);
        if (!match) {
            return [];
        }
        const pid = Number(match[1]);
        try {
            process.kill(pid, 0);
        } catch (error) {
            if (error.code === "ESRCH") {
                return [];
            }
            if (error.code !== "EPERM") {
                throw error;
            }
        }
        return [path.join(path.dirname(prefix), name)];
    });
}

/** @param {string} directoryPath */
function checkDirectory(directoryPath) {
    const directory = fs.lstatSync(directoryPath);
    if (!directory.isDirectory() || directory.isSymbolicLink()
        || (process.platform !== "win32" && ((directory.mode & 0o077) !== 0 || directory.uid !== process.getuid()))) {
        throw new Error("Relay state directory must be private and not a symbolic link.");
    }
}

/**
 * @param {string} root
 * @param {(socket: import("node:net").Socket) => Promise<void>} connected
 * @param {Console} logger
 */
async function listen(root, connected, logger) {
    const prefix = statePath(root);
    const filename = `${prefix}-${process.pid}.json`;
    fs.mkdirSync(path.dirname(prefix), { recursive: true, mode: 0o700 });
    checkDirectory(path.dirname(prefix));
    if (activeStates(prefix).length) {
        throw new Error("A development relay is already running for this project.");
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expected = Buffer.from(token);
    const sockets = new Set();
    const server = net.createServer(socket => {
        sockets.add(socket);
        socket.on("close", () => sockets.delete(socket));
        socket.on("error", error => logger.error("Local MCP connection error:", error.message));
        socket.setTimeout(5000, () => socket.destroy());
        let buffer = Buffer.alloc(0);
        /** @param {Buffer} chunk */
        const authenticate = chunk => {
            buffer = Buffer.concat([buffer, chunk]);
            const end = buffer.indexOf(10);
            if (end < 0 && buffer.length <= 128) {
                return;
            }
            socket.pause();
            socket.removeListener("data", authenticate);
            const supplied = end < 0 ? Buffer.alloc(0) : buffer.subarray(0, end);
            if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
                socket.destroy();
                return;
            }
            socket.setTimeout(0);
            const remaining = buffer.subarray(end + 1);
            if (remaining.length) {
                socket.unshift(remaining);
            }
            socket.write("ok\n");
            connected(socket).then(() => socket.resume(), error => {
                logger.error("Could not attach MCP client:", error.message);
                socket.destroy();
            });
        };
        socket.on("data", authenticate);
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            server.removeListener("error", reject);
            resolve(undefined);
        });
    });
    server.on("error", error => logger.error("Local MCP server error:", error.message));
    const address = server.address();
    if (!address || typeof address === "string") {
        server.close();
        throw new Error("Local MCP endpoint has no TCP address.");
    }
    let written = false;
    try {
        fs.writeFileSync(filename, JSON.stringify({ pid: process.pid, port: address.port, token }), { flag: "wx", mode: 0o600 });
        written = true;
        if (activeStates(prefix).length !== 1) {
            throw new Error("Another development relay started for this project at the same time.");
        }
    } catch (error) {
        if (written) {
            fs.unlinkSync(filename);
        }
        server.close();
        throw error;
    }
    return () => {
        for (const socket of sockets) {
            socket.destroy();
        }
        server.close();
        try {
            fs.unlinkSync(filename);
        } catch (error) {
            logger.error("Could not remove relay state:", error.message);
        }
    };
}

/** @param {string} root */
function attach(root) {
    const prefix = statePath(root);
    try {
        checkDirectory(path.dirname(prefix));
    } catch (error) {
        if (error.code === "ENOENT") {
            throw new Error("No development server is running. Run npm run dev in the project first.");
        }
        throw error;
    }
    const filenames = activeStates(prefix);
    if (filenames.length === 0) {
        throw new Error("No development server is running. Run npm run dev in the project first.");
    }
    if (filenames.length !== 1) {
        throw new Error("More than one development relay is running for this project.");
    }
    const filename = filenames[0];
    let state;
    try {
        const stat = fs.lstatSync(filename);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096
            || (process.platform !== "win32" && ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid()))) {
            throw new Error("Relay state file is not private.");
        }
        state = JSON.parse(fs.readFileSync(filename, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") {
            throw new Error("No development server is running. Run npm run dev in the project first.");
        }
        throw error;
    }
    const expectedPid = Number(/-(\d+)\.json$/.exec(filename)?.[1]);
    if (state.pid !== expectedPid || !Number.isInteger(state.port) || state.port < 1 || state.port > 65535
        || typeof state.token !== "string" || !/^[a-f0-9]{64}$/.test(state.token)) {
        throw new Error("Invalid relay state file.");
    }
    const socket = net.createConnection({ host: "127.0.0.1", port: state.port });
    socket.setTimeout(5000, () => socket.destroy(new Error("Local MCP connection timed out.")));
    let authenticated = false;
    let failed = false;
    socket.on("error", error => {
        failed = true;
        console.error("Could not connect to the development server:", error.message);
        process.exitCode = 1;
    });
    socket.once("close", () => {
        if (!authenticated && !failed) {
            console.error("Could not connect to the development server: connection closed.");
            process.exitCode = 1;
        }
        process.stdin.unpipe(socket);
        process.stdin.pause();
    });
    socket.once("connect", () => socket.write(`${state.token}\n`));
    let response = Buffer.alloc(0);
    /** @param {Buffer} chunk */
    const authenticate = chunk => {
        response = Buffer.concat([response, chunk]);
        const end = response.indexOf(10);
        if (end < 0 && response.length <= 128) {
            return;
        }
        socket.removeListener("data", authenticate);
        if (end < 0 || response.subarray(0, end).toString() !== "ok") {
            socket.destroy(new Error("Local MCP authentication failed."));
            return;
        }
        authenticated = true;
        socket.setTimeout(0);
        const remaining = response.subarray(end + 1);
        if (remaining.length) {
            process.stdout.write(remaining);
        }
        socket.pipe(process.stdout);
        process.stdin.pipe(socket);
        process.stdin.once("end", () => socket.end());
    };
    socket.on("data", authenticate);
}

module.exports = { listen, attach };
