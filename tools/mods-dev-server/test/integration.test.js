//@ts-check

const fs = require("fs");
const os = require("os");
const path = require("path");
const puppeteer = require("puppeteer");
const assert = require("assert");

const { spawn } = require("child_process");

describe("CLI", function () {
    this.timeout(10000);

    it("should warn when no manifest is present in the root folder", async () => {
        const empty = fs.mkdtempSync(path.join(os.tmpdir(), "mods-dev-server-"));
        const server = cli(["cli.js", empty, "-p", "5556", "-o", "false"]);
        await server.match("Could not find a mod-manifest.json in the root directory", true, 5000);
    });

    it("should list the URL of each mod in a sub-folder", async () => {
        const server = cli(["cli.js", "test/multi-mod", "-p", "5558", "-o", "false"]);
        await server.match("http://127.0.0.1:5558/a/", true, 5000);
        await server.match("http://127.0.0.1:5558/b/", true, 5000);
    });
});

describe("Web socket connection", function () {
    it("should reload browser on file change", async function () {
        const server = cli(["cli.js", "test/test-files", "-p", "5555", "-o", "false"]);
        const browser = await puppeteer.launch();
        const page = await browser.newPage();

        await server.match('Serving "test/test-files" at http://127.0.0.1:5555');
        await page.goto("http://localhost:5555/");

        await assertContent(page, "My mod");
        await assertContent(page, "Live reload enabled.");

        // Modify the page in order to check that the page has reloaded later on.
        await page.evaluate(() => {
            document.body.innerText = "modified content";
        });

        // Validate that the content has changed.
        await assertContent(page, "modified content");

        // Trigger file change
        touchFile("/test-files/index.html");

        await server.match("Reloading 1 connected instance");
        await server.match("Mod manifest warning: 'does-not-exist.css' is not listed in the files list.");
        await Promise.all([server.match("GET /", true), page.waitForNavigation()]);
        await assertContent(page, "My mod");
    }).timeout(10000);

    it("should reload browser when file changes after server restart", async function () {
        let server = cli(["cli.js", "test/test-files", "-p", "5557", "-o", "false"]);
        /** @type {import("puppeteer").Browser | undefined} */
        let browser;
        try {
            browser = await puppeteer.launch();
            const page = await browser.newPage();
            let connections = 0;
            /** @type {(() => void) | undefined} */
            let notifyConnection;
            page.on("console", message => {
                if (message.text() === "Live reload enabled.") {
                    connections++;
                    notifyConnection?.();
                }
            });
            /** @param {number} count */
            async function waitForConnection(count) {
                if (connections >= count) return;
                await new Promise((resolve, reject) => {
                    const timer = setTimeout(() => {
                        notifyConnection = undefined;
                        reject(new Error(`Live reload connection ${count} did not open within 10 seconds.`));
                    }, 10000);
                    notifyConnection = () => {
                        if (connections >= count) {
                            clearTimeout(timer);
                            notifyConnection = undefined;
                            resolve(undefined);
                        }
                    };
                });
            }

            await server.match('Serving "test/test-files" at http://127.0.0.1:5557', true, 5000);
            await page.goto("http://localhost:5557/");
            await assertContent(page, "My mod");
            await waitForConnection(1);

            await server.stop();
            server = cli(["cli.js", "test/test-files", "-p", "5557", "-o", "false"]);
            await server.match('Serving "test/test-files" at http://127.0.0.1:5557', true, 5000);
            await waitForConnection(2);

            const navigation = page.waitForNavigation({ timeout: 10000 });
            touchFile("/test-files/main.css");
            await Promise.all([server.match("Reloading 1 connected instance", true, 5000), navigation]);
            await assertContent(page, "My mod");
        } finally {
            try {
                await browser?.close();
            } finally {
                await server.stop();
            }
        }
    }).timeout(45000);
});

/**
 * Assert that the current page contains the provided pattern.
 * @param {puppeteer.Page} page
 * @param {string} pattern
 */
async function assertContent(page, pattern) {
    let c = await page.content();
    assert.strictEqual(c.includes(pattern), true, `Pattern '${pattern}' not matching in, '${c}'`);
}

/**
 * Touch a file to trigger the file watcher.
 * @param {string} file
 */
function touchFile(file) {
    const filename = __dirname + file;
    const time = new Date();

    try {
        fs.utimesSync(filename, time, time);
    } catch (err) {
        fs.closeSync(fs.openSync(filename, "w"));
    }
}

/**
 * wrapper around a node.js process with the ability to match the output.
 *
 * @param {string[]} args
 */
function cli(args) {
    let output = "";
    /** @type {{ resolve: any; reject: any; promise: any; }} */
    let unwrappedPromise = null;
    /** @type {NodeJS.Timeout} */
    let timeout = null;
    /** @type {string | null}  */
    let pattern = null;
    let matchStart = 0;

    let child = spawn("node", args, {
        cwd: process.cwd()
    });
    const closed = new Promise((resolve) => child.once("close", resolve));

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
        output += chunk;

        if (pattern && output.slice(matchStart).includes(pattern)) {
            unwrappedPromise.resolve();
            clearTimeout(timeout);
        }
    });

    child.on("close", (code) => {
        clearTimeout(timeout);
        unwrappedPromise?.reject("CLI closed " + code);
    });

    child.on("error", (code) => {
        unwrappedPromise?.reject("CLI error " + code);
    });

    return {
        /**
         * Wait for the provided pattern to appear.
         * @param {string} _pattern
         * @param {boolean} backwards Whether or not to look back in the the output.
         * @param {number} ms number of milliseconds to wait for the pattern to appear
         */
        match(_pattern, backwards = true, ms = 1000) {
            unwrappedPromise = createUnwrappedPromise();
            pattern = _pattern;
            matchStart = backwards ? 0 : output.length;

            if (backwards && output.includes(_pattern)) {
                unwrappedPromise.resolve();
            } else {
                timeout = setTimeout(() => {
                    let err = `'${_pattern}' did not appear in ${ms}ms. Current output is:  '${output}'.`;
                    unwrappedPromise.reject(err);
                }, ms);
            }

            return unwrappedPromise.promise;
        },
        async stop() {
            if (child.exitCode === null && child.signalCode === null) {
                child.kill("SIGINT");
            }
            await closed;
        },
        output() {
            return output;
        }
    };
}

/** Helper to store the resolve and reject callbacks outside of the promise constructor. */
function createUnwrappedPromise() {
    let resolve;
    let reject;
    let promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });

    return { promise, resolve, reject };
}
