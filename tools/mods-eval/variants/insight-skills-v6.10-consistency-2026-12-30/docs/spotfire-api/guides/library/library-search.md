---
name: "library/library-search"
title: "Library Search"
version: "1.0.0"
---

## Library Search

**Requires: LibraryRead capability**

The library search uses an expression syntax similar to the "Open from Library" dialog in Spotfire.

> ⚠️ **Single-Word Query Limitation:** Library search queries effectively work with **single keywords only**. Multi-word quoted phrases often return 0 results silently. Use wildcards within single words (e.g., `title:"*trend*"`) or combine single-word conditions with `OR`.
>
> ```typescript
> // ❌ WRONG — Will silently return 0 results
> libraryManager.Search('title:"Trend Curve Fit"', ...);
>
> // ✅ CORRECT — Use single keyword with wildcards
> libraryManager.Search('title:"*trend*"', ...);
>
> // ✅ CORRECT — Combine single-word conditions
> libraryManager.Search('(title:"*trend*" OR title:"*curve*") AND type::datafunction', ...);
> ```

### Basic Search

```typescript
import { getService } from "../../utils/services";

const { LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;

// Get the LibraryManager service
const libraryManager = getService(document, LibraryManager);

// Simple search by title
const results = Array.from(libraryManager.Search("Sales", LibraryItemRetrievalOption.IncludePath));

console.log(`Found ${results.length} items`);
for (const item of results) {
    console.log(`- ${item.Title} (${item.Path})`);
}
```

### Advanced Search with Expression Syntax

```typescript
import { getService } from "../../utils/services";

const { LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;

const libraryManager = getService(document, LibraryManager);

// Search with wildcards in title, description, and keywords
// Filter by type (sbdf = SBDF data files, query = information links)
const searchExpression = `(title:"*sales*" OR description:"*revenue*" OR keywords:"*quarterly*") AND (type::sbdf OR type::query)`;

const results = Array.from(libraryManager.Search(searchExpression, LibraryItemRetrievalOption.IncludePath));

for (const item of results) {
    console.log(`Title: ${item.Title}`);
    console.log(`Description: ${item.Description}`);
    console.log(`Path: ${item.Path}`);
    console.log(`ID: ${item.Id.ToString()}`);
    console.log("---");
}
```

### Search Expression Syntax

Common search patterns:
- `title:"exact title"` - Match exact title
- `title:"*partial*"` - Wildcard match in title
- `description:"*keyword*"` - Search in description
- `keywords:"tag"` - Search in keywords/tags
- `type::sbdf` - SBDF data files
- `type::query` - Information links
- `type::datafunction` - Data function definitions
- `type::dxp` - Analysis files
- `author:"username"` - Filter by author
- Use `AND`, `OR` for combining conditions

### Data Function Search Best Practice

Search by the exact title and the `datafunction` type filter. When titles may repeat, also match a text the data function's description contains, such as the name of the mod that ships it. `searchLibraryForDataFunction` in [`utils/datafunction.ts`](../utils/datafunction.ts) does this and returns `{ error }` when nothing matches:

```typescript
// Match the title, a text in the description, and the type.
libraryManager.Search(
    'title:"Curve Fit" AND description:"*Sales Forecast mod*" AND type::datafunction'
    // A data function has no path to use, so the IncludePath option is left out.
);
```
