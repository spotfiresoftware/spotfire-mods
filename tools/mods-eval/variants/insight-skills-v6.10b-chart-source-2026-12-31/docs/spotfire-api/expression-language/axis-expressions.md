# Axis expressions

## Rules

- Categorical slots take `<[Column]>`, continuous ones `[Column]` or an aggregation; `Continuous expression not allowed` means the brackets are wrong.
- Several measures on the value axis need `<[Axis.Default.Names]>` on the category or color axis.
- Escape names built into expressions: `]` doubles (`[A]]B]`), or use `column.NameEscapedForExpression`.

## Axis expressions

### Use

```typescript
bar.XAxis.Expression = "<[Region]>";                         // categorical
bar.XAxis.Expression = "<[Region] NEST [Product]>";          // nested categorical
bar.YAxis.Expression = "Sum([Sales])";                       // continuous
bar.YAxis.Expression = "Sum([Sales]) As [Sales Total], Avg([Sales]) As [Sales Average]";
line.XAxis.Expression = "[OrderDate]";                       // continuous
line.YAxis.Expression = "Sum([Sales]) OVER (AllPrevious([Axis.X]))";
```

Use `<...>` for categorical/grouping slots (BarChart X, color, trellis); use bare `[Column]`
for continuous columns and aggregate value axes. Do not put `<...>` around a continuous
measure. `As [Display name]` labels a measure; multiple measures are comma-separated.
Column names with spaces are `[Order Date]`; a literal `]` is doubled: a column named `A]B`
is `[A]]B]`.

`$esc` and `$map` are **real Spotfire property functions**, not TypeScript helpers:
`$esc(${property})` brackets a property value and doubles `]`; `$map("[${PropertyName}]",
" NEST")` maps a list-valued property into one expression. Their catalog signatures were
verified on `Sales`. For a column name known in TypeScript, prefer an API escape helper or
`name.replaceAll("]", "]]" )` before wrapping it; never concatenate unescaped names.

**Verified:** a live BarChart accepted `<[Region]>`, `<[Region] NEST [Product]>`,
`Sum([Sales])`, both `As` measures, `[Order Date]`, and `[A]]B]`; a LineChart accepted the
continuous date and axis windows above.
