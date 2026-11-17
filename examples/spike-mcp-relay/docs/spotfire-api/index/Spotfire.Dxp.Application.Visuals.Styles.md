# Spotfire.Dxp.Application.Visuals.Styles

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/visuals/styles`, e.g. `import { ColorType } from "spotfire/dxp/application/visuals/styles";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Visuals.Styles

- **ColorType** (class; extends Enum) [since 2.2]: An enum used to specify how a color shall be interpreted.
  - import: `spotfire/dxp/application/visuals/styles`
  - static: Default, Specific
- **Fill** (class) [since 2.2]: Represents setting for how to fill an area when its is drawn.
  - import: `spotfire/dxp/application/visuals/styles`
  - Color, ColorLightnessFactor, ColorType
  - Equals(), WithColor(), WithDefaultColor()
- **MarkerStyle** (class) [since 2.2]: Represents the settings for a marker, including its shape, color and size.
  - import: `spotfire/dxp/application/visuals/styles`
  - Color, ColorLightnessFactor, ColorType, Shape, Size
  - Equals(), WithColor(), WithDefaultColor(), WithShape(), WithSize()
- **Stroke** (class) [since 2.2]: Represents the settings for a line, including its line style and color.
  - import: `spotfire/dxp/application/visuals/styles`
  - Color, ColorLightnessFactor, ColorType, Style, Width
  - Equals(), WithColor(), WithDefaultColor(), WithStyle(), WithWidth()
