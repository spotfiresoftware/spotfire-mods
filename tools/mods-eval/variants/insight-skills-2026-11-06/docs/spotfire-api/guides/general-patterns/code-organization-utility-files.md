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
│   ├── my_insight.ts
│   └── my_action.ts
└── utils/            # Reusable helpers imported by scripts
    ├── dataflow.ts       # DataFlow building, DataRowReader parsing, idempotent calculated columns
    ├── llm.ts            # LLM chat completion, structured response parsing
    ├── library.ts        # Library search, data function execution
    ├── schema.ts         # Zod schemas, JSON schema conversion
    ├── visualization.ts  # Visualization context extraction
    ├── insights.ts       # ActionModInsight construction helpers
    ├── thumbnail.ts      # SVG resource loading
    ├── page.ts           # Idempotent page lookup/creation (action scripts only)
    ├── relations.ts      # Idempotent Relations.Add wrapper (action scripts only)
    └── <domain>.ts       # Domain-specific analysis classes
```

### When to extract to a utility

- Pattern used by more than one script
- Helper function exceeds ~20 lines and isn't unique to one script's business logic
- General concern: data reading, LLM interaction, library search, schema validation, visualization context, insight construction

### Import pattern

```typescript
// In src/scripts/my_insight.ts
import { extractVisualizationConfig } from "../../utils/visualization";
import { resolveColumns, chatCompletion } from "../../utils/llm";
import { buildAndExecuteFlow, readDataFromReader } from "../../utils/dataflow";
import { createInsight, buildArgumentList } from "../../utils/insights";
```
