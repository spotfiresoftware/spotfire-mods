//@ts-check

const http = require("http");
const fs = require("fs");
const path = require("path");

/**
 * Chokidar is a library for watching file changes on disk.
 */
const chokidar = require("chokidar");

/**
 * Connect is a small library for adding "middleware" support to http servers.
 */
const connect = require("connect");

/**
 * Compression is a middleware to compress http responses.
 */
const compression = require("compression");

/**
 * serve-static is a middle ware for responding with static files with correct content types.
 */
const serveStatic = require("serve-static");

/**
 * parseurl is the url parser used by serve-static. Using the same parser ensures that paths are checked the way they are served.
 */
const parseurl = require("parseurl");

/**
 * Web socket server library. Used for setting up connections to each instance.
 */
const ws = require("ws");

/**
 * Open is a library for opening applications. Here it is used to open the browser.
 */
const open = require("open");

/**
 * Colors is a library to support colored console output.
 */
const colors = require("colors/safe");

/**
 * Lodash is a utility library.
 */
const _ = require("lodash");

const package = require("./package.json");

const applicationJson = "application/json; charset=utf-8";

const injectHtml = fs.readFileSync(path.join(__dirname, "websocket.html"), { encoding: "utf8" });

const manifestName = "mod-manifest.json";
/** @type {import("./server").ServerSettings} */
const defaultSettings = {
    port: 8090,
    host: "127.0.0.1",
    open: true,
    root: ".",
    path: "/" + manifestName,
    allowProjectRoot: false
};

/**
 * @typedef {{ folder: string, externalResources: string[], files: string[] }} ModManifest
 */

module.exports.start = start;
module.exports.settings = Object.freeze(defaultSettings);
module.exports.findModFolders = findModFolders;

/**
 * Start the development server.
 * @param {import("./server").ServerSettings} settings
 * @returns {import("http").Server} the http server instance.
 */
function start(settings = {}) {
    const allowedOrigins = new Set();
    /** @type {Map<string, ModManifest | null>} */
    const manifests = new Map();

    let serverUrl = "";
    let wsServerUrl = "";

    settings = Object.assign({}, defaultSettings, settings);
    const logger = settings.logger || console;
    const rootDirectoryAbsolutePath = path.resolve(settings.root);

    if (!fs.existsSync(rootDirectoryAbsolutePath)) {
        throw `The path '${rootDirectoryAbsolutePath}' does not exist.`;
    }

    const app = connect();
    const serveStaticFiles = serveStatic(settings.root, { index: ["index.html", "index.htm"] });

    app.use(compression());
    app.use(cacheHeaders);
    app.use(cspHeaders);
    app.use(corsHeaders);
    app.use(preflight);

    // API endpoints for Spotfire. Those of a mod live in the mod's folder, so that one server can serve several mods.
    app.use(modEndpoints);
    app.use("/@spotfire/api/info", info);

    app.use(checkIfPartOfManifest);
    app.use(checkStaticPath);
    app.use(onlyWhenOriginIsSet(injectWebSocketSnippet(rootDirectoryAbsolutePath), logger));
    app.use(serveStaticFiles);
    app.use(modList);

    const server = http.createServer(app);
    const wss = new ws.WebSocketServer({ noServer: true });

    // Handle server startup errors
    server.on("error", (e) => {
        // @ts-ignore
        if (e.code === "EADDRINUSE" && settings.retryPort !== false) {
            let serverUrl = "http://" + settings.host + ":" + settings.port;
            logger.log(colors.yellow("%s is already in use. Trying another port."), serverUrl);
            // Not server.close(): it emits "close", which stops the live-reload sockets and the file watcher.
            setTimeout(function pickNewPort() {
                server.listen(0, settings.host);
            }, 500);
        } else {
            logger.error(colors.red(e.toString()));
            server.close();
        }
    });

    // Handle successful server
    server.on("listening", function () {
        let address = server.address();
        // @ts-ignore
        serverUrl = "http://" + address.address + ":" + address.port;
        // @ts-ignore
        wsServerUrl = "ws://" + address.address + ":" + address.port;
        logger.log(colors.green('Serving "%s" at %s'), settings.root, serverUrl);
        logMods();

        // Launch the default browser
        if (settings.open) {
            let { path: serverPath = "/" } = settings;
            serverPath = serverPath.startsWith("/") ? serverPath : "/" + serverPath;
            open.openApp(serverUrl + serverPath);
        }
    });

    // Upgrade event is used for setting up the web socket connection.
    server.on("upgrade", (request, socket, head) => {
        if (request.url != "/live-reload") {
            return;
        }

        wss.handleUpgrade(request, socket, head, (socket) => {
            wss.emit("connection", socket, request);
        });
    });

    // A client that connects, or reconnects after missing a change, is told the mods as they are now.
    wss.on("connection", (socket) => {
        const mods = listMods();
        if (mods) {
            socket.send(modListMessage(mods));
        }
    });

    server.listen(settings.port, settings.host);

    /** The manifest URLs of the mods the server lists, as of the last file change, to tell when they change. */
    let listedMods = listMods();

    const reloadInstances = _.debounce(() => {
        manifests.clear();
        const mods = listMods();
        const modsChanged = logModChanges(listedMods ?? [], mods ?? []);
        listedMods = mods;

        let openConnections = [...wss.clients].filter((client) => client.readyState == ws.OPEN);

        if (!openConnections.length) {
            logger.log(colors.yellow("File change detected but no connected instances"));
            return;
        }

        logger.log(`Reloading ${openConnections.length} connected instance${openConnections.length > 1 ? "s" : ""}.`);
        for (const client of openConnections) {
            // Sent before "reload", so that Spotfire learns of the mods without waiting for the mods to reload.
            if (modsChanged && mods) {
                client.send(modListMessage(mods));
            }

            client.send("reload");
        }
    }, 500);

    const ignored = settings.ignoreNodeModules ? /(^|[\\/])node_modules([\\/]|$)/ : /node_modules.*\.d\.ts$/;
    const logWatchError = (error) => logger.error(colors.red(`File watcher error: ${error}`));

    // A watch of each folder stops Windows from renaming or deleting the mod folders, so watch the root recursively.
    // On Linux, a recursive watch adds a watch for each folder anyway, and chokidar can skip the ignored ones.
    const watcher =
        process.platform === "linux"
            ? chokidar.watch(rootDirectoryAbsolutePath, { ignored }).on("all", reloadInstances).on("error", logWatchError)
            : fs
                  .watch(rootDirectoryAbsolutePath, { recursive: true }, (_event, file) => {
                      if (!file || !ignored.test(file)) {
                          reloadInstances();
                      }
                  })
                  .on("error", logWatchError);

    server.on("close", () => {
        reloadInstances.cancel();
        Promise.resolve(watcher.close()).catch((error) => logger.error("Could not close file watcher.", error));
        for (const client of wss.clients) {
            client.terminate();
        }
        wss.close();
    });

    return server;

    /**
     * Middleware to manage CSP headers.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    function cspHeaders(req, res, next) {
        if (req.method !== "GET") {
            next();
            return;
        }

        // Set same security headers in the development server as in the Spotfire runtime.
        res.setHeader(
            "content-security-policy",
            `sandbox allow-scripts; default-src 'self' 'unsafe-eval' 'unsafe-inline' blob: data: ${[
                ...allowedOrigins.values(),
                ...(nearestManifest(cleanUrl(req.url))?.externalResources ?? [])
            ].join(" ")} ${wsServerUrl}`
        );

        // CSP header used by older browsers where the CSP policy is not fully supported.
        res.setHeader("x-content-security-policy", "sandbox allow-scripts");

        next();
    }

    /**
     * Middleware to warn for files missing from the manifest of their mod.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    function checkIfPartOfManifest(req, res, next) {
        const url = cleanUrl(req.url);
        const manifest = nearestManifest(url);
        const file = manifest ? url.slice(manifest.folder.length) : "";
        if (manifest?.files.length && file !== manifestName && file !== "modProjectRoot" && !manifest.files.includes(file)) {
            logger.log(colors.yellow(`Mod manifest warning: '${url.slice(1)}' is not listed in the files list.`));
        }

        next();
    }

    /**
     * Logs where the mods are when the root folder has no manifest of its own.
     */
    function logMods() {
        if (fs.existsSync(path.join(rootDirectoryAbsolutePath, manifestName))) {
            return;
        }

        const folders = findModFolders(rootDirectoryAbsolutePath, 3);
        if (!folders.length && settings.mcpRelay) {
            logger.log("No mods in %s yet: Spotfire can connect to pair, and the mods appear when they are made.", rootDirectoryAbsolutePath);
            return;
        }
        if (!folders.length) {
            logger.log(
                colors.yellow("Could not find a mod-manifest.json in the root directory"),
                colors.yellow(rootDirectoryAbsolutePath)
            );
            return;
        }

        logger.log(colors.green("Serving %d mod%s. Connect Spotfire to the URL of each:"), folders.length, folders.length > 1 ? "s" : "");
        for (const folder of folders) {
            logger.log(colors.green("  %s%s"), serverUrl, folder);
        }
    }

    /**
     * Middleware that, when the root has no manifest of its own, answers its URL and its manifest URL with the
     * manifest URLs of the mods below it, so that Spotfire can connect to the server's URL.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    function modList(req, res, next) {
        const url = (req.url ?? "").split("?")[0];
        if (
            req.method !== "GET" ||
            (url !== "/" && url !== "/" + manifestName) ||
            fs.existsSync(path.join(rootDirectoryAbsolutePath, manifestName))
        ) {
            next();
            return;
        }

        const mods = listMods();
        // With the MCP relay, a workspace whose mods aren't made yet still lets Spotfire connect, and so pair: Spotfire
        // stops at a 404 before it pairs.
        if (!mods || (!mods.length && !settings.mcpRelay)) {
            next();
            return;
        }

        res.setHeader("Content-Type", applicationJson);
        res.end(modListMessage(mods));
    }

    /**
     * Lists the manifest URLs of the mods below the root, or returns null when the root has a manifest of its own.
     *
     * @returns {string[] | null}
     */
    function listMods() {
        if (fs.existsSync(path.join(rootDirectoryAbsolutePath, manifestName))) {
            return null;
        }

        return findModFolders(rootDirectoryAbsolutePath, 3).map((folder) => folder + manifestName);
    }

    /**
     * Logs the mods that were added to or removed from the list of mods.
     *
     * @param {string[]} before
     * @param {string[]} after
     * @returns {boolean} Whether the list changed.
     */
    function logModChanges(before, after) {
        const added = _.difference(after, before);
        const removed = _.difference(before, after);
        for (const mod of added) {
            logger.log(colors.green("Mod added: %s%s"), serverUrl, mod.slice(0, -manifestName.length));
        }

        for (const mod of removed) {
            logger.log(colors.yellow("Mod removed: %s%s"), serverUrl, mod.slice(0, -manifestName.length));
        }

        return added.length > 0 || removed.length > 0;
    }

    /**
     * Finds the manifest of the mod a URL path belongs to: the nearest mod-manifest.json in its folder or above it.
     *
     * @param {string} url
     * @returns {ModManifest | null}
     */
    function nearestManifest(url) {
        let folder = url.slice(0, url.lastIndexOf("/") + 1);
        while (folder) {
            if (!manifests.has(folder)) {
                manifests.set(folder, readManifest(folder));
            }

            const manifest = manifests.get(folder);
            if (manifest || folder === "/") {
                return manifest ?? null;
            }

            folder = folder.slice(0, folder.lastIndexOf("/", folder.length - 2) + 1);
        }

        return null;
    }

    /**
     * Reads the manifest in a URL folder such as /mods/a/, or returns null when there is none.
     *
     * @param {string} folder
     * @returns {ModManifest | null}
     */
    function readManifest(folder) {
        const directory = resolveFolder(folder);
        if (!directory) {
            return null;
        }

        try {
            const json = JSON.parse(fs.readFileSync(path.join(directory, manifestName), { encoding: "utf-8" }));
            const files = [...(json.files || []), json.icon];

            // Agents share the same shape as scripts, both declare a file and an optional icon.
            for (const script of [...(json.scripts || []), ...(json.agents || [])]) {
                if (script.file) {
                    files.push(script.file);
                }

                if (script.icon) {
                    files.push(script.icon);
                }
            }

            if (json.skills) {
                for (const skill of json.skills) {
                    if (skill.icon) {
                        files.push(skill.icon);
                    }

                    // The instructions are implicitly read from the skill folder. Any references
                    // and assets are listed in the files list like all other resources.
                    if (skill.id) {
                        files.push(`skills/${skill.id}/SKILL.md`);
                    }
                }
            }

            return { folder, externalResources: json.externalResources || [], files };
        } catch (err) {
            if (err.code === "ENOENT" || err.code === "ENOTDIR") {
                return null;
            }

            logger.error("Could not read mod manifest:", err.message);
            return { folder, externalResources: [], files: [] };
        }
    }

    /**
     * Resolves a URL folder such as /mods/a/ to its directory, or returns null when it is outside the served root.
     *
     * @param {string} folder
     */
    function resolveFolder(folder) {
        let decoded;
        try {
            decoded = decodeURIComponent(folder);
        } catch {
            return null;
        }

        const directory = path.resolve(rootDirectoryAbsolutePath, `.${decoded}`);
        const relative = path.relative(rootDirectoryAbsolutePath, directory);
        return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) ? null : directory;
    }

    /**
     * Middleware for the endpoints Spotfire calls in the folder of a mod: its snapshot and, when allowed, its project
     * root, which lets Spotfire map the scripts of action mods back to their sources when debugging.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    function modEndpoints(req, res, next) {
        const match = /^(\/(?:.*\/)?)(@spotfire\/api\/snapshot|modProjectRoot)$/.exec(cleanUrl(req.url));
        const directory = match && resolveFolder(match[1]);
        if (!match || !directory || (match[2] === "modProjectRoot" && !settings.allowProjectRoot)) {
            next();
            return;
        }

        if (match[2] === "modProjectRoot") {
            res.setHeader("Content-Type", "text/plain; charset=UTF-8");
            res.write(directory);
            res.end();
            return;
        }

        snapshot(req, res, directory);
    }

    /**
     * Middleware to manage CORS headers.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    function corsHeaders(req, res, next) {
        const isCorsRequest = req.headers.origin != undefined;
        const requestFromOutsideSandbox = req.headers.origin != "null";

        // Prevent CORS requests from the sandboxed iframe. E.g module loading will not work in embedded mode.
        if (isCorsRequest && requestFromOutsideSandbox) {
            allowedOrigins.add(req.headers.origin);

            res.setHeader("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.setHeader("Access-Control-Allow-Private-Network", "true");
        }

        next();
    }

    /**
     * Middleware for handling preflight requests.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    function preflight(req, res, next) {
        if (req.method === "OPTIONS") {
            res.statusCode = 204;
            res.end();
        } else {
            next();
        }
    }

    /**
     * Prevent static file requests from resolving outside the project root through, direct or via symlinks.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    function checkStaticPath(req, res, next) {
        let requestPath;
        try {
            requestPath = decodeURIComponent(parseurl(req)?.pathname || "");
        } catch (e) {
            res.statusCode = 404;
            res.end();
            return;
        }

        if (!requestPath.startsWith("/")) {
            res.statusCode = 404;
            res.end();
            return;
        }

        const absoluteFilePath = path.resolve(rootDirectoryAbsolutePath, `.${requestPath}`);

        // serve-static serves the first index file that is not a directory.
        const indexFilePath =
            requestPath.endsWith("/") &&
            ["index.html", "index.htm"]
                .map((indexFile) => path.join(absoluteFilePath, indexFile))
                .find((filePath) => fs.existsSync(filePath) && !fs.statSync(filePath).isDirectory());

        if (
            !isPathWithinRoot(rootDirectoryAbsolutePath, absoluteFilePath) ||
            (indexFilePath && !isPathWithinRoot(rootDirectoryAbsolutePath, indexFilePath))
        ) {
            res.statusCode = 404;
            res.end();
            return;
        }

        next();
    }

    /**
     * Takes a snapshot of the files of the mod in a directory.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {string} directory
     */
    function snapshot(req, res, directory) {
        if (
            !req.method ||
            req.method !== "POST" ||
            (req.headers["content-type"] ?? "").toLowerCase() !== applicationJson
        ) {
            res.statusCode = 400;
            res.setHeader("Content-Type", applicationJson);
            res.write(
                JSON.stringify({
                    title: "Invalid request",
                    message: "Expected request with method 'POST' and Content-Type 'application/json; charset=UTF-8'."
                })
            );
            res.end();
            return;
        }

        let body = "";
        req.setEncoding("utf-8");
        req.on("data", (chunk) => {
            if (typeof chunk === "string") {
                body += chunk;
            }
        });
        req.on("end", () => {
            res.setHeader("Content-Type", applicationJson);

            try {
                /**
                 * @type {{filePaths?: string[]}}
                 */
                const manifestFiles = JSON.parse(body);
                if (!manifestFiles.filePaths) {
                    throw new Error("Missing property 'filePaths'");
                }

                res.write(JSON.stringify(takeSnapshot(directory, manifestFiles.filePaths)));
            } catch (e) {
                res.statusCode = 400;
                res.write(
                    JSON.stringify({
                        title: "Invalid JSON payload",
                        message: "The JSON payload does not follow expected schema '{ filePaths: string[] }'.",
                        error: `${e}`
                    })
                );
            } finally {
                res.end();
            }
        });
    }
    /**
     * Middleware for querying info about the dev server.
     *
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    function info(req, res, next) {
        res.setHeader("Content-Type", applicationJson);
        res.write(
            JSON.stringify({
                version: package.version,
                allowProjectRoot: settings.allowProjectRoot,
                capabilities: {
                    developmentConnection: 1,
                    modsChanged: 1,
                    ...(settings.mcpRelay ? { mcpRelay: 2, mcpPairingRequest: 1, mcpPairingRemember: 1 } : {})
                }
            })
        );
        res.end();
    }
}

/**
 * Only use the middleware if no origin is set to prevent the middleware to be invoked in an ajax call.
 * @param {any} middleware
 */
function onlyWhenOriginIsSet(middleware, logger) {
    /**
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    return function (req, res, next) {
        if (req.method == "GET") {
            logger.log("GET", req.url);
        }

        if (req.headers.origin) {
            next();
        } else {
            middleware(req, res, next);
        }
    };
}

/**
 * Inject the web socket snippet in html pages.
 * @param {string} rootDirectory Absolute path.
 */
function injectWebSocketSnippet(rootDirectory) {
    /**
     * @param {connect.IncomingMessage} req
     * @param {http.ServerResponse} res
     * @param {connect.NextFunction} next
     */
    return function (req, res, next) {
        let url = cleanUrl(req.url);

        // Ignore files other than index.html and folder traversals.
        if (!url.endsWith("/index.html") || url.includes("..")) {
            next();
            return;
        }

        // Read the same decoded path that checkStaticPath has verified is within the project root.
        let filePath = path.join(rootDirectory, decodeURIComponent(url));

        if (!fs.existsSync(filePath)) {
            next();
            return;
        }

        let file = fs.readFileSync(filePath, { encoding: "utf8" });

        file = file.replace("</body>", injectHtml + "</body>");
        res.setHeader("Content-Type", "text/html; charset=UTF-8");
        res.write(file);
        res.end();
    };
}

function cleanUrl(url = "") {
    // Remove any query params and fragments, and reduce absolute urls to their path, the same way as serve-static.
    url = parseurl({ url })?.pathname || "";

    if (url.endsWith("/")) {
        url += "index.html";
    }

    return url;
}

/**
 * Middleware to manage caching.
 * Turn off caching on everything to avoid stale CSP headers etc. in the browser.
 * This also ensures that the dev server can inject its websocket snippet in .html pages it serves to the mod iframe.
 *
 * @param {connect.IncomingMessage} req
 * @param {http.ServerResponse} res
 * @param {connect.NextFunction} next
 */
function cacheHeaders(req, res, next) {
    res.setHeader("Cache-Control", "no-store");
    next();
}

/**
 * The list of mods, as answered at the root URL and sent on the live reload socket.
 * @param {string[]} mods The manifest URLs of the mods.
 */
function modListMessage(mods) {
    return JSON.stringify({ mods });
}

/**
 * Lists the folders, as URL paths such as /mods/a/, that hold a mod-manifest.json below a directory.
 * @param {string} directory
 * @param {number} depth
 * @param {string} folder
 * @returns {string[]}
 */
function findModFolders(directory, depth, folder = "/") {
    /** @type {string[]} */
    const found = [];
    let entries;
    try {
        entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
        return found;
    }

    for (const entry of entries) {
        if (!entry.isDirectory() || entry.name === "node_modules" || entry.name.startsWith(".")) {
            continue;
        }

        const child = path.join(directory, entry.name);
        const childFolder = `${folder}${encodeURIComponent(entry.name)}/`;
        if (fs.existsSync(path.join(child, manifestName))) {
            found.push(childFolder);
        } else if (depth > 1) {
            found.push(...findModFolders(child, depth - 1, childFolder));
        }
    }

    return found;
}

/**
 * Records the modified time (ms since UNIX epoch) of the requested files, relative to the folder of their mod.
 * A mod has no files outside its folder, so such paths are rejected.
 * @param {string} directory
 * @param {string[]} filePaths
 */
function takeSnapshot(directory, filePaths) {
    /**
     * @type {[string, number][]}
     */
    const snapshot = [];
    for (const filePath of filePaths) {
        const absoluteFilePath = path.resolve(directory, filePath);
        if (!isPathWithinRoot(directory, absoluteFilePath)) {
            throw new Error(`File path '${filePath}' is outside the mod folder.`);
        }

        try {
            snapshot.push([filePath, fs.statSync(absoluteFilePath).mtimeMs]);
        } catch (e) {
            snapshot.push([filePath, 0]);
        }
    }
    return { snapshot: snapshot };
}

/**
 * Check that a path is within the root directory, also after resolving symlinks. Paths that do not exist
 * are only checked as written since there are no symlinks to resolve.
 * @param {string} rootDirectory
 * @param {string} filePath Absolute path.
 * @returns {boolean}
 */
function isPathWithinRoot(rootDirectory, filePath) {
    /** @param {string} root @param {string} file */
    const isWithin = (root, file) => {
        const relativeFilePath = path.relative(root, file);
        return (
            relativeFilePath === "" ||
            (relativeFilePath !== ".." &&
                !relativeFilePath.startsWith(`..${path.sep}`) &&
                !path.isAbsolute(relativeFilePath))
        );
    };

    if (!isWithin(rootDirectory, filePath)) {
        return false;
    }

    try {
        return isWithin(fs.realpathSync(rootDirectory), fs.realpathSync(filePath));
    } catch (e) {
        return true;
    }
}
