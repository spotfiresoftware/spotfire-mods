# Builds the test release: packs @spotfire/mods-sdk, mods-api and mods-dev-server from this repository into
# tools/release/out/mods-coding-agent-<sdk version>/ with the installers, TESTING.md and CHANGELOG.md, and zips it.
#   pwsh -File tools/release/make-test-release.ps1
$ErrorActionPreference = "Stop"
$tools = Resolve-Path "$PSScriptRoot\.."
$sdkVersion = (Get-Content "$tools\mods-sdk\package.json" -Raw | ConvertFrom-Json).version
$name = "mods-coding-agent-$sdkVersion"
$out = Join-Path $PSScriptRoot "out\$name"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force $out | Out-Null

Push-Location "$tools\mods-sdk"; npm run build; if ($LASTEXITCODE -ne 0) { throw "mods-sdk build failed" }; Pop-Location
foreach ($p in "mods-sdk", "mods-api", "mods-dev-server") {
    Push-Location "$tools\$p"
    $file = (npm pack --ignore-scripts --json --pack-destination $out | ConvertFrom-Json)[0].filename
    Pop-Location
    Write-Host "packed $file"
}
Copy-Item "$PSScriptRoot\install.ps1", "$PSScriptRoot\install.sh", "$PSScriptRoot\TESTING.md", "$PSScriptRoot\CHANGELOG.md" $out
$zip = Join-Path $PSScriptRoot "out\$name.zip"
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path "$out\*" -DestinationPath $zip
Write-Host "Release: $out" -ForegroundColor Green
Write-Host "Zip:     $zip" -ForegroundColor Green
