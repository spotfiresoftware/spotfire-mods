---
name: "visualizations/trellis-panel-axis-vs-grid"
title: "Trellis: panel axis vs grid"
version: "1.0.0"
---

## Trellis: panel axis vs grid

Two trellis modes — pick one, not both:

- **PanelAxis** (single dimension, flows panels left-to-right then wraps). Use for one-per-entity small multiples.
- **RowAxis + ColumnAxis** (explicit 2-D grid). Use when two categorical dimensions both matter (e.g., per-product per-region).

```typescript
import { categoricalAxis } from "../../utils/visualization";

// Single-dimension trellis
chart.Trellis.PanelAxis.Expression = categoricalAxis(entityColumn);

// 2-D grid trellis
chart.Trellis.RowAxis.Expression    = categoricalAxis(rowDimension);
chart.Trellis.ColumnAxis.Expression = categoricalAxis(columnDimension);
```

`PanelAxis` and `RowAxis`/`ColumnAxis` are mutually exclusive — setting one clears the other. Trellis with more than ~50 panels degrades rendering performance — when the entity cardinality is unbounded, document it as an assumption in TDD Section 1.4 and consider color-by instead.
