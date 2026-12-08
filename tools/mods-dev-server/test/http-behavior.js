const test = require("supertest");

const path = require("path");
const fs = require("fs");

const mainCss = fs.readFileSync(path.join(__dirname, "test-files", "main.css"), { encoding: "utf8" });
const indexHtml = fs.readFileSync(path.join(__dirname, "test-files", "index.html"), { encoding: "utf8" });

const devServer = require("../server").start({
    root: path.join(__dirname, "test-files"),
    open: false
});

describe("basic get requests", function () {
    it("should respond with index.html and html content type", function (done) {
        test(devServer)
            .get("/")
            .expect("Content-Type", "text/html; charset=UTF-8")
            .expect(/My mod/i)
            .expect(200, done);
    });

    it("should respond with index.html and html content type", function (done) {
        test(devServer)
            .get("/index.html")
            .expect("Content-Type", "text/html; charset=UTF-8")
            .expect(/My mod/i)
            .expect(200, done);
    });

    it("should respond with index.html and html content type", function (done) {
        test(devServer)
            .get("/index.html?apa=bepa")
            .expect("Content-Type", "text/html; charset=UTF-8")
            .expect(/My mod/i)
            .expect(200, done);
    });
    
    it("should respond with index.html and html content type", function (done) {
        test(devServer)
            .get("/index.html#apa=bepa")
            .expect("Content-Type", "text/html; charset=UTF-8")
            .expect(/My mod/i)
            .expect(200, done);
    });

    it("should respond with 404", function (done) {
        test(devServer).get("/../../../index.html?apa=bepa").expect(404, done);
    });

    it("should respond with 404", function (done) {
        test(devServer).get("/../http-behavior.js").expect(404, done);
    });

    it("should respond with manifest with json type", function (done) {
        test(devServer)
            .get("/mod-manifest.json")
            .expect("Content-Type", "application/json; charset=utf-8")
            .expect(/1.0/i)
            .expect(200, done);
    });

    it("should respond with css with CSS type", function (done) {
        test(devServer)
            .get("/main.css")
            .expect("Content-Type", "text/css; charset=utf-8")
            .expect(/margin: 0/i)
            .expect(200, done);
    });

    it("should respond with icon and xml type", function (done) {
        test(devServer).get("/icon.svg").expect("Content-Type", "image/svg+xml").expect(200, done);
    });
});

describe("Code injection", function () {
    it("should have injected script", function (done) {
        test(devServer)
            .get("/")
            .expect(/My mod/i)
            .expect(/live reload enabled/i)
            .expect(200, done);
    });
    
    it("should have injected script", function (done) {
        test(devServer)
            .get("/index.html?apa=bepa")
            .expect(/My mod/i)
            .expect(/live reload enabled/i)
            .expect(200, done);
    });

    it("should not inject script in css file", function (done) {
        test(devServer).get("/main.css").expect(mainCss).expect(200, done);
    });

    it("should not inject script when origin is set", function (done) {
        test(devServer).get("/index.html").set("origin", "http://localhost:8080").expect(indexHtml).expect(200, done);
    });
});

describe("CORS handling", function () {
    it("Should allow * CORS request when origin is set", function (done) {
        test(devServer)
            .get("/index.html")
            .set("Origin", "http://localhost:8080")
            .expect(function (res) {
                if (res.headers["access-control-allow-origin"] != "*") {
                    throw new Error("CORS header should be *, but was: " + res.headers["access-control-allow-origin"]);
                }
            })
            .expect(200, done);
    });

    it("Should not allow CORS request when origin is null", function (done) {
        test(devServer)
            .get("/index.html")
            .set("Origin", "null")
            .expect(function (res) {
                if (res.headers["access-control-allow-origin"]) {
                    throw new Error("CORS header should not exist");
                }
            })
            .expect(200, done);
    });
});

describe("Cache handling", function () {
    it("should disable caching", function (done) {
        test(devServer)
            .get("/index.html")
            .set("Origin", "http://localhost:8080")
            .expect("cache-control", "no-store")
            .expect(200, done);
    });
});

describe("CSP headers", function () {
    it("should add external resources to CSP header", function (done) {
        test(devServer)
            .get("/index.html")
            .expect((res) => {
                if (!res.headers["content-security-policy"].includes("http://example.com")) {
                    throw new Error("Missing allowed domain in CSP.");
                }
                
                if (!res.headers["content-security-policy"].includes("http://cdn.example.com")) {
                    throw new Error("Missing allowed domain in CSP.");
                }
            })
            .expect(200, done);
    });

    it("should add ajax origins to CSP header", function (done) {
        test(devServer)
            .get("/index.html")
            .set("Origin", "http://localhost:8090")
            .expect((res) => {
                if (res.headers["content-security-policy"].includes("http://localhost:8090")) {
                    throw new Error("Missing domain set via origin header in CSP.");
                }
            })
            .expect(200, done);
    });
});

describe("multiple instances", function () {
    it("should add external resources to CSP header", function (done) {
        const devServer2 = require("../server").start({
            root: path.join(__dirname, "test-files"),
            open: false
        });

        test(devServer2)
            .get("/index.html")
            .expect("Content-Type", "text/html; charset=UTF-8")
            .expect(/My mod/i)
            .expect(200, done);
    });
});

describe("several mods in one server", function () {
    const multiModServer = require("../server").start({
        root: path.join(__dirname, "multi-mod"),
        open: false,
        port: 0,
        allowProjectRoot: true
    });

    after(() => multiModServer.close());

    it("uses the external resources of the mod a file belongs to in the CSP header", function (done) {
        test(multiModServer)
            .get("/a/index.html")
            .expect((res) => {
                const csp = res.headers["content-security-policy"];
                if (!csp.includes("http://a.example.com") || csp.includes("http://b.example.com")) {
                    throw new Error(`Expected only mod a's external resources in CSP: ${csp}`);
                }
            })
            .expect(200, done);
    });

    it("takes the snapshot of a mod relative to its folder", function (done) {
        test(multiModServer)
            .post("/b/@spotfire/api/snapshot")
            .set("Content-Type", "application/json; charset=utf-8")
            .send(JSON.stringify({ filePaths: ["main.js", "missing.js"] }))
            .expect((res) => {
                const [[mainJs, mainJsTime], [missing, missingTime]] = res.body.snapshot;
                if (mainJs !== "main.js" || !(mainJsTime > 0) || missing !== "missing.js" || missingTime !== 0) {
                    throw new Error(`Unexpected snapshot: ${JSON.stringify(res.body)}`);
                }
            })
            .expect(200, done);
    });

    it("reports the folder of a mod as its project root", function (done) {
        test(multiModServer)
            .get("/a/modProjectRoot")
            .expect(path.join(__dirname, "multi-mod", "a"))
            .expect(200, done);
    });

    for (const url of ["/", "/mod-manifest.json"]) {
        it(`lists the manifests of the mods at ${url}`, function (done) {
            test(multiModServer)
                .get(url)
                .expect("Content-Type", "application/json; charset=utf-8")
                .expect((res) => {
                    const mods = [...res.body.mods].sort();
                    if (JSON.stringify(mods) !== JSON.stringify(["/a/mod-manifest.json", "/b/mod-manifest.json"])) {
                        throw new Error(`Unexpected mod list: ${JSON.stringify(res.body)}`);
                    }
                })
                .expect(200, done);
        });
    }

    it("refuses mod endpoints outside the served root", function (done) {
        test(multiModServer).get("/%2e%2e/modProjectRoot").expect(404, done);
    });
});

describe("snapshot of a mod in the root folder", function () {
    it("is relative to the served root, not to the working directory", function (done) {
        test(devServer)
            .post("/@spotfire/api/snapshot")
            .set("Content-Type", "application/json; charset=utf-8")
            .send(JSON.stringify({ filePaths: ["main.css"] }))
            .expect((res) => {
                if (!(res.body.snapshot[0][1] > 0)) {
                    throw new Error(`Unexpected snapshot: ${JSON.stringify(res.body)}`);
                }
            })
            .expect(200, done);
    });
});