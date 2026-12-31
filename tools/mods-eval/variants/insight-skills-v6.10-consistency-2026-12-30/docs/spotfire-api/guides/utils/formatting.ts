/**
 * Number formats on visualization axes and on columns.
 * Split from the toolkit's single visualization helper file; copy only the files you use.
 */
const { ScatterPlot, LineChart, BarChart, CombinationChart, KpiChart } = Spotfire.Dxp.Application.Visuals;
const { NumberFormatCategory, DecimalDigitsMode, NumberFormatter } = Spotfire.Dxp.Data.Formatters;
const { DataType } = Spotfire.Dxp.Data;

/**
 * Give every number slot of a visualization's `Formatting` object a new
 * formatter of its own data type, configured by `configure`, and assign
 * it. Shared by {@link applyIntegerFormat}, {@link applyNumberFormat} and
 * {@link applyPercentageFormat}.
 *
 * Non-obvious points the API spreads across multiple classes (verified
 * in Spotfire 74.0 through `run_verification`):
 *
 *  - **The slots of a new chart are `null`.** `Formatting` exposes the
 *    `IntegerFormatter`, `LongIntegerFormatter`, `RealFormatter`,
 *    `SingleRealFormatter` and `CurrencyFormatter` slots, and on a new
 *    chart they are `null` even after `AutoConfigure()` and the axis
 *    expressions: `null` means "use the column's format". Changing the
 *    formatters already in the slots therefore changes nothing on a new
 *    chart. Create a formatter and **assign** it to the slot.
 *  - **Each slot takes a formatter of its own data type.** Create it from
 *    the slot's type: `DataType.Integer.CreateLocalizedFormatter()` for
 *    `IntegerFormatter`, `DataType.Real…` for `RealFormatter`, and so on,
 *    narrowed with `.Cast(NumberFormatter)`. A formatter of another type,
 *    e.g. a Real formatter in `IntegerFormatter`, fails a debug assertion
 *    in Spotfire, which in a debug build stops Spotfire with a dialog.
 *    Never create every slot's formatter from one column's data type.
 *  - **Only the slot of the axis value's data type matters.** The sum of
 *    a Real column is Real, so `RealFormatter` alone formats it. Setting
 *    every number slot covers expressions whose type is not known in
 *    advance.
 *  - **`new NumberFormatter()` throws.** The constructor is documented
 *    `@deprecated, will throw at runtime`; use the factory above.
 *  - **`DecimalDigits` is silently ignored unless `DecimalDigitsMode`
 *    is `Specific`.** The default `Auto` mode picks digits per value.
 *  - **Configure before assigning.** The `LongIntegerFormatter` and
 *    `SingleRealFormatter` setters store a read-only copy of the
 *    formatter, so changes made after the assignment are lost.
 */
function setNumberFormatters(
    formatting: Spotfire.Dxp.Application.Visuals.Formatting,
    configure: (formatter: Spotfire.Dxp.Data.Formatters.NumberFormatter) => void,
): void {
    const create = (dataType: Spotfire.Dxp.Data.DataType) => {
        const formatter = dataType.CreateLocalizedFormatter().Cast(NumberFormatter);
        configure(formatter);
        return formatter;
    };
    formatting.IntegerFormatter = create(DataType.Integer);
    formatting.LongIntegerFormatter = create(DataType.LongInteger);
    formatting.RealFormatter = create(DataType.Real);
    formatting.SingleRealFormatter = create(DataType.SingleReal);
}

/**
 * Format a visualization axis as **whole numbers with grouping** (e.g.
 * `1234567` → `1,234,567`). Use on `viz.YAxis.Scale.Formatting`,
 * `viz.XAxis.Scale.Formatting`, or `viz.ColorAxis.Scale.Formatting` for
 * any ScaleAxis-based chart (`BarChart`, `LineChart`, `ScatterPlot`,
 * `CombinationChart`, …) when the axis is bound to a user-supplied
 * column or to a mixed expression that has no single source column to
 * inherit a `column.Properties.Formatter` from. For agent-owned tables,
 * prefer {@link setColumnNumberFormat} so every chart bound to the
 * table inherits the format consistently. Call it after the axis
 * expression is set. See {@link setNumberFormatters} for what the API
 * requires.
 */
export function applyIntegerFormat(
    formatting: Spotfire.Dxp.Application.Visuals.Formatting,
): void {
    setNumberFormatters(formatting, (f) => {
        f.Category = NumberFormatCategory.Number;
        f.DecimalDigitsMode = DecimalDigitsMode.Specific;
        f.DecimalDigits = 0;
        f.GroupSeparatorEnabled = true;
    });
}

/**
 * Format a visualization axis with a fixed number of `decimalDigits`
 * (default `0`) and grouping (`1234.5` → `1,234.5`). Same call shape as
 * {@link applyIntegerFormat}.
 *
 * For axes bound to a single agent-owned column, prefer
 * {@link setColumnNumberFormat} — it sets the format on the bound
 * `DataColumn` once at the production site, and every chart that later
 * binds to the table inherits it.
 */
export function applyNumberFormat(
    formatting: Spotfire.Dxp.Application.Visuals.Formatting,
    decimalDigits: number = 0,
): void {
    setNumberFormatters(formatting, (f) => {
        f.Category = NumberFormatCategory.Number;
        f.DecimalDigitsMode = DecimalDigitsMode.Specific;
        f.DecimalDigits = decimalDigits;
        f.GroupSeparatorEnabled = true;
    });
}

/**
 * Format a visualization axis as a **percentage** with `decimalDigits`
 * digits (default `1`). The displayed value is the bound number
 * multiplied by 100 with a `%` suffix — so a column of fractions like
 * `0.15` renders as `15.0 %`, not `0.15 %`. Use for axes whose value is
 * already a fraction; do *not* multiply by 100 in the axis expression
 * as well. For agent-owned tables, prefer {@link setColumnNumberFormat}
 * with `{ percentage: true }`.
 */
export function applyPercentageFormat(
    formatting: Spotfire.Dxp.Application.Visuals.Formatting,
    decimalDigits: number = 1,
): void {
    setNumberFormatters(formatting, (f) => {
        f.Category = NumberFormatCategory.Percentage;
        f.DecimalDigitsMode = DecimalDigitsMode.Specific;
        f.DecimalDigits = decimalDigits;
    });
}

/**
 * Set the displayed number format on a single column of `table`. This
 * is the **default** path for agent-owned tables (supporting tables
 * built via the `addOrReplaceTable` / `writeTable`, `Tables.Add(name, dataFlow)`,
 * persistent data-function outputs) — the format is set once at the
 * production site, every chart bound to the column inherits it, and
 * the result is invariant to chart-construction timing.
 *
 * **Required** for `KpiChart` headline tiles: the big number on each
 * tile is sourced from the bound `DataTable` column's
 * `Properties.Formatter`, *not* from `KpiYAxis.Formatting` (which
 * controls only the hidden sparkline scale). Mutating
 * `KpiYAxis.Formatting…DecimalDigits` has no effect on the headline
 * value and is the most common cause of "I set DecimalDigits = 0 but
 * the tile still shows 12.00".
 *
 * Non-obvious points the API spreads across multiple classes:
 *
 *  - **`new NumberFormatter()` throws.** The constructor is
 *    `@deprecated, throws at runtime`. The canonical factory is
 *    `column.Properties.DataType.CreateLocalizedFormatter()`, which
 *    returns `IDataFormatter` — narrow it via the strongly-typed
 *    `.Cast(NumberFormatter)` API method (which performs a real
 *    runtime type-check); do **not** reach for `as unknown as
 *    NumberFormatter`, which bypasses the check.
 *  - **`column.Properties.Formatter.Clone()` also throws.** `Formatter`
 *    is typed as `IDataFormatter`, and `Clone()` is not exposed to
 *    script (`current.Clone is not a function` at runtime). The factory
 *    above is the only working path.
 *  - **`DecimalDigits` is silently ignored unless `DecimalDigitsMode`
 *    is `Specific`.** The default `Auto` mode picks digits per value
 *    (yielding the familiar `12.00` / `1234.50` output).
 *  - **`GroupSeparatorEnabled` has no effect on `Percentage`.** The
 *    helper skips setting it when `options.percentage` is `true`.
 *
 * @param table — the `DataTable` that owns the column (must be
 *   agent-derived; never call this on a user-supplied table whose
 *   formatting policy the agent doesn't own).
 * @param columnName — the column to format. Throws if absent.
 * @param options.decimalDigits — defaults to `0`.
 * @param options.useGrouping — defaults to `true`. Ignored when
 *   `percentage` is `true`.
 * @param options.percentage — when `true`, format as percent
 *   (`Category = Percentage`). The displayed value is the bound number
 *   multiplied by 100 with a `%` suffix.
 */
export function setColumnNumberFormat(
    table: Spotfire.Dxp.Data.DataTable,
    columnName: string,
    options: { decimalDigits?: number; useGrouping?: boolean; percentage?: boolean } = {},
): void {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (!table.Columns.TryGetValue(columnName, out.out)) {
        throw new Error(
            `setColumnNumberFormat: table '${table.Name}' has no column '${columnName}'.`,
        );
    }
    const col = out.value!;
    const fmt = col.Properties.DataType.CreateLocalizedFormatter().Cast(NumberFormatter);
    fmt.Category = options.percentage
        ? NumberFormatCategory.Percentage
        : NumberFormatCategory.Number;
    fmt.DecimalDigitsMode = DecimalDigitsMode.Specific;
    fmt.DecimalDigits = options.decimalDigits ?? 0;
    if (!options.percentage) {
        fmt.GroupSeparatorEnabled = options.useGrouping ?? true;
    }
    col.Properties.Formatter = fmt;
}
