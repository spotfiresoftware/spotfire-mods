---
name: "general-patterns/working-with-net-collections"
title: "Working with .NET Collections"
version: "1.0.0"
---

## Working with .NET Collections

The API uses .NET collections. Here's how to work with them:

```typescript
const { List, Dictionary, KeyValuePair } = System.Collections.Generic;

// Create a List: the element type first, as a type
const myList = new List(Spotfire.Dxp.Application.Insights.ActionModInsight);
myList.Add(insight1);
myList.Add(insight2);

// Create a Dictionary: the key and value types first
const totals = new Dictionary(System.String, System.Double);
totals.Add("East", 1200);

// Create a KeyValuePair: the key and value types, then the key and the value.
// There is no generic-type helper such as KeyValuePair.Of(...).
const pair = new KeyValuePair(System.String, System.Double, "West", 900);

// Iterate over .NET collections
for (const item of myCollection) {
    console.log(item);
}

// Convert to JavaScript array
const jsArray = Array.from(myCollection);
```
