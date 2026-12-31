---
name: "visualizations/standard-tile-layer--geographical-base-map"
title: "Standard tile layer — geographical base map"
version: "1.0.0"
---

## Standard tile layer — geographical base map

Only add a tile layer when the pane is geographical. The tile layer renders the background map (streets, terrain, satellite); marker / feature layers sit on top of it. Without a tile layer, a geographical map shows markers floating over a blank canvas — usually a bug.

```typescript
// Geographical map: add the base tile layer first so it renders underneath
// the marker / feature layers added later. The order of AddNew*Layer calls
// determines z-order (first added = bottom of the stack).
const tileLayer = map.Layers.AddNewStandardTileLayer();
// tileLayer exposes server-URL / style properties when a non-default tile
// source is required; leave at defaults for the standard OpenStreetMap-style tiles.
```
