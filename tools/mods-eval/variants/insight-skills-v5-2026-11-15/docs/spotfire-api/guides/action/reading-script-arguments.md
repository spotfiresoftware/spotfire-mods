---
name: "action/reading-script-arguments"
title: "Reading Script Arguments"
version: "1.0.0"
---

## Reading Script Arguments

Parameters defined in the `mod-manifest.json` `parameters` array are passed directly as named arguments to the entry point function.

> ⚠️ **All action script parameters are required.** The Action Mods runtime does not support optional parameters — every parameter declared in the manifest must be supplied by the invoking insight agent. Do not mark a parameter as optional in the manifest and do not declare an entry-point argument as nullable (`name?: T`). When the insight phase has no real value to pass, it must substitute an explicit sentinel default (`""` for `String`, `0` for `Real`/`Integer`, `false` for `Boolean`); the action script then treats that sentinel as "no value supplied". See ../../_shared/constraints.md.

> ⚠️ **Every manifest parameter MUST include a `displayName`.** The `name` field is the camelCase identifier the runtime passes to the entry-point function (`oilEurColumn`, `vizTitle`, `lateralLengthColumn`); `displayName` is the human-readable label the Spotfire UI renders in the action configuration dialog. When `displayName` is omitted, Spotfire falls back to the raw `name`, surfacing the camelCase identifier to the analyst (e.g. *"oilEurColumn"* instead of *"Oil EUR column"*). Use **sentence case with spaces** for the label — same rule as every other UI-facing string (see `implement-insight-agent/instructions/implementation.md` § "Sentence case for all UI-facing text"). Acronyms (`CSV`, `KPI`, `URL`, `ID`, …) and product names (`Spotfire`, `TIBCO`, …) stay capitalised. The canonical shape for each entry in `scripts[].parameters` is:
>
> ```json
> {
>     "name": "reportId",
>     "displayName": "Report ID",
>     "type": "String"
> }
> ```
>
> Every parameter on every action script. No exceptions.

```typescript
function my_action({ document, application, resources, reportId, threshold, enabled }: My_actionParameters) {
    // Parameters come directly as function arguments — all are required.
    // Treat sentinel defaults (empty string, zero, false) as "not supplied".
    if (reportId === "") {
        console.log("[my_action] No report id supplied — using document default.");
    }

    console.log(`Report ID: ${reportId}, Threshold: ${threshold}, Enabled: ${enabled}`);
}

RegisterEntryPoint(my_action);
```
