<#
.SYNOPSIS
    Runs the mods-eval demo: one task with the baseline and the insight-skills candidate, then judges and compares them.

.DESCRIPTION
    Three steps, about 5-6 minutes in total:
      1. mods-eval run --verbose: each run's workspace setup, the agent's tool calls, MCP calls and grading as they happen.
      2. mods-eval judge: an LLM grades each run's final code against the task's rubric and reference solution.
      3. mods-eval compare: the baseline against the candidate, per criterion.

.PARAMETER Experiment
    Name of the run folder under runs/. Defaults to demo-<date>-<time>; each demo needs a new name.

.PARAMETER UseClaudeSettings
    Copy the Vertex AI variables from ~/.claude/settings.json into this session, for a Claude Code that logs in
    through Vertex AI there. Without it, set ANTHROPIC_API_KEY or the Vertex AI variables yourself (see README.md).

.EXAMPLE
    ./scripts/demo.ps1 -UseClaudeSettings
#>
param(
    [string]$Experiment = "demo-$(Get-Date -Format yyyyMMdd-HHmmss)",
    [switch]$UseClaudeSettings
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

function Show-Step([string]$Title) {
    Write-Host ""
    Write-Host "=== $Title ===" -ForegroundColor Cyan
    Write-Host ""
}

if ($UseClaudeSettings) {
    $settings = Get-Content (Join-Path $env:USERPROFILE ".claude\settings.json") -Raw | ConvertFrom-Json
    foreach ($name in "CLAUDE_CODE_USE_VERTEX", "ANTHROPIC_VERTEX_PROJECT_ID", "CLOUD_ML_REGION", "ANTHROPIC_VERTEX_BASE_URL") {
        if ($settings.env.$name) {
            Set-Item "env:$name" $settings.env.$name
        }
    }
    if (-not $env:GOOGLE_APPLICATION_CREDENTIALS) {
        $env:GOOGLE_APPLICATION_CREDENTIALS = Join-Path $env:APPDATA "gcloud\application_default_credentials.json"
    }
}
if (-not $env:ANTHROPIC_API_KEY -and -not $env:CLAUDE_CODE_USE_VERTEX) {
    Write-Error "Set ANTHROPIC_API_KEY or the Vertex AI variables, or pass -UseClaudeSettings."
}

# --allow-managed-settings: runs continue on machines with organization-managed Claude Code settings, which are
# fingerprinted in run.json.
Show-Step "1/3  Run the task with each variant (mods-eval run --verbose)"
npx mods-eval run --config experiments/demo.yaml --experiment $Experiment --verbose --allow-managed-settings
if ($LASTEXITCODE -eq 2) {
    Write-Error "A run hit a configuration or infrastructure error; see run.json in runs/$Experiment."
}

Show-Step "2/3  Judge the agents' code against the rubric (mods-eval judge)"
npx mods-eval judge "runs/$Experiment"

Show-Step "3/3  Compare the candidate with the baseline (mods-eval compare)"
npx mods-eval compare "runs/$Experiment" --baseline baseline-2026-11-04 --candidate insight-skills-2026-11-06

Write-Host ""
Write-Host "Results: runs/$Experiment (report.json, judge.json, diff.patch and final-files/ per run)" -ForegroundColor Cyan
