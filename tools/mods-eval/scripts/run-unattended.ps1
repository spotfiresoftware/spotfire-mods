# Runs an experiment unattended: waits for its start time, keeps the machine awake, waits until the model login, the
# Spotfire fixture tables and the ports are ready, then runs `mods-eval run --judge --report`. Logs to
# runs/<Experiment>-unattended.log.
#   pwsh -NoProfile -File scripts/run-unattended.ps1 -Config experiments/x.yaml -Experiment x-20261118 -Baseline <variant>
#        [-StartAt 16:30] [-Resume] [-CheckOnly] [-WaitHours 3] [-Tables assets,production_cost,deals,price_decks]
# With the AI gateway login (apiKeyHelper in ~/.claude/settings.json) tokens renew silently. A Vertex login lasts about 8
# hours: plan a sitting to end within 7.5 hours. Runs are judged as they finish (--judge). Continue with -Resume.
# Spotfire is checked through spotfire-cli: SPOTFIRE_CLI, or spotfire-cli on the PATH. With several Spotfire Analyst
# clients running, -SpotfirePid (or SPOTFIRE_PID) picks the one with the fixture analysis.
param(
    [Parameter(Mandatory)] [string] $Config,
    [Parameter(Mandatory)] [string] $Experiment,
    [Parameter(Mandatory)] [string] $Baseline,
    [string] $StartAt,
    [switch] $Resume,
    [switch] $CheckOnly,
    [double] $WaitHours = 3,
    [string[]] $Tables = @("assets", "production_cost", "deals", "price_decks"),
    [string] $SpotfireCli = $(if ($env:SPOTFIRE_CLI) { $env:SPOTFIRE_CLI } else { "spotfire-cli" }),
    [string] $SpotfirePid = $env:SPOTFIRE_PID
)
$ErrorActionPreference = "Stop"
$harness = Split-Path $PSScriptRoot -Parent
$log = Join-Path $harness "runs\$Experiment-unattended.log"
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
# Write-Host, not Write-Output: a function's output is its return value, and a logged line must not become one.
function Log($m) { $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m"; Add-Content -Path $log -Value $line; Write-Host $line }

Add-Type -Namespace ModsEval -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
# ES_CONTINUOUS | ES_SYSTEM_REQUIRED: no idle sleep while this process runs. A closed lid or a forced sleep still wins.
[void][ModsEval.Power]::SetThreadExecutionState([uint32]2147483649)
Log "started (pid $PID): $Config as $Experiment, baseline $Baseline; keep-awake on"

function Set-RunEnv {
    # The login comes from the user's Claude settings: an AI gateway (apiKeyHelper with ANTHROPIC_BASE_URL) or Vertex.
    $settings = Get-Content "$env:USERPROFILE\.claude\settings.json" -Raw | ConvertFrom-Json
    if ($settings.apiKeyHelper -and $settings.env.ANTHROPIC_BASE_URL) {
        $env:MODS_EVAL_API_KEY_HELPER = $settings.apiKeyHelper
        foreach ($k in "ANTHROPIC_BASE_URL", "ANTHROPIC_CUSTOM_HEADERS", "CLAUDE_CODE_API_KEY_HELPER_TTL_MS") {
            $v = $settings.env.$k
            if ($v) { Set-Item "env:$k" $v }
        }
    } else {
        foreach ($k in "CLAUDE_CODE_USE_VERTEX", "ANTHROPIC_VERTEX_BASE_URL", "CLOUD_ML_REGION", "ANTHROPIC_VERTEX_PROJECT_ID") {
            $v = $settings.env.$k
            if ($v) { Set-Item "env:$k" $v }
        }
        $env:GOOGLE_APPLICATION_CREDENTIALS = "$env:APPDATA\gcloud\application_default_credentials.json"
    }
    $env:SPOTFIRE_CLI = $SpotfireCli
    if ($SpotfirePid) { $env:SPOTFIRE_PID = $SpotfirePid }
}

# Whether the model login works now: the gateway's token helper prints a token, or gcloud has a Vertex token.
function Test-Adc {
    if ($env:MODS_EVAL_API_KEY_HELPER) {
        $out = cmd /c "$env:MODS_EVAL_API_KEY_HELPER 2>nul"
        return $LASTEXITCODE -eq 0 -and "$out".Trim().Length -gt 20
    }
    $null = gcloud auth application-default print-access-token 2>&1
    return $LASTEXITCODE -eq 0
}
function Test-Fixture {
    # The arguments go on stdin: Windows PowerShell mangles JSON with quotes in a native command's arguments.
    $pidArgs = if ($SpotfirePid) { @("--pid", $SpotfirePid) } else { @() }
    $out = '{"Type":"DataTable"}' | & $SpotfireCli call search_entities - @pidArgs 2>&1 | Out-String
    $missing = @($Tables | Where-Object { $out -notmatch "`"$_`"" })
    if ($missing.Count -gt 0) { Log "Spotfire: missing tables $($missing -join ', ')" }
    return $missing.Count -eq 0
}

function Test-PortsFree { return -not (Get-NetTCPConnection -LocalPort 8090, 9334 -State Listen -ErrorAction SilentlyContinue) }

if ($CheckOnly) {
    Set-RunEnv
    $adc = Test-Adc
    Log "check: model login $adc, fixture $($adc -and (Test-Fixture)), ports free $(Test-PortsFree)"
    exit 0
}

if ($StartAt) {
    $start = [datetime]::ParseExact($StartAt, "HH:mm", $null)
    if ($start -lt (Get-Date)) { $start = $start.AddDays(1) }
    Log "waiting until $start"
    Start-Sleep -Seconds ([int]($start - (Get-Date)).TotalSeconds)
}

$until = (Get-Date).AddHours($WaitHours)
while ($true) {
    Set-RunEnv
    $adc = Test-Adc
    $fixture = $adc -and (Test-Fixture)
    $ports = Test-PortsFree
    if ($adc -and $fixture -and $ports) { break }
    if ((Get-Date) -gt $until) { Log "not ready after $WaitHours h (model login $adc, fixture $fixture, ports free $ports); stopping"; exit 1 }
    Log "not ready: model login $adc, fixture $fixture, ports free $ports; retrying in 5 min"
    Start-Sleep 300
}

$runArgs = @("mods-eval", "run", "--config", $Config, "--experiment", $Experiment, "--judge", "--report", "--baseline", $Baseline,
    "--allow-managed-settings")
if ($Resume) { $runArgs += "--resume" }
Log "running: npx $($runArgs -join ' ')"
Push-Location $harness
try {
    & npx @runArgs *>> (Join-Path $harness "runs\$Experiment.log")
    $code = $LASTEXITCODE
} finally { Pop-Location }
$csv = Join-Path $harness "runs\$Experiment\report\runs.csv"
if (Test-Path $csv) {
    $rows = @(Import-Csv $csv)
    $errors = @($rows | Where-Object { $_.outcome -in "infra-error", "config-error" }).Count
    $cost = ($rows | Measure-Object { [double]$_.cost_usd + [double]("0" + $_.judge_cost_usd) } -Sum).Sum
    Log ("finished (exit $code): {0} runs, {1} infra/config errors, `${2:N2} with judge" -f $rows.Count, $errors, $cost)
} else {
    Log "finished (exit $code), no report"
}
exit $code
