# Local render tests for a visualization mod

These test `renderVisual` (see "Code structure" in the instructions) in headless Chrome with hand-written data, without
Spotfire. Write the files yourself; this is what they must do and what is easy to get wrong.

## The seam

`renderVisual(container, model, host)` gets everything it needs as plain data and functions:

```ts
interface Bar { key: string; label: string; value: number | null; color: string; marked: boolean;
    mark(mode: "Replace" | "Toggle"): void; showTooltip(): void }          // per item, wired by the reader
interface Host { width: number; height: number; font: { fontFamily: string; fontSize: number; color: string };
    backgroundColor: string; clearMarking(): void; hideTooltip(): void }   // from the read loop
```

In tests, every callback is a recorder, so a case can check that a ctrl+click called `mark("Toggle")` on the right
item and that a background click called `clearMarking()`.

## Files

- `src/test/harness.ts`: exposes `window.modTest.run(testCase)`. It builds the model from the case's plain data with
  recorder callbacks and a light or dark `host`, calls `renderVisual`, times it, runs the common checks and then the
  case's own `check({ container, calls, click })`, and sets `window.testResult = { failures, ms, width, height }`
  (also when it throws, with the stack as a failure). Under `src/` because the template's `tsconfig.json` has
  `rootDir: "src"`, so `npx tsc` checks it; `npm run build` bundles only `main.ts`, so it never ships.
- `test/cases/<situation>.html`: a copy of `index.html` that loads `../../main.css` and `../../build/test/harness.js`
  instead of the Spotfire loader and `build/main.js`, then calls `modTest.run({ bars: [...], width, height, theme,
  maxMs, check })`. A case can generate its data in a loop (many items).
- `test/run.mjs` (`npm run test:visual`, `node test/run.mjs <filter>` for some cases): bundles the harness with
  esbuild (`format: "iife"`, to `build/test/harness.js`), opens each case as a `file:` URL with Puppeteer in a
  viewport larger than any case, waits for `window.testResult` (with a timeout), saves a screenshot clipped to the
  case's `width` x `height` in `test/screenshots/`, prints `ok` or `FAIL` with every failure, and exits non-zero on any
  failure. It also fails a case on `pageerror`, console errors, `requestfailed` (a missing file) and any request that
  isn't `file:` (the mod must be self-contained).

## Common checks, in the harness, for every case

- Every drawn element's `getBoundingClientRect()` lies within `host.width` x `host.height` from the container's
  origin. Don't compare the container's `scrollWidth`: the `div` spans the page, and an inline `<svg>` adds a
  line-height gap under it, so draw the `svg` with `display: block` (that gap also gives scrollbars in Spotfire).
- No attribute contains `NaN`, `Infinity` or `undefined`, and no text shows `NaN` or `undefined`.
- Report the first ten failures and a count of the rest: thousands of items fail the same way.

## Setup pitfalls

- `npm install --save-dev puppeteer`, and add `"puppeteer": true` to `allowScripts` in `package.json`: without it npm
  skips the install script that downloads Puppeteer's Chrome (`npm rebuild puppeteer` after adding it). If the
  download is blocked, give `puppeteer.launch()` the `executablePath` of an installed Chrome or Edge.
- Add `test/screenshots` to `.gitignore`. Don't list test files in the manifest's `files`.

## Cases

One per situation the BRD and the data allow, named after it. Every mod needs: typical data; empty; one item; all
values equal (zero span); nulls in every nullable field; negative, zero and mixed values; very large and very small
values; sparse data (missing combinations, with more than one categorical axis); long labels and labels with `<`, `&`
and non-Latin text (escaped, never parsed as HTML); many items (as many as the data could hold) with a `maxMs` budget;
a small and a large size; the dark theme; marked items and the clicks.

The checks see structure, not the picture: look at the screenshots for overlapping labels, clipped shapes and
unreadable colors.
