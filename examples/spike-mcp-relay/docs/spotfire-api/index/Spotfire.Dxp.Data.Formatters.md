# Spotfire.Dxp.Data.Formatters

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/data/formatters`, e.g. `import { BooleanFormatter } from "spotfire/dxp/data/formatters";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Data.Formatters

- **BooleanFormatter** (class; extends DataFormatterBase; implements IDataFormatter): Formatter for boolean values.
  - import: `spotfire/dxp/data/formatters`
- **DataFormatterBase** (class; implements IDataFormatter): Abstract base class for formatters.
  - import: `spotfire/dxp/data/formatters`
  - CultureName, EmptyString, ExactParse, IsLocalized, IsReadOnly
  - Clone(), Format(), FormatInvalid(), Parse(), TryParse()
  - static: AsReadOnly()
- **DateTimeFormatter** (class; extends DataFormatterBase; implements IDataFormatter): Formatter for Date, Time, or DateTime values.
  - import: `spotfire/dxp/data/formatters`
  - DateTimeStyles, FormatString
- **DecimalDigitsMode** (class; extends Enum): Defines how decimal digits should be handled by a NumberFormatter.
  - import: `spotfire/dxp/data/formatters`
  - static: Auto, Specific
- **IDataFormatter** (interface): Converts an object to and from a string representation.
  - import: `spotfire/dxp/data/formatters`
  - Format(), FormatInvalid(), Parse(), TryParse()
- **NumberFormatCategory** (class; extends Enum): Defines the different number format categories supported by NumberFormatter.
  - import: `spotfire/dxp/data/formatters`
  - static: Currency, Custom, General, Number, Percentage, Scientific
- **NumberFormatNegativePattern** (class; extends Enum): Defines how negative values are formatted.
  - import: `spotfire/dxp/data/formatters`
  - static: NegativeSign, Parentheses
- **NumberFormatter** (class; extends DataFormatterBase; implements IDataFormatter): Abstract base class for number formatters.
  - import: `spotfire/dxp/data/formatters`
  - Category, CurrencyCultureName, DecimalDigits, DecimalDigitsMode, FormatString, GroupSeparatorEnabled, NegativePattern, NumberStyles, ShortFormattingEnabled, ShortFormattingSymbolScheme, UseEngineeringNotation
- **ShortFormattingSymbol** (class): Represents a symbol to substitute a power of 10, used when formatting with short number format.
  - import: `spotfire/dxp/data/formatters`
  - Exponent, Symbol
- **ShortFormattingSymbolScheme** (class): Represents a named list of ShortFormattingSymbol objects, used when formatting with short number format.
  - import: `spotfire/dxp/data/formatters`
  - Name, Symbols
  - static: Standard
- **StringFormatter** (class; extends DataFormatterBase; implements IDataFormatter): Formatter for string values.
  - import: `spotfire/dxp/data/formatters`
  - Truncate
- **TimeSpanFormatter** (class; extends DataFormatterBase; implements IDataFormatter): Formatter for TimeSpan values.
  - import: `spotfire/dxp/data/formatters`
