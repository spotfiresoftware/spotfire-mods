---
name: "insight-agents/dynamic-resolution/cross-table-roles"
title: "Cross-table roles"
version: "1.0.0"
---

> **Only for an insight agent script, built when the user asks for one.** Skills, read-only scripts and action scripts take the tables and columns as parameters instead; see [roles, not names](../../../../design-patterns/roles-not-names.md).

## Cross-table roles

When `requiredFeatures` contains roles that may live on a table **other than** the visualization's source table (e.g. a forecast value joined by entity id, a latitude/longitude pair on an attributes table), the schema MUST carry `tableName` **per role**. A single top-level `tableName` causes the LLM to drop cross-table roles silently — the model has no field in which to express the foreign table and obeys the schema by returning empty strings. Always use the `roleAssignmentSchema` / `assignments` shape shown below; never collapse it back to one table-name plus a flat `columns` map. Heuristic fallback code (when the LLM is offline) must likewise scan **every** entry in `tableSchemas` for cross-table roles, not only the visualization's source table — otherwise the fallback silently re-introduces the same defect.
