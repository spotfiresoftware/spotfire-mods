# TDD: <same title as the BRD>

The technical design that meets BRD.md. Keep it to about a page; the code holds the detail.

## Parts

| Part | Kind | Does |
| --- | --- | --- |
| `<skill-id>` | skill | <when the assistant uses it; its steps in one line> |
| `<script-id>` | read-only script | <what it reads or computes; what it returns> |
| `<script-id>` | action script | <what it adds or changes> |

## Requirements → parts

| Requirement | Met by | Verified by |
| --- | --- | --- |
| R1 | <part(s)> | <the run_verification check, an assertion script, or the review> |

Every requirement of the BRD has a row. One that no part meets is listed under the BRD's open questions or out of scope.

## Data requirements

The data each script needs, as **roles**: the scripts take the table and each column as parameters, and Spotfire's
assistant fills them in from the user's analysis. The skill's "Data it needs" section says the same in plain words.

| Role (parameter) | Holds | Type | Grain and table | How to recognise it | In the open analysis |
| --- | --- | --- | --- | --- | --- |
| `<table>` | <rows of what> | data table | <one row per …> | <…> | `<table name>` (for testing only) |
| `<valueColumn>` | <what the values are, unit> | real | per row | <name hints, value range, unit> | `<column name>` |

Note what the scripts must cope with on other analyses: other names, another unit, a date instead of a period number,
the attributes on a second table.

## Computations

<Each figure the scripts compute: the formula, which rows count, how it is aggregated (a ratio of sums or an average of
ratios), periods, rounding, ties, empty and missing values. A figure the BRD defines quotes the BRD's rule.>

## Running again

<What each action script adds, the name or title it finds it by next time, and what it reuses or rebuilds.>

## Verification

<Per script: the arguments it runs with (`run_verification`), the total or known value its result is checked against,
and the assertion script or render for each action script.>
