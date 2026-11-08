---
name: "general/diagnostic-logging"
title: "Diagnostic Logging"
version: "1.0.0"
---

## Diagnostic Logging

**Every generated script MUST include diagnostic logging** using `console.log` to enable troubleshooting. Only `console.log` is available in the Action Mods runtime (no `console.warn`, `console.error`, or `console.debug`).

### Where `console.log` goes

**Insight-agent output** is captured by Spotfire's logging subsystem under logger `Spotfire.Dxp.Application.Mods.ActionModInsightAgent`, with each line prefixed by the agent's display name. The **logger name** is the environment-invariant handle — filter or grep by it to find every line an agent emitted, regardless of where the log is actually stored. The *file destination* depends on how Spotfire is deployed and its own log-store configuration:

- **Local Windows debugging** (developer running `mods-dev-server` or the installed Analyst client): `%LOCALAPPDATA%\Spotfire\<version>\logs\Spotfire.Dxp.SupportDiagnostics.log`. This is what you grep during authoring — but it is one example of many, not the canonical location.
- **Spotfire Server, WebPlayer, containerised deployments, non-Windows clients**: the site's log-forwarding destination (a rolling log directory, a log-aggregation pipeline like Kibana / Splunk, container `stderr`, whatever the deployment picked). Ask the Spotfire administrator, or filter the site's log stream by the logger name above.

**Action-script `console.log` is NOT captured anywhere** — no log file, no log store, no console pane, no notification. The runtime discards it silently in every deployment. An action script's only diagnostic channel is `NotificationService`: put the human-readable message in `notifyError`'s `message` (the toast body) and the stack in its `details` (the expandable panel). See `utils/notifications.ts` § `describeErrorDetail` for the stack extractor and lint rule `W028` for the catch-block enforcement. Lint rule `W001` still requires every `src/scripts/*.ts` to carry a `console.log("[<id>] entry")` line — that log is genuinely useful in agents and is inert in action scripts, but the entry breadcrumb is cheap enough to keep uniform. Do **not** be misled by its presence into thinking action-script diagnostics are covered: they are not until `notifyError(..., details)` carries the stack.

**Build-mode caveat.** A production `mods-sdk build` minifies to a single line with mangled identifiers, so `error.stack` in a shipped mod yields `at le (build/<script>.js:1:2345)` — the file name still identifies the script (the win), but line numbers and function names are unreadable. A readable stack needs `mods-sdk build --debug`; see `init-project` step 3 for the build modes and `package.json` script wiring.

### Logging Rules

1. **Prefix all log messages** with the script function name in brackets: `[script_name]`
2. **Log script entry** with key parameter values
3. **Log every bail-out / early return** with a reason explaining *why* no insight was produced or *why* the action was aborted
4. **Log decision points** — any if/else or threshold check that determines the script's path
5. **Log data context** — table name, column count, row count when first accessed
6. **Log LLM interactions** — response length, parse success/failure, validation errors
7. **Log final outcome** — how many insights were produced, or what action was taken

### Insight Phase Logging Pattern

```typescript
function my_insight({ context, resources, utils }: VisualContext) {
    console.log("[my_insight] Script started.");
    context.UserInteraction.ReportProgress("Analyzing data...");

    // Log bail-out with explanation
    const visualization = context.Visual.As(Visualization);
    if (visualization == null) {
        console.log("[my_insight] No insight: Visual.As(Visualization) returned null. The visual may not be a supported visualization type.");
        context.ReportResult("No Visualization", "Could not access visualization context.");
        return;
    }

    const mainTable = visualization.Data.DataTableReference;
    if (mainTable == null) {
        console.log("[my_insight] No insight: DataTableReference is null. The visualization has no data table configured.");
        context.ReportResult("No Data Table", "No data table associated with this visualization.");
        return;
    }
    // Log data context
    console.log(`[my_insight] Table: "${mainTable.Name}" (${mainTable.Columns.Count} columns, ${mainTable.RowCount} rows).`);

    // Log decision points with values
    const matchingColumns = columns.filter(c => someCondition(c));
    console.log(`[my_insight] Found ${matchingColumns.length} matching columns (threshold: ${MIN_REQUIRED}).`);
    if (matchingColumns.length < MIN_REQUIRED) {
        console.log(`[my_insight] No insight: only ${matchingColumns.length} columns matched, need at least ${MIN_REQUIRED}. Column names: [${columns.slice(0, 10).map(c => c.name).join(", ")}].`);
        context.ReportResult("Insufficient Data", "Not enough matching columns.");
        return;
    }

    // Log scoring/threshold decisions
    const score = computeScore(data);
    console.log(`[my_insight] Confidence score: ${score.toFixed(3)} (threshold: 0.8).`);
    if (score < 0.8) {
        console.log(`[my_insight] No insight: confidence ${score.toFixed(3)} is below the 0.8 threshold. Possible causes: sparse data, non-sequential patterns, or small sample size.`);
        context.ReportResult("Low Confidence", "Analysis confidence too low.");
        return;
    }

    // Log LLM interactions
    const response = model.ChatCompletion(history, null, settings);
    console.log(`[my_insight] LLM response received (${response.length} chars).`);
    const parseResult = MySchema.safeParse(JSON.parse(response));
    if (!parseResult.success) {
        console.log(`[my_insight] LLM response failed schema validation: ${JSON.stringify(parseResult.error.issues.map(i => i.message))}`);
    }

    // Log final outcome
    console.log(`[my_insight] Reporting ${insights.Count} insight card(s). Title: "${title}".`);
    context.ReportResult(title, summary, insights);
}

RegisterEntryPoint(my_insight);
```

### Action Script Logging Pattern

```typescript
function my_action({ document, application, resources, dataTable, columnName }: My_actionParameters) {
    console.log(`[my_action] Script started. columnName="${columnName}".`);

    if (dataTable == null) {
        console.log("[my_action] Aborted: dataTable parameter is null. The data table may have been removed or the reference is invalid.");
        return;
    }
    console.log(`[my_action] Using table: "${dataTable.Name}" (${dataTable.Columns.Count} columns, ${dataTable.RowCount} rows).`);

    // Log lookups that can fail
    const tableOut = OutParam.create(DataTable);
    if (!document.Data.Tables.TryGetValue(targetTableName, tableOut.out)) {
        console.log(`[my_action] Aborted: table "${targetTableName}" not found. Available tables: [${Array.from(document.Data.Tables).map((t: any) => t.Name).join(", ")}].`);
        return;
    }

    // Log key actions taken
    console.log(`[my_action] Created page "${page.Title}" with scatter plot. X=[${xCol}], Y=[${yCol}].`);
}

RegisterEntryPoint(my_action);
```

### Timing (for performance-sensitive operations)

```typescript
const startTime = Date.now();
// ... expensive operation
console.log(`[my_insight] Data analysis completed in ${Date.now() - startTime}ms.`);
```
