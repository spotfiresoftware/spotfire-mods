# System.IO

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `system/io`, e.g. `import { BinaryReader } from "system/io";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## System.IO

- **BinaryReader** (class): Reads primitive data types as binary values in a specific encoding.
  - Read()
- **BinaryWriter** (class): Writes primitive types in binary to a stream and supports writing strings in a specific encoding.
  - Flush(), Seek(), Write()
- **MemoryStream** (class; extends Stream): Creates a stream whose backing store is memory.
  - CanRead, CanSeek, CanWrite, Length, Position
  - ToArray()
- **SeekOrigin** (class; extends Enum): Specifies the position in a stream to use for seeking.
  - static: Begin, Current, End
- **Stream** (class): Provides a generic view of a sequence of bytes.
  - CanRead, CanSeek, CanWrite, Length, Position
  - Seek()
- **StreamReader** (class; extends TextReader): Implements a TextReader that reads characters from a byte stream in a particular encoding.
- **StreamWriter** (class; extends TextWriter): Implements a TextWriter for writing characters to a stream in a particular encoding.
- **TextReader** (class): Represents a reader that can read a sequential series of characters.
  - Peek(), Read(), ReadLine(), ReadToEnd()
- **TextWriter** (class): Represents a writer that can write a sequential series of characters.
  - Flush(), Write(), WriteLine()
