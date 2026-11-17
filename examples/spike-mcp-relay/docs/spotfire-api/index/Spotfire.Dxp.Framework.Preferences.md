# Spotfire.Dxp.Framework.Preferences

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/preferences`, e.g. `import { PreferenceBase } from "spotfire/dxp/framework/preferences";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.Preferences

- **PreferenceBase** (class): Base class for Preference implementations.
  - import: `spotfire/dxp/framework/preferences`
  - Category, IsEmpty, SubCategory
  - Reset(), Save(), UndoChanges()
- **PreferenceManager** (class): Provides functionality to retrieve and set preferences for the currently logged on user.
  - import: `spotfire/dxp/framework/preferences`
  - GetPreference(), PreferenceExists()
- **PreferenceProperty** (class; extends PreferencePropertyBase): One or more preference properties constitute a preference implemented as a type extending PreferenceBase.
  - import: `spotfire/dxp/framework/preferences`
  - Value
  - OnValueChanged()
- **PreferencePropertyBase** (class): Base class for a preference property.
  - import: `spotfire/dxp/framework/preferences`
  - Name, Usage, ValueType
  - Reset(), UndoChanges()
- **PreferenceUsage** (class; extends Enum): Specifies identifiers that define the usage of a preference.
  - import: `spotfire/dxp/framework/preferences`
  - static: SingleUser, UserGroup
