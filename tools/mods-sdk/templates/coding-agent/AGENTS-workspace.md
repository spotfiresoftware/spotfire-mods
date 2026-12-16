<!-- Managed by @spotfire/mods-sdk: `npx mods-sdk coding-agent update` rewrites this file above "## Project notes". The notes are yours. -->
# Spotfire mods workspace

This folder is a workspace of Spotfire mods: each mod is a project of its own in a sub-folder, with its
`mod-manifest.json` and `package.json`, built with `@spotfire/mods-sdk`. The mods share this folder's `node_modules`
(npm workspaces), its development server, these instructions, `BRD.md` and `TDD.md`.

## Instructions

Before you do anything in this workspace, read `node_modules/@spotfire/mods-sdk/knowledge/coding-agent/workspace.md`
in full and follow it. Before you work on a mod, also read in full the instructions for its kind:

{{MODS}}

They ship with the installed mods SDK, so they match its version. Searches that respect `.gitignore` skip
`node_modules`: open the files by their paths. If `node_modules` is missing, run `npm install` in this folder first.
