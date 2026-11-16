---
name: "library/library-search"
title: "Library Search"
version: "1.0.0"
---

## Library Search

**Requires: LibraryRead capability**

The library search uses an expression syntax similar to the "Open from Library" dialog in Spotfire.

> ⚠️ **Single-Word Query Limitation:** Library search queries effectively work with **single keywords only**. Multi-word quoted phrases often return 0 results silently. Use wildcards within single words (e.g., `title:"*decline*"`) or combine single-word conditions with `OR`.
>
> ```typescript
> // ❌ WRONG — Will silently return 0 results
> libraryManager.Search('title:"Decline Curve Fit"', ...);
>
> // ✅ CORRECT — Use single keyword with wildcards
> libraryManager.Search('title:"*decline*"', ...);
>
> // ✅ CORRECT — Combine single-word conditions
> libraryManager.Search('(title:"*decline*" OR title:"*curve*") AND type::datafunction', ...);
> ```

### Basic Search

```typescript
const { LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;

// Get the LibraryManager service
const libraryManager = context.ImportContext.GetService(LibraryManager)!;

// Simple search by title
const results = Array.from(libraryManager.Search("Sales", LibraryItemRetrievalOption.IncludePath));

console.log(`Found ${results.length} items`);
for (const item of results) {
    console.log(`- ${item.Title} (${item.Path})`);
}
```

### Advanced Search with Expression Syntax

```typescript
const { LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;

const libraryManager = context.ImportContext.GetService(LibraryManager)!;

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

When searching for a data function, combine the exact title, the insight agent name in description, and the `datafunction` type filter to uniquely identify the correct definition:

```typescript
// ✅ CORRECT — match title + agent name in description + type
libraryManager.Search(
    'title:"Decline Curve Fit" AND description:"*PumpHealthAgent*" AND type::datafunction'
    // Path is not used with data funcntion, so we can omit IncludePath option
);
```

This pattern relies on the SFD `<Description>` element containing the insight agent name (set during data function generation by the `tdd-to-datafunction` skill).
