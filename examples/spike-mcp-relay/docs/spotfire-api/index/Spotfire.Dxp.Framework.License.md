# Spotfire.Dxp.Framework.License

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/license`, e.g. `import { License } from "spotfire/dxp/framework/license";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.License

- **License** (class): Abstract base class for all classes that define licenses.
  - import: `spotfire/dxp/framework/license`
  - Description, Id, LicensedFunctions, Name
- **LicensedFunction** (class): Instances of this class define parts of a license that can be enabled or disabled by administrators.
  - import: `spotfire/dxp/framework/license`
  - Description, Id, Name
- **LicenseManager** (class): The LicenseManager is an application wide service that provides information on which LicensedFunction that are enabled.
  - import: `spotfire/dxp/framework/license`
  - IsEnabled()
