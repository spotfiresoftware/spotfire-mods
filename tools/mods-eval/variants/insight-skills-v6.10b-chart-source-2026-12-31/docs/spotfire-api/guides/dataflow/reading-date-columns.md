---
name: "dataflow/reading-date-columns"
title: "Reading Date columns from a DataFlow"
version: "1.0.0"
---

## Reading Date columns from a DataFlow

DataFlow-column reads (`readDataFromReader`, direct `Cursor.CurrentDataValue.ValidValue`) return a `System.DateTime` — a .NET wrapper — for `Date`, `DateTime`, and `Time` columns, **not** a JS `Date`. Its `toString()` form is engine-dependent and often unparseable by the JS `Date` constructor, so `new Date(String(row[col]))` silently returns `NaN` on some Spotfire versions. Downstream comparisons then misinterpret `NaN → 0` as the Unix epoch (1970-01-01), which reads as "8 years past today" and triggers freshness / staleness guardrails that look correct in isolation.

**Use the `spotfireDateToMs(value)` / `spotfireDateToJs(value)` helpers in `utils/dataflow.ts`.** They prefer `System.DateTime.Ticks` (100-ns intervals since 0001-01-01 UTC — the reliable, engine-independent path), fall back to `ToString("o")` (.NET's ISO-8601 round-trip format, which JS `Date` parses cleanly), and only then try `new Date(String(value))` as a last-resort. Both return the empty sentinel (`0` / `null`) for null / unparseable input so callers can gate on it.

### Correct usage

```typescript
import { readDataFromReader, spotfireDateToMs, spotfireDateToJs } from "../../utils/dataflow";

// Freshest month in a forecast table:
const rows = readDataFromReader(reader);
let maxMs = 0;
for (const r of rows) {
    const t = spotfireDateToMs(r["forecast_month"]);
    if (t > maxMs) maxMs = t;
}
const ageDays = maxMs === 0 ? Number.POSITIVE_INFINITY : (Date.now() - maxMs) / 86_400_000;

// Sorting rows by a date column (stable across Spotfire versions):
rows.sort((a, b) => spotfireDateToMs(a["forecast_month"]) - spotfireDateToMs(b["forecast_month"]));

// When you need a JS Date for formatting / arithmetic:
const asDate = spotfireDateToJs(r["deck_date"]);   // Date | null
```

### Anti-pattern (silent NaN → 0)

```typescript
// ❌ Do NOT do this — String(System.DateTime) is not reliably ISO-parseable.
function dateOf(value: unknown): number {
    if (value instanceof Date) return value.getTime();       // false for System.DateTime
    const t = new Date(String(value)).getTime();             // NaN on many Spotfire versions
    return Number.isNaN(t) ? 0 : t;                          // silently returns 0 → looks like 1970-01-01
}
```

When the anti-pattern lands in a "freshest month within N days" guardrail, `POSITIVE_INFINITY > N` fires the guardrail on every run against valid data — the failure mode looks like a legitimate staleness detection but is actually a silent conversion bug. This is the failure the sibling's OG-2 portfolio-valuation agent hit at first deploy: forecast rows spanning 2026-09 through 2034-12 (well in the future) were seen as "8+ years stale" because the max reduction over `dateOf` returned 0 for every row.

### When to reach for these helpers

- Any time you read a `Date`, `DateTime`, or `Time` column from a DataFlow (`readDataFromReader`, `Cursor.CurrentDataValue.ValidValue`) and need to compare, sort, subtract, or format it in JS.
- Not needed for `document.Properties.Get(propName)` on a `DataType.Date` document property — that path returns a value whose `String(...)` form IS ISO-parseable (see `readDocumentPropertyDate` in `utils/documentProperties.ts`).
- Not needed for numeric or string columns — only Date-family columns return `System.DateTime` wrappers.
