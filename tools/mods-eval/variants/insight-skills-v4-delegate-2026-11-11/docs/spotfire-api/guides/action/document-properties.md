---
name: "action/document-properties"
title: "Document Properties"
version: "1.0.0"
---

## Document Properties

## Rules

- A value the user edits at runtime is a custom document property: registered by an action script, read by
  expressions (`DocumentProperty("name")` or `${name}`) and by read-only scripts (`document.Properties.Get(name)`).
- Register it only when it is absent, so running the script again keeps the user's value; then set the value.
- Never declare document properties in `mod-manifest.json`: the mod fails to load ("Top level property 'properties'
  is not supported").
- `document.Properties.Get(name)` / `.Set(name, value)`; there is no `GetProperty` or `SetProperty`.
- Names are identifier-style (no spaces).

The helpers are in [`utils/documentProperties.ts`](../utils/documentProperties.ts). The topics:

| Topic | File |
| --- | --- |
| naming, registering (the register-then-assign steps) | [document-properties/register.md](document-properties/register.md) |
| the registry versus the live values | [document-properties/registry-and-values.md](document-properties/registry-and-values.md) |
| `DocumentProperty("name")` versus `${name}` in expressions | [document-properties/in-expressions.md](document-properties/in-expressions.md) |
| reading the value in a read-only script; pitfalls | [document-properties/reading.md](document-properties/reading.md) |
| letting the user change it: text areas | [text-area-property-controls.md](text-area-property-controls.md) |
