/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

//@ts-check

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

/** Remembered Spotfire clients a server keeps; the least recently used is dropped for a new one. */
const maxRemembered = 20;

/**
 * @typedef {{ keyId: string, publicKey: { kty: "EC", crv: "P-256", x: string, y: string }, label: string,
 *   added: string, lastUsed: string }} RememberedClient
 */

/**
 * The text a Spotfire client signs to pair with a key it was remembered with: bound to this server, one challenge and
 * the address the client connected to.
 * @param {string} serverId
 * @param {string} nonce
 * @param {string} origin
 */
function resumeText(serverId, nonce, origin) {
    return `spotfire-mods-relay-resume\n${serverId}\n${nonce}\n${origin}`;
}

/**
 * The Spotfire clients that pair with this development server without asking the user: their public keys, with the
 * server's own ID. Nothing in the file is secret; the private keys stay in Spotfire.
 * @param {string} filename
 */
function openRemembered(filename) {
    /** @type {{ serverId: string, clients: RememberedClient[] }} */
    let state;
    try {
        const read = JSON.parse(fs.readFileSync(filename, "utf8"));
        if (typeof read?.serverId !== "string" || !Array.isArray(read.clients)) {
            throw new Error("Invalid remembered clients.");
        }
        state = read;
    } catch {
        // Written once a client is remembered: until then, no client can ask for this ID.
        state = { serverId: crypto.randomUUID(), clients: [] };
    }

    function save() {
        fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
        const temporary = `${filename}.${process.pid}.tmp`;
        fs.writeFileSync(temporary, JSON.stringify(state, null, 2), { mode: 0o600 });
        fs.renameSync(temporary, filename);
    }

    return {
        serverId: state.serverId,

        /**
         * Finds the client that signed `text` with the key it was remembered with, and notes that it was used.
         * @param {unknown} keyId
         * @param {string} text
         * @param {unknown} signature
         * @returns {RememberedClient | undefined}
         */
        verify(keyId, text, signature) {
            const client = state.clients.find(c => c.keyId === keyId);
            if (!client || typeof signature !== "string") {
                return undefined;
            }
            try {
                const key = crypto.createPublicKey({ key: client.publicKey, format: "jwk" });
                if (!crypto.verify("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" },
                    Buffer.from(signature, "base64url"))) {
                    return undefined;
                }
            } catch {
                return undefined;
            }
            client.lastUsed = new Date().toISOString();
            save();
            return client;
        },

        /**
         * Remembers a client's public key, an ECDSA P-256 key in JWK form.
         * @param {unknown} keyId
         * @param {unknown} publicKey
         * @param {unknown} label
         * @returns {RememberedClient | undefined} the client, or undefined when the key is not valid
         */
        add(keyId, publicKey, label) {
            if (typeof keyId !== "string" || !/^[\w-]{8,64}$/.test(keyId) || !publicKey || typeof publicKey !== "object") {
                return undefined;
            }
            const { kty, crv, x, y } = /** @type {Record<string, unknown>} */ (publicKey);
            if (kty !== "EC" || crv !== "P-256" || typeof x !== "string" || typeof y !== "string") {
                return undefined;
            }
            try {
                crypto.createPublicKey({ key: { kty, crv, x, y }, format: "jwk" });
            } catch {
                return undefined;
            }
            const now = new Date().toISOString();
            /** @type {RememberedClient} */
            const client = {
                keyId, publicKey: { kty, crv, x, y },
                label: typeof label === "string" && label ? label.slice(0, 100) : "Spotfire", added: now, lastUsed: now
            };
            state.clients = [...state.clients.filter(c => c.keyId !== keyId), client]
                .sort((a, b) => b.lastUsed.localeCompare(a.lastUsed))
                .slice(0, maxRemembered);
            save();
            return client;
        }
    };
}

module.exports = { openRemembered, resumeText };
