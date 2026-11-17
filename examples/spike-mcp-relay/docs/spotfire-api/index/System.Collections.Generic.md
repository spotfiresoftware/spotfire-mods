# System.Collections.Generic

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `system/collections/generic`, e.g. `import { Dictionary } from "system/collections/generic";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## System.Collections.Generic

- **Dictionary** (class; implements IDictionary, ICollection, IReadOnlyCollection): Represents a collection of keys and values.
  - Count, Keys, Values, Item
  - [Symbol.iterator](), Add(), Clear(), ContainsKey(), Remove()
- **ICollection** (interface): Defines methods to manipulate generic collections.
  - Count, IsReadOnly
  - [Symbol.iterator](), Add(), Clear(), Contains(), Remove()
- **IComparer** (interface): Defines a method that a type implements to compare two objects.
  - Compare()
- **IDictionary** (interface; extends ICollection): Represents a generic collection of key/value pairs.
  - Keys, Values, Item
  - [Symbol.iterator](), Add(), ContainsKey(), Remove()
- **IEnumerable** (interface): Exposes the enumerator, which supports a simple iteration over a collection of a specified type.
  - [Symbol.iterator]()
- **IEnumerator** (interface; extends IEnumerator): Supports a simple iteration over a generic collection.
- **IEnumerator** (interface)
  - FromEnumerator()
- **IList** (interface; extends ICollection): Represents a collection of objects that can be individually accessed by index.
  - Item
  - [Symbol.iterator](), IndexOf(), Insert(), RemoveAt()
- **IReadOnlyCollection** (interface): Represents a strongly-typed, read-only collection of elements.
  - Count
  - [Symbol.iterator]()
- **IReadOnlyList** (interface; extends IReadOnlyCollection): Represents a read-only collection of elements that can be accessed by index.
  - Item
  - [Symbol.iterator]()
- **KeyValuePair** (class): Defines a key/value pair that can be set or retrieved.
  - Key, Value
- **List** (class; implements IList, ICollection, IReadOnlyList, IReadOnlyCollection): Represents a strongly typed list of objects that can be accessed by index.
  - Count, Item
  - [Symbol.iterator](), Add(), Clear(), Contains(), IndexOf(), Insert(), Remove(), RemoveAt()

## System.Collections.Generic.Dictionary

- **KeyCollection** (class; implements ICollection, IReadOnlyCollection): Represents the collection of keys in a Dictionary.
  - Count
  - [Symbol.iterator]()
- **ValueCollection** (class; implements ICollection, IReadOnlyCollection): Represents the collection of values in a Dictionary.
  - Count
  - [Symbol.iterator]()
