---
name: "action/idempotent-marking-helpers"
title: "Idempotent marking helpers"
version: "1.0.0"
---

## Idempotent marking helpers

> **Design-level pattern:** see [`marking-roles-and-re-marking.md`](../../../design-patterns/marking-roles-and-re-marking.md) for the design decisions these helpers implement — which marking a visual writes to versus reads from (never the same one), and the re-mark control a marked cohort needs because a marking is transient state.

Two write helpers in `utils/markings.ts` make marking code safe to run again — copy them as they are, then import from `../../utils/markings`. Two **read** helpers alongside them are for scripts that only read a selection (`findMarking`, `readMarkedColumnValues`) — see the note below:

- `ensureMarking(document, name)` — `TryGetValue`-guarded wrapper around `document.Data.Markings.Add(name)`. The raw `Add` throws on a duplicate name, so the second run of the script fails without this guard. Used by Pattern 2 and Pattern 3 below.
- `ensureFilteringMarking(viz, marking)` — `Contains`-guarded wrapper around `viz.Data.Filterings.Add(marking)`. Adding a marking that is already there leaves one entry (checked in Spotfire); the helper returns whether anything changed. Used by Pattern 2 and Pattern 3.

`Data.MarkingReference = …` is itself a plain set and idempotent — no helper needed.

### Read a marking without changing the document

A **read-only script** asking "what did the user select?" must NOT call `ensureMarking`: it creates the marking when absent, so a script that only looks would change the document. Two read helpers cover the shape:

```typescript
import { findMarking, readMarkedColumnValues } from "../../utils/markings";

// findMarking returns null for "nothing selected yet". The user, and Spotfire's
// assistant, mark rows in the marking of the chart they work in — in most
// analyses the document's default marking. Fall back to it when the design
// doesn't guarantee a mod-owned named marking.
const marking = findMarking(document, MOD_MARKING_NAME)
    ?? document.Data.Markings.DefaultMarkingReference;

// Join by column VALUE, not row index. A marking's IndexSet addresses the
// stored table; a DataFlow read returns rows in its own order after any
// transformation, so a positional join is silently wrong the moment a
// transformation reorders or filters.
const entityIds = readMarkedColumnValues(sourceTable, marking, entityColumn);
if (!Array.isArray(entityIds)) return entityIds;   // { error }: no such column
if (entityIds.length === 0) return { marked: 0 };   // nothing marked
```

Same trap applies whenever a `RowSelection` is paired with a `DataFlow` / `ExecuteQuery2()` read outside of this helper — the IndexSet is on the stored table, the DataFlow rows are on the transformed table, and only a value-based join is safe.
