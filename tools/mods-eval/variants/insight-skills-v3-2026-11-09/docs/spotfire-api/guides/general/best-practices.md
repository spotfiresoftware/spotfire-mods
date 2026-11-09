---
name: "general/best-practices"
title: "Best Practices"
version: "1.0.0"
---

## Best Practices

- **Always register entry points**: Every script must call `RegisterEntryPoint(functionName)`
- **Dispose resources**: Always dispose readers and connections in `finally` blocks (see [general-patterns.md](../general-patterns/resource-management-pattern.md))
- **Use .NET collections**: The API requires .NET collections like `List<T>` (see [general-patterns.md](../general-patterns/working-with-net-collections.md))
- **Handle nulls**: Check for null/undefined values, especially from the API
- **Progress reporting**: Use `userInteraction.ReportProgress()` for long operations
- **Error handling**: Wrap main logic in try-catch and report meaningful errors
- **Type safety**: Use TypeScript types for better development experience
- **Column mapping**: Map DataRowReaderColumns to a dictionary for efficient access
- **JSON for complex data**: Serialize complex objects as JSON strings in arguments
- **DataValue reads**: Always use `.HasValidValue` (NOT `.IsValid`) before accessing `.ValidValue`
- **Collection lookups**: Use `TryGetValue()` + `OutParam.create()` — `.Item()` is not callable (see [general-patterns.md](../general-patterns/collection-access-patterns.md))
