# Installs the Spotfire mods coding agent test release, from the packages next to this script.
#   .\install.ps1 new <folder> [-Type ai-plugin|action|agent|skill|visualization]
#       Creates a mod project in <folder>, set up for a coding agent, and installs, builds and type-checks it.
#   .\install.ps1 upgrade <project folder>
#       Moves an existing project to the packages next to this script and updates its coding-agent files
#       (files you changed are kept; the new version is saved next to them as <file>.mods-sdk-new).
#   .\install.ps1 add <project folder>
#       Sets up an existing mod project, made without these packages, for a coding agent.
param(
    [Parameter(Mandatory = $true, Position = 0)][ValidateSet("new", "upgrade", "add")][string]$Command,
    [Parameter(Mandatory = $true, Position = 1)][string]$Folder,
    [ValidateSet("ai-plugin", "action", "agent", "skill", "visualization")][string]$Type = "ai-plugin"
)
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$packages = @{}
foreach ($name in "mods-sdk", "mods-api", "mods-dev-server") {
    $tgz = Get-ChildItem $here -Filter "spotfire-$name-*.tgz" | Select-Object -First 1
    if (-not $tgz) { throw "spotfire-$name-*.tgz is missing next to install.ps1" }
    $packages[$name] = $tgz
}
$node = (node --version) -replace "^v", ""
if ([version]($node -replace "-.*$", "") -lt [version]"22.12.0") { throw "Node.js 22.12 or later is needed (found $node)." }

function Use-Packages([string]$project) {
    $vendor = Join-Path $project "vendor"
    New-Item -ItemType Directory -Force $vendor | Out-Null
    Get-ChildItem $vendor -Filter "spotfire-mods-*.tgz" | Remove-Item
    Push-Location $project
    try {
        foreach ($name in $packages.Keys) {
            Copy-Item $packages[$name].FullName $vendor
            npm pkg set "devDependencies.@spotfire/$name=file:vendor/$($packages[$name].Name)"
        }
        $ignore = Join-Path $project ".gitignore"
        if (-not (Test-Path $ignore) -or -not (Select-String -Path $ignore -Pattern '^vendor/$' -Quiet)) { Add-Content $ignore "vendor/" }
        Write-Host "Installing (npm install)..." -ForegroundColor Cyan
        npm install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
    } finally { Pop-Location }
}

function Test-Project([string]$project) {
    Push-Location $project
    try {
        Write-Host "Building (npm run build) and type-checking (npx tsc)..." -ForegroundColor Cyan
        npm run build
        npx --no-install tsc --noEmit
        if ($LASTEXITCODE -eq 0) { Write-Host "Ready: $project" -ForegroundColor Green } else { Write-Host "The type check failed; see above." -ForegroundColor Red }
    } finally { Pop-Location }
}

$project = [IO.Path]::GetFullPath($(if ([IO.Path]::IsPathRooted($Folder)) { $Folder } else { Join-Path (Get-Location).Path $Folder }))
switch ($Command) {
    "new" {
        if ((Test-Path $project) -and (Get-ChildItem $project -Force | Select-Object -First 1)) { throw "$project is not empty." }
        # Runs the SDK from a scratch install of the packages next to this script: `npm exec` would fetch its peer
        # dependency @spotfire/mods-api from the registry.
        $boot = Join-Path ([IO.Path]::GetTempPath()) ("mods-sdk-" + [guid]::NewGuid().ToString("n"))
        New-Item -ItemType Directory $boot | Out-Null
        try {
            Push-Location $boot
            '{ "name": "mods-sdk-bootstrap", "private": true }' | Set-Content package.json
            npm install --no-audit --no-fund --no-save $packages['mods-sdk'].FullName $packages['mods-api'].FullName | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "installing the SDK failed" }
            Pop-Location
            node (Join-Path $boot "node_modules\@spotfire\mods-sdk\dist\index.js") new $Type --out-dir $project --quiet
            if ($LASTEXITCODE -ne 0) { throw "mods-sdk new failed" }
        } finally {
            if ((Get-Location).Path -eq $boot) { Pop-Location }
            Remove-Item $boot -Recurse -Force -ErrorAction SilentlyContinue
        }
        Use-Packages $project
        Test-Project $project
        Write-Host "Next: open $project in VS Code (or start Claude Code there) and ask the agent for what you want. See TESTING.md." -ForegroundColor Green
    }
    "upgrade" {
        if (-not (Test-Path (Join-Path $project "mod-manifest.json"))) { throw "$project is not a mod project (no mod-manifest.json)." }
        Use-Packages $project
        Push-Location $project
        try {
            $sub = if (Test-Path ".mods-sdk\coding-agent.json") { "update" } else { "add" }
            npx --no-install mods-sdk coding-agent $sub
            npm install --no-audit --no-fund
        } finally { Pop-Location }
        Test-Project $project
    }
    "add" {
        if (-not (Test-Path (Join-Path $project "mod-manifest.json"))) { throw "$project is not a mod project (no mod-manifest.json)." }
        Use-Packages $project
        Push-Location $project
        try { npx --no-install mods-sdk coding-agent add; npm install --no-audit --no-fund } finally { Pop-Location }
        Test-Project $project
    }
}
