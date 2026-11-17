# System.Collections

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `system/collections`, `system/collections/generic`, `system/collections/objectmodel`, e.g. `import { DictionaryEntry } from "system/collections";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## System.Collections

- **DictionaryEntry** (class): Defines a dictionary key/value pair that can be set or retrieved.
  - Key, Value
- **ICollection** (interface): Defines size, enumerators, and synchronization methods for all nongeneric collections.
  - Count
  - [Symbol.iterator]()
- **IComparer** (interface): Exposes a method that compares two objects.
  - Compare()
- **IDictionary** (interface; extends ICollection): Represents a nongeneric collection of key/value pairs.
  - IsFixedSize, IsReadOnly, Keys, Values, Item
  - [Symbol.iterator](), Add(), Clear(), Contains(), Remove()
- **IEnumerable** (interface): Exposes an enumerator, which supports a simple iteration over a non-generic collection.
  - [Symbol.iterator]()
- **IEnumerator** (interface): Supports a simple iteration over a non-generic collection.
- **IList** (interface; extends ICollection): Represents a non-generic collection of objects that can be individually accessed by index.
  - IsFixedSize, IsReadOnly, Item
  - [Symbol.iterator](), Add(), Clear(), Contains(), IndexOf(), Insert(), Remove(), RemoveAt()

## System.Collections.ObjectModel

- **Collection** (class; implements IList, ICollection, IReadOnlyList, IReadOnlyCollection): Provides the base class for a generic collection.
  - Count, Item
  - [Symbol.iterator](), Add(), Clear(), Contains(), IndexOf(), Insert(), Remove(), RemoveAt()
- **ReadOnlyCollection** (class; implements IList, ICollection, IReadOnlyList, IReadOnlyCollection): Provides the base class for a generic read-only collection.
  - Count, Item
  - [Symbol.iterator]()
