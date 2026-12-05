---
name: spotfire-document-properties
description: Use when the user wants to change a value themselves and see the analysis update - an assumption, a rate, a threshold, a what-if or scenario input - or when a value is shared between charts or scripts. Covers document properties, controls the user edits, and expressions that read them.
---
<!-- Managed by @spotfire/mods-sdk 1.3.0: `npx mods-sdk coding-agent update` replaces this file. -->

# Values the user changes

- **The value is a document property,** not a constant in a script or an expression. Register
  it only when it is absent, so running the script again keeps the user's value
  (`node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/action/document-properties.md`, helpers in
  `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/utils/documentProperties.ts`).
- **The chart reads it in its expression**, `DocumentProperty("Growth")` or `${Growth}`, so it
  updates as soon as the user changes the value, with no script run. In a TypeScript template
  string, escape `\${Growth}`. See `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/expression-language.md`.
- **Tell the user how to change it.** A script cannot create an input field or slider bound to
  the property (checked live). Add a text area that names the property, shows its current value
  and says to change it under *Edit > Document Properties*
  (`node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/action/text-area-property-controls.md`), and have the skill say
  the same.
- **Rerun safety:** find the text area and the chart by title before adding them.

Design: `node_modules/@spotfire/mods-sdk/knowledge/design-patterns/editable-document-property.md`.
