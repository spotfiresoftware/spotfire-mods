---
name: "action/idempotency-checklist"
title: "Idempotency checklist"
version: "1.0.0"
---

## Idempotency checklist

Every script in this section may run again, with the same or other arguments. The two marking changes these patterns make must both be guarded; `MarkingReference` is a plain set and needs no guard.

| Mutation | Guard |
|---|---|
| `document.Data.Markings.Add(name)` | `ensureMarking(document, name)` from `utils/markings.ts` (wraps `TryGetValue` + `Add`). |
| `viz.Data.Filterings.Add(marking)` | `ensureFilteringMarking(viz, marking)` from `utils/markings.ts` (wraps `Contains` + `Add`; `Add` of a marking already there leaves one entry). |
| A page the script fills | `addOrFindPage` + `clearPageVisuals` from `utils/page.ts`. |
| A data table the script builds | A fixed name and `addOrReplaceTable` (or `writeTable`) from `utils/tables.ts`: it replaces the data in place. |

**Run again with other arguments.** A table, calculated column or chart the script derives from columns it was given is rebuilt from the columns it is given now (replace a table's data with `ReplaceData`, update a column's expression, clear and rebuild the page), also when they have another name or shape. Never remove a data table to add it again: the charts on it lose their table. Don't refuse because an earlier run used other columns: the user, or their colleague on another analysis, runs the same skill on their own data.
