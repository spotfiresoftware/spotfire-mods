# Spotfire.Dxp.Framework.Styles

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/styles`, e.g. `import { Align } from "spotfire/dxp/framework/styles";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.Styles

- **Align** (class; extends Enum) [since 2.4]: Horizontal alignment
  - import: `spotfire/dxp/framework/styles`
  - static: Center, Left, Right
- **BorderRadius** (class): Represents border radius for a corner in a box.
  - import: `spotfire/dxp/framework/styles`
  - X, Y
  - Equals(), GetHashCode(), ToString()
  - static: Zero
- **BorderStyle** (class; extends Enum): Controls how borders appear.
  - import: `spotfire/dxp/framework/styles`
  - static: Dashed, Dotted, Double, None, Solid
- **ColorInfo** (class): Represents a color with three bytes for the r,g,b components and a float for alpha.
  - import: `spotfire/dxp/framework/styles`
  - A, B, G, IsOpaque, IsTransparent, R
  - Equals(), GetHashCode(), ToArgb(), ToColor(), ToString()
  - static: Transparent
- **FontMetadata** (class): Font metadata required for rendering.
  - import: `spotfire/dxp/framework/styles`
  - FamilyName, FontStyleFlags, Size, Unit
  - WithSize(), WithStyle()
- **FontStyle** (class; extends Enum): Controls the font style.
  - import: `spotfire/dxp/framework/styles`
  - static: Italic, Normal, Oblique
- **FontStyleFlags** (class; extends Enum): Flags for styling fonts.
  - import: `spotfire/dxp/framework/styles`
  - static: Bold, Italic, Regular, Strikeout, Underline
- **FontUnit** (class; extends Enum): The rendering unit of the font.
  - import: `spotfire/dxp/framework/styles`
  - static: Pixel, Point
- **FontWeight** (class; extends Enum): Controls the font weight.
  - import: `spotfire/dxp/framework/styles`
  - static: Bold, Bolder, Lighter, Normal, W100, W200, W300, W400, W500, W600, W700, W800, W900
- **StyleProperties** (class): A collection of properties describing the styles of a user interface element.
  - import: `spotfire/dxp/framework/styles`
  - BackgroundColor, BorderBottomColor, BorderBottomLeftRadius, BorderBottomRightRadius, BorderBottomWidth, BorderLeftColor, BorderLeftWidth, BorderRightColor, BorderRightWidth, BorderStyle, BorderTopColor, BorderTopLeftRadius, BorderTopRightRadius, BorderTopWidth, Color, FontFamily, FontSize, FontStyle, FontWeight, MarginBottom, MarginLeft, MarginRight, MarginTop, PaddingBottom, PaddingLeft, PaddingRight, PaddingTop, SecondaryColor
  - CreateFontMetadata(), GetEffectiveBackgroundColor(), ToInlineCss()
- **TextAlign** (class; extends Enum): Text alignment
  - import: `spotfire/dxp/framework/styles`
  - static: Center, Left, Right
- **TextDirection** (class; extends Enum) [since 2.2]: Describes the orientation in which text is rendered.
  - import: `spotfire/dxp/framework/styles`
  - static: BottomUp, LeftRight, TopDown
- **VerticalAlign** (class; extends Enum) [since 2.4]: Describes how to vertically position/align something that is rendered.
  - import: `spotfire/dxp/framework/styles`
  - static: Bottom, Middle, Top
- **VerticalTextAlign** (class; extends Enum) [since 2.2]: Describes how to vertically position/align text that is rendered.
  - import: `spotfire/dxp/framework/styles`
  - static: Bottom, Middle, Top
