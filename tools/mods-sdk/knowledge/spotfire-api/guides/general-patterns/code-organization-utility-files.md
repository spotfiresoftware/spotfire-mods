---
name: "general-patterns/code-organization-utility-files"
title: "Code Organization: Utility Files"
version: "1.0.0"
---

## Code Organization: Utility Files

**Script files (`src/scripts/*.ts`) must remain lean orchestrators.** All reusable logic belongs in `src/utils/*.ts` files. Scripts should contain only: namespace imports, the entry-point function with high-level orchestration, and `RegisterEntryPoint()`.

### Project structure convention

```
src/
├── scripts/          # Entry-point files ONLY — lean orchestrators
│   ├── tools/            # Read-only scripts
│   │   └── sales-summary.ts
│   └── actions/          # Action scripts
│       └── add-sales-page.ts
└── utils/            # Reusable helpers imported by scripts
    ├── dataflow.ts       # DataFlow building, DataRowReader parsing, calculated columns
    ├── tables.ts         # Table and column lookups, tables the mod builds
    ├── datafunction.ts   # Library search, data function execution
    ├── page.ts           # Page lookup and rebuild (action scripts only)
    ├── relations.ts      # Relations that are safe to add again (action scripts only)
    └── <domain>.ts       # The mod's own computations, shared by its scripts
```

### When to extract to a utility

- Pattern used by more than one script
- Helper function exceeds ~20 lines and isn't unique to one script's business logic
- General concern: data reading, table and column lookups, library search, the checks of a script's inputs

### Import pattern

```typescript
// In src/scripts/tools/sales-summary.ts
import { buildAndExecuteFlow } from "../../utils/dataflow";
import { getImportContext } from "../../utils/services";
import { availableNames, tryGetColumnByName } from "../../utils/tables";
import { buildSalesFlow, checkSalesColumns } from "../../utils/sales";
```
