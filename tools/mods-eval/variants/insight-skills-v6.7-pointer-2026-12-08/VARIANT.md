# insight-skills-v6.7-pointer-2026-12-08

`insight-skills-v6.6b-pointer-2026-12-08` with read-only scripts declared the way Spotfire now requires (TS-88048,
sf-engr-dxp 483015a6d84): in their own top-level `readOnlyScripts` list, not in `scripts` with `"readOnly": true`, which
Spotfire rejects. A read-only script is internal unless it declares `"visibility": "public"`, and ids are unique across
`scripts`, `readOnlyScripts` and `agents`. Earlier variants describe the old manifest and need a Spotfire from before
that change.

- `docs/coding-agent/instructions.md`: the parts table ("Declared in"), the starter's example, and a project rule on
  where a read-only script goes, its default visibility and unique ids.
- `docs/design-patterns/skill-runbook.md`, `docs/spotfire-api/guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md`:
  the manifest of their examples.
- `docs/spotfire-api/snippets/snippets-manifest.json` and its `README.md`: the read-only snippets under
  `readOnlyScripts`.

Everything else as v6.6b. `docs/` is the SDK's knowledge (`tools/mods-sdk/knowledge`) at the same change, without the
generated API index.
