# Builds a test release; see make-test-release.mjs, which does the work (it also runs without PowerShell:
#   node tools/release/make-test-release.mjs test.25).
#   pwsh -File tools/release/make-test-release.ps1 -Label test.25
param([Parameter(Mandatory = $true)][ValidatePattern('^[a-z]+\.[0-9]+$')][string]$Label)
node "$PSScriptRoot\make-test-release.mjs" $Label
exit $LASTEXITCODE
