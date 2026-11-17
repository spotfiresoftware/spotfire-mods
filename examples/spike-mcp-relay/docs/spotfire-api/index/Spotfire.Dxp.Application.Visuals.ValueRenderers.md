# Spotfire.Dxp.Application.Visuals.ValueRenderers

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/visuals/valuerenderers`, e.g. `import { GeometryRendererSettings } from "spotfire/dxp/application/visuals/valuerenderers";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Visuals.ValueRenderers

- **GeometryRendererSettings** (class; extends ValueRendererSettings; implements ITransactions): Renderer settings for the GeometryRenderer.
  - import: `spotfire/dxp/application/visuals/valuerenderers`
  - BorderColor, BorderWidth, ShapeColor
- **ImageFromUrlRendererSettings** (class; extends ValueRendererSettings; implements ITransactions): Renderer settings for the ImageFromUrlRenderer.
  - import: `spotfire/dxp/application/visuals/valuerenderers`
  - UrlTemplate
- **LinkValueRendererSettings** (class; extends ValueRendererSettings; implements ITransactions): Renderer settings for the link value renderer.
  - import: `spotfire/dxp/application/visuals/valuerenderers`
  - LinkTemplate
- **ValueRendererArgs** (class): Renderer settings used by a ValueRenderer when rendering a data value.
  - import: `spotfire/dxp/application/visuals/valuerenderers`
  - DataValue, DataValueProperties, FormattedValue, Height, PixelRatio, Size, Width
  - Equals()
- **ValueRendererResult** (class): A class representing the result from a ValueRenderer.
  - import: `spotfire/dxp/application/visuals/valuerenderers`
  - SetTooltip()
- **ValueRendererSettings** (class; extends DocumentNode; implements ITransactions): An abstract class for a model to be used by a ValueRenderer.
  - import: `spotfire/dxp/application/visuals/valuerenderers`
  - TypeId
- **ValueRendererTypeIdentifiers** (class): Defines the type identifiers for built-in value renderers.
  - import: `spotfire/dxp/application/visuals/valuerenderers`
  - static: BitmapRenderer, DefaultRenderer, GeometryRenderer, ImageFromUrlRenderer, LinkRenderer, VirtualValueRenderer
- **VirtualValueRendererSettings** (class; extends ValueRendererSettings; implements ITransactions): VirtualValueRenderer is a composite renderer, that uses a virtual column producer to get data and then render it using another renderer.
  - import: `spotfire/dxp/application/visuals/valuerenderers`
  - ValueRenderer, VirtualColumnProducer
  - SetValueRenderer(), SetVirtualColumnProducer()
