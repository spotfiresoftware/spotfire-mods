#!/usr/bin/env bash
# Installs the Spotfire mods coding agent test release, from the packages next to this script.
#   ./install.sh new <folder> [ai-plugin|action|agent|skill|visualization]
#   ./install.sh upgrade <project folder>
#   ./install.sh add <project folder>
# See install.ps1 for what each command does.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
command="${1:?new, upgrade or add}"
folder="${2:?a folder}"
type="${3:-ai-plugin}"

tgz() { ls "$here"/spotfire-"$1"-*.tgz 2>/dev/null | head -n 1 || true; }
for name in mods-sdk mods-api mods-dev-server; do
    [ -n "$(tgz "$name")" ] || { echo "spotfire-$name-*.tgz is missing next to install.sh" >&2; exit 1; }
done
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a<22||(a===22&&b<12)) { console.error("Node.js 22.12 or later is needed"); process.exit(1) }'

use_packages() {
    local project="$1"
    mkdir -p "$project/vendor"
    rm -f "$project"/vendor/spotfire-mods-*.tgz
    for name in mods-sdk mods-api mods-dev-server; do
        local file; file="$(tgz "$name")"
        cp "$file" "$project/vendor/"
        (cd "$project" && npm pkg set "devDependencies.@spotfire/$name=file:vendor/$(basename "$file")")
    done
    grep -qx 'vendor/' "$project/.gitignore" 2>/dev/null || echo "vendor/" >> "$project/.gitignore"
    (cd "$project" && npm install --no-audit --no-fund)
}

check_project() {
    (cd "$1" && npm run build && npx --no-install tsc --noEmit && echo "Ready: $1")
}

mkdir -p "$(dirname "$folder")"
project="$(cd "$(dirname "$folder")" && pwd)/$(basename "$folder")"
case "$command" in
    new)
        if [ -d "$project" ] && [ -n "$(ls -A "$project")" ]; then echo "$project is not empty." >&2; exit 1; fi
        # Runs the SDK from a scratch install of the packages next to this script: `npm exec` would fetch its peer
        # dependency @spotfire/mods-api from the registry.
        boot="$(mktemp -d)"
        trap 'rm -rf "$boot"' EXIT
        (cd "$boot" && echo '{ "name": "mods-sdk-bootstrap", "private": true }' > package.json \
            && npm install --no-audit --no-fund --no-save "$(tgz mods-sdk)" "$(tgz mods-api)" > /dev/null)
        node "$boot/node_modules/@spotfire/mods-sdk/dist/index.js" new "$type" --out-dir "$project" --quiet
        use_packages "$project"
        check_project "$project"
        echo "Next: open $project in VS Code (or start Claude Code there) and ask the agent for what you want. See TESTING.md."
        ;;
    upgrade|add)
        [ -f "$project/mod-manifest.json" ] || { echo "$project is not a mod project (no mod-manifest.json)." >&2; exit 1; }
        use_packages "$project"
        if [ "$command" = upgrade ] && [ -f "$project/.mods-sdk/coding-agent.json" ]; then sub=update; else sub=add; fi
        (cd "$project" && npx --no-install mods-sdk coding-agent "$sub" && npm install --no-audit --no-fund)
        check_project "$project"
        ;;
    *) echo "Use new, upgrade or add." >&2; exit 1 ;;
esac
