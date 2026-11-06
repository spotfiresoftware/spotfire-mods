---
name: "datafunctions/loading-data-function-definitions-from-library"
title: "Loading Data Function Definitions from Library"
version: "1.0.0"
---

## Loading Data Function Definitions from Library

**Requires: LibraryRead capability**

> **Agent name = display name.** The third argument to `searchLibraryForDataFunction` (and the wildcard in the raw `description:` filter below) must be the agent **display name** as written into the SFD `<Description>` by `tdd-to-datafunction` (`"Used by <display name>."`) — for example `"Pump Health Agent"`. Do **not** pass the snake_case agent id (`"pump_health_agent"`); the wildcard match will fail and the call will fall through to the title-only fallback.

> **First arg = `ImportContext`.** `searchLibraryForDataFunction` and `addPersistentDataFunction` both take an `ImportContext` as their first argument. See `general-patterns.md` § "Context Types: Insight vs Recommendation Phase" for the canonical decision table — there are exactly two valid shapes (`context.ImportContext` inside the insight phase, `getImportContext(document)` everywhere else), and the closed-set callout there enumerates the common hallucinations (notably `document.Data.CreateImportContext()`) that `lint_typescript.py` rule `E011` rejects.

```typescript
const { LibraryManager, LibraryItemRetrievalOption, LibraryItemType } = Spotfire.Dxp.Framework.Library;
const { DataFunctionDefinition } = Spotfire.Dxp.Data.DataFunctions;

const libraryManager = context.ImportContext.GetService(LibraryManager)!;

// Search for data function in library by exact title, agent display name in description, and type
const results = Array.from(libraryManager.Search(
    'title:"My Analysis Function" AND description:"*Pump Health Agent*" AND type::datafunction',
    LibraryItemRetrievalOption.IncludePath
));

if (results.length > 0) {
    const functionItem = results[0];
    
    // Load the data function definition
    const dataFunctionDefinition = DataFunctionDefinition.Load(functionItem, libraryManager);
    
    console.log(`Loaded: ${dataFunctionDefinition.DisplayName}`);
    console.log(`Description: ${dataFunctionDefinition.Description}`);
    
    // List input parameters
    for (const input of dataFunctionDefinition.InputParameters) {
        console.log(`  Input: ${input.Name} (${input.DisplayName})`);
    }
    
    // List output parameters
    for (const output of dataFunctionDefinition.OutputParameters) {
        console.log(`  Output: ${output.Name} (${output.DisplayName})`);
    }
}
```
