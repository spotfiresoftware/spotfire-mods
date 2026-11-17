# Spotfire.Dxp.Application.Layout

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/layout`, e.g. `import { DockingPlacement } from "spotfire/dxp/application/layout";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Layout

- **DockingPlacement** (class): The docking placement of a Panel.
  - import: `spotfire/dxp/application/layout`
  - Index, Region
- **LayoutDefinition** (class): Defines the layout structure and content to be applied within a Page.
  - import: `spotfire/dxp/application/layout`
  - Add(), BeginSideBySideSection(), BeginStackedSection(), EndSection()
- **PanelRegion** (class; extends Enum): Specifies which edge of a page to dock a panel to.
  - import: `spotfire/dxp/application/layout`
  - static: Bottom, Left, Right
- **PanelState** (class): Represents the panel state.
  - import: `spotfire/dxp/application/layout`
  - static: Docked, Popover
- **TileMode** (class; extends Enum): How to generally arrange Visuals within a Page.
  - import: `spotfire/dxp/application/layout`
  - static: Evenly, Horizontally, Maximize, Vertically
- **VisualizationAreaSize** (class; extends DocumentNode; implements ITransactions): The visualization area size.
  - import: `spotfire/dxp/application/layout`
  - FitToWindow, Size
