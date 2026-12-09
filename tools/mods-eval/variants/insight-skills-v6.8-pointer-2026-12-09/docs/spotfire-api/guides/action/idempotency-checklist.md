---
name: "action/idempotency-checklist"
title: "Idempotency checklist"
version: "1.0.0"
---

## Idempotency checklist

Every script in this section may be re-run when the user re-clicks the same insight card. The two new mutations introduced by these patterns must both be guarded; `MarkingReference` is itself idempotent (a plain set) and needs no guard.

| Mutation | Guard |
|---|---|
| `document.Data.Markings.Add(name)` | `ensureMarking(document, name)` from `utils/markings.ts` (wraps `TryGetValue` + `Add`). |
| `viz.Data.Filterings.Add(marking)` | `ensureFilteringMarking(viz, marking)` from `utils/markings.ts` (wraps `Contains` + `Add`). |

**Run again with other arguments.** A table, calculated column or chart the script derives from columns it was given is rebuilt from the columns it is given now (replace its source or expression, or remove it and add it again), also when they have another name or shape. Don't refuse because an earlier run used other columns: the user, or their colleague on another analysis, runs the same skill on their own data.
