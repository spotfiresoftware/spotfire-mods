# Document properties in expressions

## Rules

- `DocumentProperty("Name")` or `${Name}`; register the property first.
- In a TypeScript template string write `\${Name}`, never `${DocumentProperty(...)}`.
- A calculated column that reads a property recomputes when the property changes.

## Document properties

### Use

```text
[Sales] * (1 + DocumentProperty("Growth"))
[Sales] * (1 + ${Growth})
```

`DocumentProperty("Growth")` is an expression function. `${Growth}` is bare property
substitution resolved while the expression is parsed. In a TypeScript template literal,
prefer `DocumentProperty("Growth")` or escape the dollar (`\${Growth}`); never write
`${DocumentProperty("Growth")}`.

Register a typed property before using it, then set the live value when this run owns it:

```typescript
import { DataProperty, DataPropertyClass, DataType } from "spotfire/dxp/data";

const p = OutParam.create(DataProperty);
if (!document.Data.Properties.TryGetProperty(DataPropertyClass.Document, "Growth", p.out)) {
    const created = OutParam.create(DataProperty);
    created.value = DataProperty.CreateCustomPrototype(
        "Growth", DataType.Real, DataProperty.DefaultAttributes,
    );
    document.Data.Properties.AddProperty(DataPropertyClass.Document, created);
}
document.Properties.Set("Growth", 0.10);
const c = table.Columns.AddCalculatedColumn("Adjusted", 
    '[Sales] * (1 + DocumentProperty("Growth"))');
```

**Verified:** after setting `Growth` to `0.10`, then `0.20`, the same calculated column
recomputed (sample `1560.45 → 1716.50 → 1872.54`); its `IsValid` stayed true. Unregistered
`DocumentProperty("Growth")` failed with `The document property 'Growth' does not exist.`;
`${Growth}` failed with `Growth is undefined in ${Growth}`.
