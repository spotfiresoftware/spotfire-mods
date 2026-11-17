# Spotfire.Dxp.Data.Formats.Stdf

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/data/formats/stdf`, e.g. `import { StdfColumnMetadata } from "spotfire/dxp/data/formats/stdf";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Data.Formats.Stdf

- **StdfColumnMetadata** (class; extends StdfMetadataCollection) [since 2.1]: Represents column-level metadata in STDF.
  - import: `spotfire/dxp/data/formats/stdf`
  - AssignedProperties, DataType, Name
  - [Symbol.iterator](), ImmutableCopy(), MutableCopy(), ValidateComplete()
- **StdfMetadataCollection** (class) [since 2.1]: Represents metadata for a table or column in STDF.
  - import: `spotfire/dxp/data/formats/stdf`
  - Count, IsImmutable
  - [Symbol.iterator](), AddOrReplaceProperty(), AddProperty(), GetEnumerator(), GetProperty(), RemoveProperty(), TryGetProperty()
- **StdfMetadataProperty** (class) [since 2.1]: Represents a metadata property for a data table or column in STDF.
  - import: `spotfire/dxp/data/formats/stdf`
  - Name, Value, ValueType
- **StdfTableMetadata** (class; extends StdfMetadataCollection) [since 2.1]: Represents immutable table and column metadata in STDF.
  - import: `spotfire/dxp/data/formats/stdf`
  - Columns
  - [Symbol.iterator](), GetAllColumnProperties()
- **StdfTableMetadataBuilder** (class; extends StdfMetadataCollection) [since 2.1]: Represents table and column metadata in STDF.
  - import: `spotfire/dxp/data/formats/stdf`
  - Columns
  - [Symbol.iterator](), AddColumn(), Build()
- **StdfTableReader** (class) [since 2.1]: This class provides a simple interface for reading data on the STDF format.
  - import: `spotfire/dxp/data/formats/stdf`
  - ColumnCount, TableMetadata
  - Close(), Dispose(), ReadLine(), ReadValue(), Reset()
  - static: TryParseFormatHeader()
- **StdfTableWriter** (class) [since 2.1]: This class provides a simple interface for writing data to the STDF format.
  - import: `spotfire/dxp/data/formats/stdf`
  - Close(), Dispose(), Flush(), WriteLine(), WriteValue()
- **StdfValueType** (class) [since 2.1]: Represents the type of a data value or metadata property in STDF.
  - import: `spotfire/dxp/data/formats/stdf`
  - DefaultValue, IsArrayType, IsSimpleType, IsSupportedInStdfVersionOne, NullValue, RuntimeType, TypeId, TypeName, TypeNameInStdfVersionOne
  - ErrorValue(), FormatValue(), GetErrorString(), IsErrorValue(), IsInvalidValue(), IsNullValue(), TryParseValue()
  - static: FromRuntimeType(), GetValueType(), GetValueTypeFromId(), IsArrayTypeId(), IsSimpleTypeId(), Binary, Bool, Date, DateTime, Decimal, Double, Float, Int, Long, String, Time, TimeSpan
- **StdfValueTypeId** (class; extends Enum) [since 2.1]: Type identifiers for value types in STDF.
  - import: `spotfire/dxp/data/formats/stdf`
  - static: BinaryType, BoolType, DateTimeType, DateType, DecimalType, DoubleType, FloatType, IntType, LongType, StringType, TimeSpanType, TimeType, UnknownType
