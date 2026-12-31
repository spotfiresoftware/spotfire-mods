# Nulls and conditional logic

## Rules

- `IsNull`, `Coalesce`, `IFNULL` and `NVL` don't exist: use `SN(value, fallback)` or `If([x] Is Null, fallback, [x])`.
- `If(cond, a, b)`, `Case when ... then ... else ... end`, `[x] in ("a", "b")` all work.

## Nulls and conditional logic

### Use

```text
SN([Target], 0)
If([Target] Is Null, 0, [Target])
If([Target] Is Not Null, 1, 0)
If([Sales] > 400, If([Sales] > 800, "high", "mid"), "low")
Case [Region] when "West" then "W" else "Other" end
Case when [Sales] < 500 then "1. Under 500"
     when [Sales] < 2000 then "2. 500-1,999"
     else "3. 2,000+" end
If([Region] in ("West", "East"), 1, 0)
```

Do **not** use `IsNull`, `Coalesce`, `IFNULL`, or `NVL`. They were invalid on `Sales`, each
throwing `Could not find method '<name>' on line 1, column 1.` Use `SN(value, fallback)` or
`If(value Is Null, fallback, value)`. `in (...)`, string comparisons, nested `If`, simple
`Case`, and searched `Case when` all parsed successfully. Prefix band labels with numbers for
stable lexical order; do not rely on locale-specific labels.

**Verified:** `SN([Target],0)`, `If([Target] Is Null,0,[Target])`, and `Is Not Null` were valid;
`Case` returned `2. 500-1,999` and `in` returned 0 for a nonmatching South row. The null
fallback value itself was not observed: the `Targets` table has no Central row, rather than a
materialized Central null.
