---
name: spotfire-document-properties
description: Use when the user wants to change a value themselves and see the analysis update - an assumption, a rate, a threshold, a what-if or scenario input - or when a value is shared between charts or scripts. Covers document properties, controls the user edits, and expressions that read them.
---

# Values the user changes

- **The value is a document property,** not a constant in a script or an expression. Register
  it only when it is absent, so running the script again keeps the user's value
  (`docs/spotfire-api/guides/action/document-properties.md`, helpers in
  `docs/spotfire-api/guides/utils/documentProperties.ts`).
- **The chart reads it in its expression**, `DocumentProperty("Growth")` or `${Growth}`, so it
  updates as soon as the user changes the value, with no script run. In a TypeScript template
  string, escape `\${Growth}`. See `docs/spotfire-api/expression-language.md`.
- **Tell the user how to change it.** A script cannot create an input field or slider bound to
  the property (checked live). Add a text area that names the property, shows its current value
  and says to change it under *Edit > Document Properties*
  (`docs/spotfire-api/guides/action/text-area-property-controls.md`), and have the skill say
  the same.
- **Rerun safety:** find the text area and the chart by title before adding them.

Design: `docs/design-patterns/editable-document-property.md`.
