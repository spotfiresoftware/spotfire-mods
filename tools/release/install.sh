#!/usr/bin/env bash
# Installs the Spotfire mods coding agent test release into a folder of its own, from the packages next to this
# script. It changes no global npm packages and no project.
#   ./install.sh [folder]        # default: ./mods-test
# Run a later release's install.sh on the same folder to upgrade it. Then use the mods SDK from that folder:
#   cd mods-test
#   npx mods-sdk new ai-plugin --out-dir ~/work/my-plugin    # or action, agent, skill, visualization
#   npx mods-sdk coding-agent update --dir ~/work/my-plugin  # move a project to this release
# See TESTING.md. To uninstall, delete the folder.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dir="${1:-mods-test}"
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a<22||(a===22&&b<12)) { console.error("Node.js 22.12 or later is needed"); process.exit(1) }'

mkdir -p "$dir/packages"
target="$(cd "$dir" && pwd)"
rm -f "$target"/packages/spotfire-mods-*.tgz
deps=""
for name in mods-sdk mods-api mods-dev-server; do
    file="$(ls "$here"/spotfire-"$name"-*.tgz 2>/dev/null | head -n 1 || true)"
    [ -n "$file" ] || { echo "spotfire-$name-*.tgz is missing next to install.sh" >&2; exit 1; }
    cp "$file" "$target/packages/"
    deps="$deps${deps:+,}\"@spotfire/$name\": \"file:packages/$(basename "$file")\""
done
cat > "$target/package.json" <<EOF
{
  "name": "mods-test",
  "private": true,
  "description": "Spotfire mods coding agent test release: run the mods SDK from here (npx mods-sdk ...).",
  "dependencies": { $deps }
}
EOF

echo "Installing the test release in $target (npm install)..."
(cd "$target" && npm install --no-audit --no-fund)
version="$(cd "$target" && npx --no-install mods-sdk --version)"
echo "Installed @spotfire/mods-sdk $version in $target"
echo "Next (see TESTING.md):"
echo "  cd \"$target\""
echo "  npx mods-sdk new ai-plugin --out-dir ~/work/my-plugin"
echo "  cd ~/work/my-plugin && npm install && npm run build"
