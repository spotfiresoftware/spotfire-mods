---
name: "general/best-practices"
title: "Best Practices"
version: "1.0.0"
---

## Best Practices

- **Always register entry points**: Every script must call `RegisterEntryPoint(functionName)`
- **Dispose resources**: Always dispose readers and connections in `finally` blocks (see [general-patterns.md](../general-patterns/resource-management-pattern.md))
- **Use .NET collections**: The API requires .NET collections like `List<T>` (see [general-patterns.md](../general-patterns/working-with-net-collections.md))
- **Handle nulls**: Check every member `api.d.ts` types as `X | null` before use; `!` only right after a successful `TryGetValue`
- **Errors are results**: Return what the caller can fix as `{ error }`, naming the role, what was given and what exists; check before the first change; don't catch an error to report it (see [error handling](../general-patterns/error-handling-pattern.md))
- **Type safety**: Use TypeScript types for better development experience
- **Column mapping**: Map DataRowReaderColumns to a dictionary for efficient access
- **JSON for complex data**: Serialize complex objects as JSON strings in arguments
- **DataValue reads**: Always use `.HasValidValue` (NOT `.IsValid`) before accessing `.ValidValue`
- **Collection lookups**: Use `TryGetValue()` + `OutParam.create()`. An indexer is `Item.get(key)`, not `Item(key)`, and it throws for a missing key (see [general-patterns.md](../general-patterns/collection-access-patterns.md) and `pitfalls.md`)
