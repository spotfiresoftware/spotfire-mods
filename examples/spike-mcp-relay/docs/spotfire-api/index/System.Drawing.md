# System.Drawing

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `system/drawing`, e.g. `import { Color } from "system/drawing";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## System.Drawing

- **Color** (class): Represents an ARGB (alpha, red, green, blue) color.
  - A, B, G, R
  - GetBrightness(), GetHue(), GetSaturation()
  - static: FromArgb()
- **Point** (class): Represents an ordered pair of integer x- and y-coordinates that defines a point in a two-dimensional plane.
  - IsEmpty, X, Y
  - Offset()
  - static: Add(), Ceiling(), Round(), Subtract(), Truncate(), Empty
- **PointF** (class): Represents an ordered pair of floating-point x- and y-coordinates that defines a point in a two-dimensional plane.
  - IsEmpty, X, Y
  - static: Add(), Subtract(), Empty
- **Rectangle** (class): Stores a set of four integers that represent the location and size of a rectangle
  - Bottom, Height, Left, Right, Top, Width, X, Y
  - Contains(), Inflate(), Intersect(), IntersectsWith(), Offset()
- **Size** (class): Stores an ordered pair of integers, which specify a Height and Width.
  - Height, IsEmpty, Width
  - static: Add(), Ceiling(), Round(), Subtract()
- **SizeF** (class): Stores an ordered pair of floating-point numbers, typically the width and height of a rectangle.
  - Height, IsEmpty, Width
  - ToSize()
  - static: Add(), Subtract()
