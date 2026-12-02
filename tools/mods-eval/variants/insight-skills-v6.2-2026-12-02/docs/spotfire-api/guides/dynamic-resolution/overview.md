---
name: "dynamic-resolution/overview"
title: "Overview"
version: "1.0.0"
---

## Overview

Insight agents must work with **any dataset** that contains the required semantic features (e.g., a time column, a production rate, a well identifier) — not just specific hardcoded table/column names. At runtime, the agent resolves the correct tables and columns by:

1. **Inspecting the active visualization's configuration** (axis expressions, trellis, color-by, data filter)
2. **Enumerating available tables and columns** in the document
3. **Using the LLM** to map required semantic features to actual column names

This approach allows the same agent to work across different datasets as long as they contain the necessary features.
