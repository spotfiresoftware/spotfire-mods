---
name: "general-patterns/working-with-net-collections"
title: "Working with .NET Collections"
version: "1.0.0"
---

## Working with .NET Collections

The API uses .NET collections. Here's how to work with them:

```typescript
const { List, KeyValuePair } = System.Collections.Generic;

// Create a List
const myList = new List(Spotfire.Dxp.Application.Insights.ActionModInsight);
myList.Add(insight1);
myList.Add(insight2);

// Create a KeyValuePair list for script arguments
const args = new List(KeyValuePair.Of(System.String, Spotfire.Dxp.Application.Mods.ActionModScriptArgument));
args.Add(new KeyValuePair(System.String, Spotfire.Dxp.Application.Mods.ActionModScriptArgument)(
    "paramName",
    Spotfire.Dxp.Application.Mods.ActionModScriptArgument.Create(System.String, "paramValue")
));

// Iterate over .NET collections
for (const item of myCollection) {
    console.log(item);
}

// Convert to JavaScript array
const jsArray = Array.from(myCollection);
```
