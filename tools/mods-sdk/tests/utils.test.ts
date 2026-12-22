import { describe, expect, test } from "@jest/globals";
import { ApiVersion, debounce, packageRanges } from "../src/utils";

describe("debounce", () => {
    const debounceTimeMs = 25;

    test("only calls once", () => {
        let counter = 0;
        function increment() {
            counter++;
        }

        const debouncedIcrement = debounce(increment, debounceTimeMs);
        for (var i = 0; i < 10; i++) {
            debouncedIcrement();
        }

        return getCounter().then((c) => {
            expect(c).toEqual(1);
        });

        function getCounter(): Promise<number> {
            return new Promise((resolve) => {
                setTimeout(() => {
                    resolve(counter);
                }, debounceTimeMs * 2);
            });
        }
    });

    test("can be called with arguments", () => {
        let result = "";
        function setResult(res: string) {
            result = res;
        }
        const debouncedSetResult = debounce(setResult, 10);

        const arg = "Hello, world!";
        debouncedSetResult(arg);

        return getResult().then((res) => {
            expect(res).toEqual(arg);
        });

        function getResult(): Promise<string> {
            return new Promise((resolve) => {
                setTimeout(() => {
                    resolve(result);
                }, debounceTimeMs * 2);
            });
        }
    });

    test("can be called twice with less than debounce time", () => {
        let counter = 0;
        function increment() {
            counter++;
        }

        const debouncedIcrement = debounce(increment, debounceTimeMs);

        debouncedIcrement();
        setTimeout(debouncedIcrement, debounceTimeMs + 1);

        return getCounter().then((c) => {
            expect(c).toEqual(2);
        });

        function getCounter(): Promise<number> {
            return new Promise((resolve) => {
                setTimeout(() => {
                    resolve(counter);
                }, debounceTimeMs * 3);
            });
        }
    });
});

describe("packageRanges", () => {
    const api = new ApiVersion(2, 8);

    test("a release of the SDK writes plain ranges", () => {
        expect(packageRanges("1.4.0", api)).toEqual({
            "@spotfire/mods-sdk": "^1.4.0",
            "@spotfire/mods-api": "~2.8.0",
            "@spotfire/mods-dev-server": "^1.5.0",
        });
    });

    // A plain range such as ~2.8.0 never matches a prerelease such as 2.8.0-preview.2, so the packages published with
    // a prerelease SDK need a -0 lower bound; ~2.8.0-0 also matches the 2.8.0 release, once published.
    test("a prerelease of the SDK writes ranges that match the prereleases published with it", () => {
        expect(packageRanges("1.4.0-preview.2", api)).toEqual({
            "@spotfire/mods-sdk": "^1.4.0-preview.2",
            "@spotfire/mods-api": "~2.8.0-0",
            "@spotfire/mods-dev-server": "^1.5.0-0",
        });
        expect(packageRanges("1.4.0-test.25", new ApiVersion(2, 6))["@spotfire/mods-api"]).toBe("~2.6.0-0");
    });

    test("build metadata is not a prerelease", () => {
        expect(packageRanges("1.4.0+abc", api)["@spotfire/mods-api"]).toBe("~2.8.0");
    });
});
