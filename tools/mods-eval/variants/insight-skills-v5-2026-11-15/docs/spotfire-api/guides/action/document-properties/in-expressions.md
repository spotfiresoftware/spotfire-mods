---
name: "action/document-properties/in-expressions"
title: "Document properties in expressions"
version: "1.0.0"
---

## Rules

- `DocumentProperty("name")` or `${name}`; they are not composable (no `${DocumentProperty(...)}`).
- In a TypeScript template string write `\${name}`.

### 4. Expression-reference forms — `DocumentProperty(...)` vs `${name}`

Spotfire has two equivalent ways to reference a document property's value inside a column expression (`YAxis.Expression`, `XAxis.Expression`, calculated columns, `CustomExpression`). They are NOT composable.

- **`DocumentProperty("name")`** — expression function. Use directly inside any expression:

  ```
  Sum([daily_gap_bopd]) * DocumentProperty("oilPriceUsdPerBbl") as [Daily Revenue at Risk]
  ```

- **`${name}`** — expression-string substitution (just the bare property name, NOT wrapped in `DocumentProperty(...)`). Resolved at parse time. Equivalent to the function form, just terser:

  ```
  Sum([daily_gap_bopd]) * ${oilPriceUsdPerBbl} as [Daily Revenue at Risk]
  ```

The function form is preferred when authoring the expression inside a TypeScript template literal, because `${...}` collides with JS interpolation and would have to be escaped as `\${...}`. Pick one form per call site; never combine them. The malformed mash-up `${DocumentProperty("name")}` produces a parse error at chart-render time:

> DocumentProperty("name") is undefined in ${DocumentProperty("name")}
