---
name: "library/libraryitemretrievaloption-flags"
title: "LibraryItemRetrievalOption Flags"
version: "1.0.0"
---

## LibraryItemRetrievalOption Flags

Control what metadata is included in search results:

```typescript
const { LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;

// Include path information (commonly used)
LibraryItemRetrievalOption.IncludePath

// Include all metadata
// Can combine options with | operator if needed
```
