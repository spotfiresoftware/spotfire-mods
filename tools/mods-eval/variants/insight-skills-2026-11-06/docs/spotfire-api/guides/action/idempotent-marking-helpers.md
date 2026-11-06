---
name: "action/idempotent-marking-helpers"
title: "Idempotent marking helpers"
version: "1.0.0"
---

## Idempotent marking helpers

> **Design-level pattern:** see [`brs-to-tdd/patterns/marking-roles-and-re-marking.md`](../../../design-patterns/marking-roles-and-re-marking.md) for the design decisions these helpers implement — which marking a visual writes to versus reads from (never the same one), and the re-mark control a marked cohort needs because a marking is transient state.

Two write helpers in `utils/markings.ts` cover the only two non-trivial idempotency cases in the patterns below — copy them as-is when scaffolding a project, then import from `../utils/markings`. There are two **read** helpers alongside them for insight agents (`findMarking`, `readMarkedColumnValues`) — see the agent-side note beneath the table:

- `ensureMarking(document, name)` — `TryGetValue`-guarded wrapper around `document.Data.Markings.Add(name)`. The raw `Add` throws on a duplicate name, so the second click on a re-runnable insight card fails without this guard. Used by Pattern 2 and Pattern 3 below.
- `ensureFilteringMarking(viz, marking)` — `Contains`-guarded wrapper around `viz.Data.Filterings.Add(marking)`. `VisualizationFilteringCollection.Add` does not deduplicate, so re-clicks otherwise stack duplicate filterings on the detail visual. Used by Pattern 2 and Pattern 3.

`Data.MarkingReference = …` is itself a plain set and idempotent — no helper needed.

### For insight agents: read a marking without mutating

An **insight agent** asking "what did the analyst select?" must NOT call `ensureMarking`: it creates the marking when absent, so an agent that only looks mutates the document every scan against a file that never had that marking (lint `W042`). Two read helpers cover the shape:

```typescript
import { findMarking, readMarkedColumnValues } from "../../utils/markings";

// findMarking returns null for "nothing to read". mark_rows is addressed at a
// specific marking by ref — typically the source visualization's marking,
// which in a stock analysis is the document default. Fall back when no
// mod-owned named marking is guaranteed.
const marking = findMarking(context.Document, MOD_MARKING_NAME)
    ?? context.Document.Data.Markings.DefaultMarkingReference;

// Join by column VALUE, not row index. A marking's IndexSet addresses the
// stored table; a DataFlow read returns rows in its own order after any
// transformation, so a positional join is silently wrong the moment a
// transformation reorders or filters.
const entityIds = readMarkedColumnValues(sourceTable, marking, "entity_id");
if (entityIds.length === 0) return;   // nothing marked — the agent's scope is the whole table
```

Same trap applies whenever a `RowSelection` is paired with a `DataFlow` / `ExecuteQuery2()` read outside of this helper — the IndexSet is on the stored table, the DataFlow rows are on the transformed table, and only a value-based join is safe.
