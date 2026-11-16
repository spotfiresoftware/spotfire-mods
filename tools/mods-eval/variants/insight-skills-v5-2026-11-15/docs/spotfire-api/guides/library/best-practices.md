---
name: "library/best-practices"
title: "Best Practices"
version: "1.0.0"
---

## Best Practices

- **Search expressions**: Use the library search expression syntax for flexible queries
- **Wildcards**: Use `*` for partial matching in titles, descriptions, and keywords  
- **Type filtering**: Use `type::sbdf`, `type::query`, `type::dxp`, `type::folder`, `type::datafunction` to filter by item type
- **Path inclusion**: Always include `LibraryItemRetrievalOption.IncludePath` when you need the full path
- **Transaction setting**: Use `wrapInTransaction: false` for save operations
- **Error handling**: Check search result length before accessing items
- **Overwrite behavior**: `SaveAs()` and `SaveCopy()` will overwrite existing items with the same title
- **Data sources**: Use `SbdfLibraryDataSource` for SBDF files and `InformationLinkDataSource` for information links
