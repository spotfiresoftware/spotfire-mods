---
name: "dynamic-resolution/data-agnostic-error-messages"
title: "Data-agnostic error messages"
version: "1.0.0"
---

## Data-agnostic error messages

When reporting unresolved columns (low-confidence resolution, missing core roles, schema-validation failures), use the **semantic role description** (e.g. `"oil EUR column"`, `"well identifier"`) rather than the resolved physical column name (e.g. `"EURWH_MBBL"`). Insight agents are designed to work across different data schemas — error messages should be meaningful regardless of which dataset is loaded. A user looking at `"Column 'EURWH_MBBL' not found in the economics table"` cannot tell whether the agent is broken, whether their data is wrong, or whether the agent simply expected a different column name; the role-keyed form (`"Could not identify the oil EUR column"`) names what the agent was looking for in terms the user's BRS already uses.

The lookup belongs next to the `requiredFeatures` declaration so every user-facing site — `throw new Error(...)` in `resolveDynamicContext`, insight card titles and summaries, action-script preview text — pulls from the same source of truth:

```typescript
// One human-readable label per role, used in every user-facing error and
// every insight card. Keys match the `role` field on requiredFeatures.
const ROLE_LABELS: Record<string, string> = {
    timeColumn:        "time/date column",
    productionRate:    "production rate column",
    wellIdentifier:    "well identifier",
    // … one entry per role in requiredFeatures
};

function describeMissingRoles(missing: string[]): string {
    return missing.map(role => ROLE_LABELS[role] ?? role).join(", ");
}

// Use at every validation / error site:
const missingCore = coreRoles.filter(role => !assignments[role]?.columnName);
if (missingCore.length > 0) {
    throw new Error(
        `Could not identify: ${describeMissingRoles(missingCore)}. ` +
        `Ensure the data includes the required features for this analysis.`
    );
}
```

The same rule applies to **insight card text** (titles, summaries, recommendation bodies) and to **action-script preview text** that reaches the user — never surface the LLM-resolved physical column name; always go through `ROLE_LABELS`. The companion Python data function should adopt the same discipline in its `stderr` / `print(...)` validation messages (the Python data-function skill carries an analogous note).
