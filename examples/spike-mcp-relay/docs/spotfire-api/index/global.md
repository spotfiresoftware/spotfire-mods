# (global)

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import:** none. These are global .NET or interop types, available without an import.

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## (global)

- **IInterfaceBase** (interface): Base interface for all .NET interfaces.
  - Cast(), TryCast()
- **NetClass** (class): Base class for all hosted .NET classes.
  - Cast(), TryCast()
- **OutParam** (class): Static methods for handling .NET out parameters.
  - static: create()
- **PropertyGet** (interface): Getter of an indexed property.
  - get()
- **PropertySet** (interface): Setter of an indexed property.
  - set()
- **RefParam** (class): Static methods for handling .NET ref parameters.
  - static: create()
- **TypedArray** (class; implements Iterable, ICollection, IList): A strongly typed C# array.
  - [Symbol.iterator]()
  - static: create()
