/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { analyzeKnowledge, formatKnowledgeStats, loadApiNames } from "../src/knowledgeStats.js";
import { tempDir } from "./helpers.js";

async function write(root: string, files: Record<string, string>): Promise<void> {
    for (const [rel, content] of Object.entries(files)) {
        await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
        await writeFile(path.join(root, rel), content);
    }
}

test("knowledge stats: size, names missing from the API, and references the project does not have", async () => {
    const root = await tempDir();
    const api = path.join(root, "api.d.ts");
    await writeFile(api, "class ScatterPlot { get SizeAxis(): Axis; get Title(): string; }\nclass BarChart {}\nclass Axis { get Expression(): string; }");
    const variant = path.join(root, "variant");
    await write(variant, {
        "AGENTS.md": "# Rules\n\nRead the guides first. Lint `W040` enforces it.\n",
        "docs/guides/scatter.md": [
            "Size the markers by Sales. The axis is set after AutoConfigure (W017).",
            "",
            "```ts",
            'import { ScatterPlot, ScatterPlotMarkers } from "spotfire/dxp/application/visuals";',
            'import { ensureMarking } from "../utils/markings";',
            'import { categoricalAxis } from "../utils/visualization";',
            "// .CommentedOut is not code",
            "plot.SizeAxis.Expression = 'Sum([Sales])';",
            "plot.MarkerSizeAxis.Expression = 'Sum([Sales])';",
            'plot.Title = T("scatter.title");',
            "const opts: Options = { Helper: 1 }; opts.Helper; Number.POSITIVE_INFINITY;",
            "```",
            "",
            "```json",
            '{ "NotCode": 1 }',
            "```"
        ].join("\n"),
        "docs/guides/utils/visualization.ts": "export function categoricalAxis(name: string) { return `<[${name}]>`; }\n"
    });
    const stats = await analyzeKnowledge(variant, await loadApiNames(api));
    assert.equal(stats.files, 3);
    assert.ok(stats.tokens > 0 && stats.codeTokens > 0 && stats.codeTokens < stats.tokens);
    assert.equal(stats.codeBlocks, 2, "the ts fence and the .ts file; json is not code");
    assert.deepEqual(Object.keys(stats.unknownNames).sort(), ["MarkerSizeAxis", "ScatterPlotMarkers"]);
    assert.deepEqual(stats.unknownNames.MarkerSizeAxis, [{ file: "docs/guides/scatter.md", line: 9 }]);
    assert.equal(stats.offProject["text-bundle"].length, 1);
    assert.equal(stats.offProject["missing-helper"].length, 1, "markings is not shipped, visualization is");
    assert.equal(stats.offProject["missing-helper"][0]!.line, 5);
    assert.equal(stats.offProject["lint-rule"].length, 2);
    assert.ok(stats.wordsPerSentence > 0);

    const text = formatKnowledgeStats([stats], { top: 5 });
    assert.match(text, /variant\s+files\s+tokens/);
    assert.match(text, /MarkerSizeAxis ×1: docs\/guides\/scatter\.md:9/);
    assert.match(text, /1 text bundle T\("\.\.\."\), 2 lint rules, 1 imports of missing helpers/);
});
