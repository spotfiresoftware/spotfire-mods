# System

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `system`, `system/globalization`, `system/net`, `system/text`, e.g. `import { Action } from "system";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## System

- **Action** (class): Encapsulates a method that has zero or one parameter and does not return a value.
- **Boolean** (class): Represents a Boolean (true or false) value.
- **Byte** (class): Represents an 8-bit unsigned integer.
- **Char** (class): Represents a character as a UTF-16 code unit.
- **Comparison** (class): A delegate which determines the order of two objects.
- **DateTime** (class): Represents an instant in time, typically expressed as a date and time of day.
  - Date, Day, DayOfWeek, DayOfYear, Hour, Kind, Millisecond, Minute, Month, Second, Ticks, TimeOfDay, Year
  - Add(), AddDays(), AddHours(), AddMilliseconds(), AddMinutes(), AddMonths(), AddSeconds(), AddTicks(), AddYears(), IsDaylightSavingTime(), Subtract(), ToBinary(), ToLocalTime(), ToLongDateString(), ToLongTimeString(), ToShortDateString(), ToShortTimeString(), ToUniversalTime()
  - static: Now, Today, UtcNow, DaysInMonth(), Parse(), SpecifyKind(), TryParse(), MaxValue, MinValue
- **DateTimeKind** (class; extends Enum): Specifies whether a DateTime object represents a local time, a Coordinated Universal Time (UTC), or is not specified as either local time or UTC.
  - static: Local, Unspecified, Utc
- **DayOfWeek** (class; extends Enum): Specifies the day of the week.
  - static: Friday, Monday, Saturday, Sunday, Thursday, Tuesday, Wednesday
- **Decimal** (class): Represents a decimal floating-point number.
- **Double** (class): Represents a double-precision floating-point number.
- **Enum** (class): Provides the base class for enumerations.
  - And(), HasFlag(), Or(), Xor()
- **Exception** (class): Represents errors that occur during application execution.
- **Guid** (class): Represents a globally unique identifier (GUID).
  - ToString()
  - static: NewGuid(), Parse(), TryParse(), Empty
- **Int16** (class): Represents a 16-bit signed integer.
- **Int32** (class): Represents a 32-bit signed integer.
- **Int64** (class): Represents a 64-bit signed integer.
- **IServiceProvider** (interface): Defines a mechanism for retrieving a service object; that is, an object that provides custom support to other objects.
- **Object** (class; extends NetClass): Supports all classes in the .NET Framework class hierarchy and provides low-level services to derived classes.
  - Equals(), GetHashCode(), ToString()
  - static: Equals()
- **Predicate** (class): A delegate which determines whether the object meets a set of criteria.
- **Single** (class): Represents a single-precision floating-point number.
- **String** (class): Represents text as a sequence of UTF-16 code units.
  - [Symbol.iterator]()
- **TimeSpan** (class): Represents a time interval.
  - Days, Hours, Milliseconds, Minutes, Seconds, Ticks, TotalDays, TotalHours, TotalMilliseconds, TotalMinutes, TotalSeconds
- **Type** (class): Represents type declarations: class types, interface types, array types, value types, enumeration types, type parameters, generic type definitions, and open ...
- **UInt16** (class): Represents a 16-bit unsigned integer.
- **UInt32** (class): Represents a 32-bit unsigned integer.
- **UInt64** (class): Represents a 64-bit unsigned integer.
- **Uri** (class): Provides an object representation of a uniform resource identifier (URI) and easy access to the parts of the URI.
  - AbsolutePath, AbsoluteUri, Authority, Fragment, Host, IsAbsoluteUri, IsFile, IsLoopback, OriginalString, PathAndQuery, Port, Query, Scheme
  - IsBaseOf()
  - static: EscapeDataString(), UnescapeDataString()
- **Version** (class): Represents the version number of an assembly, operating system, or the common language runtime.
  - Build, Major, MajorRevision, Minor, MinorRevision, Revision
  - CompareTo()
  - static: Parse(), TryParse()

## System.Globalization

- **DateTimeStyles** (class; extends Enum): Defines the formatting options that customize string parsing for some date and time parsing methods.
  - static: AdjustToUniversal, AllowInnerWhite, AllowLeadingWhite, AllowTrailingWhite, AllowWhiteSpaces, AssumeLocal, AssumeUniversal, NoCurrentDateDefault, None, RoundtripKind
- **NumberStyles** (class; extends Enum): Determines the styles permitted in numeric string arguments that are passed to the Parse and TryParse methods of the integral and floating-point numeric types.
  - static: AllowCurrencySymbol, AllowDecimalPoint, AllowExponent, AllowHexSpecifier, AllowLeadingSign, AllowLeadingWhite, AllowParentheses, AllowThousands, AllowTrailingSign, AllowTrailingWhite, Any, Currency, Float, HexNumber, Integer, None, Number

## System.Net

- **HttpStatusCode** (class; extends Enum): Contains the values of status codes defined for HTTP.
  - static: Accepted, Ambiguous, BadGateway, BadRequest, Conflict, Continue, Created, ExpectationFailed, Forbidden, Found, GatewayTimeout, Gone, HttpVersionNotSupported, InternalServerError, LengthRequired, MethodNotAllowed, Moved, MovedPermanently, MultipleChoices, NoContent, NonAuthoritativeInformation, NotAcceptable, NotFound, NotImplemented, NotModified, OK, PartialContent, PaymentRequired, PreconditionFailed, ProxyAuthenticationRequired, Redirect, RedirectKeepVerb, RedirectMethod, RequestedRangeNotSatisfiable, RequestEntityTooLarge, RequestTimeout, RequestUriTooLong, ResetContent, SeeOther, ServiceUnavailable, SwitchingProtocols, TemporaryRedirect, Unauthorized, UnsupportedMediaType, Unused, UpgradeRequired, UseProxy

## System.Text

- **Encoding** (class): Represents a character encoding.
  - GetString()
  - static: ASCII, BigEndianUnicode, UTF32, UTF8
