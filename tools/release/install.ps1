# Installs the Spotfire mods coding agent test release into a folder of its own, from the packages next to this
# script. It changes no global npm packages and no project.
#   .\install.ps1 [-Dir <folder>]        # default: .\mods-test
# Run a later release's install.ps1 on the same folder to upgrade it. Then use the mods SDK from that folder:
#   cd mods-test
#   npx mods-sdk new ai-plugin --out-dir C:\work\my-plugin    # or action, agent, skill, visualization
#   npx mods-sdk coding-agent update --dir C:\work\my-plugin  # move a project to this release
# See TESTING.md. To uninstall, delete the folder.
param([string]$Dir = "mods-test")
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$node = (node --version) -replace "^v", ""
if ([version]($node -replace "-.*$", "") -lt [version]"22.12.0") { throw "Node.js 22.12 or later is needed (found $node)." }

$target = [IO.Path]::GetFullPath($(if ([IO.Path]::IsPathRooted($Dir)) { $Dir } else { Join-Path (Get-Location).Path $Dir }))
$packages = Join-Path $target "packages"
New-Item -ItemType Directory -Force $packages | Out-Null
Get-ChildItem $packages -Filter "spotfire-mods-*.tgz" | Remove-Item
$dependencies = [ordered]@{}
foreach ($name in "mods-sdk", "mods-api", "mods-dev-server") {
    $tgz = Get-ChildItem $here -Filter "spotfire-$name-*.tgz" | Select-Object -First 1
    if (-not $tgz) { throw "spotfire-$name-*.tgz is missing next to install.ps1" }
    Copy-Item $tgz.FullName $packages
    $dependencies["@spotfire/$name"] = "file:packages/$($tgz.Name)"
}
[ordered]@{
    name         = "mods-test"
    private      = $true
    description  = "Spotfire mods coding agent test release: run the mods SDK from here (npx mods-sdk ...)."
    dependencies = $dependencies
} | ConvertTo-Json | Set-Content (Join-Path $target "package.json") -Encoding utf8

Push-Location $target
try {
    Write-Host "Installing the test release in $target (npm install)..." -ForegroundColor Cyan
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
    $version = npx --no-install mods-sdk --version
    if ($LASTEXITCODE -ne 0) { throw "the mods SDK doesn't run from $target" }
} finally { Pop-Location }

Write-Host "Installed @spotfire/mods-sdk $version in $target" -ForegroundColor Green
Write-Host "Next (see TESTING.md):"
Write-Host "  cd `"$target`""
Write-Host "  npx mods-sdk new ai-plugin --out-dir C:\work\my-plugin"
Write-Host "  cd C:\work\my-plugin; npm install; npm run build"
