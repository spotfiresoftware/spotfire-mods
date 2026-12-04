# Builds a test release: packs @spotfire/mods-sdk, mods-api and mods-dev-server from this repository into
# tools/release/out/mods-coding-agent-<label>/ with the installers, TESTING.md and CHANGELOG.md, and zips it.
#   pwsh -File tools/release/make-test-release.ps1 -Label test1
# The packages keep this branch's versions (unreleased); the label goes into the tarballs' file names, so a project
# upgraded to the next test release installs its packages rather than npm's cached copies of the same version.
param([Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9.-]+$')][string]$Label)
$ErrorActionPreference = "Stop"
$tools = Resolve-Path "$PSScriptRoot\.."
$name = "mods-coding-agent-$Label"
$out = Join-Path $PSScriptRoot "out\$name"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force $out | Out-Null

Push-Location "$tools\mods-sdk"; npm run build; if ($LASTEXITCODE -ne 0) { throw "mods-sdk build failed" }; Pop-Location
foreach ($p in "mods-sdk", "mods-api", "mods-dev-server") {
    Push-Location "$tools\$p"
    $manifest = Join-Path (Get-Location) "package.json"
    $original = [IO.File]::ReadAllText($manifest)
    try {
        # Only the packed SDK is marked: `new` and `coding-agent add|update` then vendor the release's tarballs.
        if ($p -eq "mods-sdk") { npm pkg set "spotfireModsTestRelease=$Label" }
        $file = (npm pack --ignore-scripts --json --pack-destination $out | ConvertFrom-Json)[0].filename
    } finally {
        [IO.File]::WriteAllText($manifest, $original)
        Pop-Location
    }
    $labelled = $file -replace '\.tgz$', "-$Label.tgz"
    Rename-Item (Join-Path $out $file) $labelled
    Write-Host "packed $labelled"
}
Copy-Item "$PSScriptRoot\install.ps1", "$PSScriptRoot\install.sh", "$PSScriptRoot\TESTING.md", "$PSScriptRoot\CHANGELOG.md" $out
$zip = Join-Path $PSScriptRoot "out\$name.zip"
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path "$out\*" -DestinationPath $zip
Write-Host "Release: $out" -ForegroundColor Green
Write-Host "Zip:     $zip" -ForegroundColor Green
