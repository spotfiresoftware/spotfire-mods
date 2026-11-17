# Spotfire.Dxp.Framework.DocumentModel

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/documentmodel`, e.g. `import { DocumentNode } from "spotfire/dxp/framework/documentmodel";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.DocumentModel

- **DocumentNode** (class; implements ITransactions): Abstract base class for all Document Nodes.
  - import: `spotfire/dxp/framework/documentmodel`
  - Context, IsAttached, Transactions
  - ForEachNodeInSubTree()
- **DocumentNodeList** (class; extends DocumentNodeListBase; implements ITransactions, IList, ICollection): Abstract base class for list-like document nodes.
  - import: `spotfire/dxp/framework/documentmodel`
  - Item
  - [Symbol.iterator](), Add(), AddRange(), Clear(), Insert(), InsertRange(), Move(), Remove(), RemoveAt(), RemoveRange(), ReplaceAll()
- **DocumentNodeListBase** (class; extends DocumentNode; implements ITransactions): Abstract base class for list-like document nodes.
  - import: `spotfire/dxp/framework/documentmodel`
  - Count, Item
  - [Symbol.iterator](), Contains(), GetEnumerator(), IndexOf(), ToArray()
- **DocumentView** (class): This class is used to control which view of the document that is used when getting and settings properties of the document model.
  - import: `spotfire/dxp/framework/documentmodel`
  - static: ForEach()
- **INodeContext** (interface): An interface which declares methods for accessing the context of a node.
  - import: `spotfire/dxp/framework/documentmodel`
  - GetAncestor(), GetService(), IsDescendantOf()
- **ITransactions** (interface): Declares methods for executing transactions on the document.
  - import: `spotfire/dxp/framework/documentmodel`
  - ExecuteInvisibleTransaction(), ExecuteStickyTransaction(), ExecuteTransaction()
- **TypeIdentifier** (class): An instance of this class identifies a document node type.
  - import: `spotfire/dxp/framework/documentmodel`
  - Description, DisplayName, Name
