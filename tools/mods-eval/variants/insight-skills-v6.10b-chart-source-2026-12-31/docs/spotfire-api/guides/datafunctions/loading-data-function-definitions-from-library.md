---
name: "datafunctions/loading-data-function-definitions-from-library"
title: "Loading Data Function Definitions from Library"
version: "1.0.0"
---

## Loading Data Function Definitions from Library

**Requires: LibraryRead capability**

Use `searchLibraryForDataFunction(importContext, title, descriptionContains?)` from
[`utils/datafunction.ts`](../utils/datafunction.ts). It returns `{ error }` when the library has no such data
function. It takes an `ImportContext`: get one with `getImportContext(document)` from `utils/services.ts`.

The raw calls, to list a definition's parameters:

```typescript
import { getImportContext } from "../../utils/services";

const { LibraryManager, LibraryItemRetrievalOption, LibraryItemType } = Spotfire.Dxp.Framework.Library;
const { DataFunctionDefinition } = Spotfire.Dxp.Data.DataFunctions;

const libraryManager = getImportContext(document).GetService(LibraryManager);
if (libraryManager == null) throw new Error("The import context has no LibraryManager.");

// Search the library by exact title and type.
const results = Array.from(libraryManager.Search(
    'title:"My Analysis Function" AND type::datafunction',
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
