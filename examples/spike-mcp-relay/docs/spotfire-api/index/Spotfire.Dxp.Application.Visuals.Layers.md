# Spotfire.Dxp.Application.Visuals.Layers

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/visuals/layers`, e.g. `import { Layer } from "spotfire/dxp/application/visuals/layers";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Visuals.Layers

- **Layer** (class; extends DocumentNode; implements ITransactions) [since 2.2]: Represents a layer of visual elements in a visualization.
  - import: `spotfire/dxp/application/visuals/layers`
  - DisplayName, Enabled, Name
  - MoveTo()
- **LayerCollection** (class; extends DocumentNode; implements ITransactions, IReadOnlyList, IReadOnlyCollection) [since 2.2]: Represents a collection of layers.
  - import: `spotfire/dxp/application/visuals/layers`
  - Count, Item
  - [Symbol.iterator](), AddDuplicate(), AddNewGroup(), AddNewReferenceLayer(), AddNewReferenceStatisticLayer(), GetEnumerator(), Move(), Remove(), RemoveAt()
- **LayerGroup** (class; extends Layer; implements ITransactions) [since 2.2]: Represents a layer group.
  - import: `spotfire/dxp/application/visuals/layers`
  - Layers
- **VisualizationLayer** (class; extends Layer; implements ITransactions) [since 2.6]: Represents a Layer that contains a Visualization.
  - import: `spotfire/dxp/application/visuals/layers`
  - Visualization
