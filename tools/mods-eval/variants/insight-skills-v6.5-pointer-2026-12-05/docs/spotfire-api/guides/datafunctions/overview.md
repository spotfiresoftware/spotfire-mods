---
name: "datafunctions/overview"
title: "Overview"
version: "1.0.0"
---

## Overview

See `data-functions` for
the conceptual overview — input parameter types (Value / Column / Table),
output shapes (Property / Columns / Rows / Table / Join), and the
Python vs TERR vs expression-function distinction.

Data functions execute custom calculations, Python scripts, R scripts, or built-in functions on data. The canonical entry point is the reusable utility `executeMultiInputDataFunction` (see § Reusable Multi-Input Execution Utility below), which:

- Loads inputs as `DataRowReader` (tables) or `DataValue` (scalars).
- Invokes `DataFunctionExecutorService.Execute(invocation)`.
- Returns the `DataFunctionInvocation` and a `dispose()` callback for reader cleanup.
