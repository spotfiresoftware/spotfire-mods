---
name: "action/pattern-1--related-visualization-shared-selection"
title: "Pattern 1 — Related visualization (shared selection)"
version: "1.0.0"
---

## Pattern 1 — Related visualization (shared selection)

Use when the new visual shows **the same logical entities** as the source visual and should react to the same user marking. Both visuals are "peers" — marking on either highlights rows in the other.

```typescript
const sourceMarking =
    source.Data.MarkingReference ?? document.ActiveMarkingSelectionReference;
// must follow AutoConfigure() on `related` — otherwise the document default is restored
related.Data.MarkingReference = sourceMarking;
```

When there is no obvious source visual (e.g. the script is augmenting a page that already exists), fall back directly to `document.ActiveMarkingSelectionReference`. The visual then participates in whatever selection the rest of the page is already using. Cross-table linking still requires a `Relation` between the two tables — see [`ensureRelation`](idempotent-recommendation-phase-helpers.md).
