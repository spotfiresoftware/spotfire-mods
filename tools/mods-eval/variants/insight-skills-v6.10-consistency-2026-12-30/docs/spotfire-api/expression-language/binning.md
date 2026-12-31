# Binning and banding

## Rules

- Bands: a `Case when ... then ... end` column; give labels an order ("1. ...") or a custom sort order.
- `BinByEvenIntervals`, `BinBySpecificLimits`, `BinByDateTime([Date], "Year.Month", 1)` exist.

## Binning and banding

### Use

```text
Case when [Sales] < 500 then "1. Under 500"
     when [Sales] < 2000 then "2. 500-1,999"
     else "3. 2,000+" end
BinByEvenIntervals([Sales], 3)
BinBySpecificLimits([Sales], 1000, 2000, 3000)
BinByDateTime([OrderDate], "Year.Month", 1)
```

`BinByEvenIntervals` divides the value range into equal-width intervals. Specific limits are
the break points. `BinByDateTime` takes a hierarchy string and pruning level; examples include
`"Year"`, `"Year.Quarter"`, and `"Year.Month"`. The catalog also has `BinByEvenDistribution`;
do not assume “even” names mean the same binning strategy—ask Spotfire's tool that describes functions (currently
`describe_functions`) about the source table.

**Verified:** all three bin functions were valid; sampled outputs included `x < 6376.87`,
`1000.00 < x ≤ 2000.00`, and `2025.Sep`.
