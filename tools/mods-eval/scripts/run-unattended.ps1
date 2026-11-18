# Runs an experiment unattended: waits for its start time, keeps the machine awake, waits until the Vertex login, the
# Spotfire fixture tables and the ports are ready, then runs `mods-eval run --judge --report`. Logs to
# runs/<Experiment>-unattended.log.
#   pwsh -NoProfile -File scripts/run-unattended.ps1 -Config experiments/x.yaml -Experiment x-20261118 -Baseline <variant>
#        [-StartAt 16:30] [-Resume] [-CheckOnly] [-WaitHours 3] [-Tables assets,production_cost,deals,price_decks]
# A Vertex login lasts about 8 hours: start a sitting soon after logging in, and plan it to end within 7.5 hours. Runs
# are judged as they finish (--judge). Continue a later sitting with -Resume.
# The Spotfire MCP token is read from VS Code's agent session data into this process's environment only.
param(
    [Parameter(Mandatory)] [string] $Config,
    [Parameter(Mandatory)] [string] $Experiment,
    [Parameter(Mandatory)] [string] $Baseline,
    [string] $StartAt,
    [switch] $Resume,
    [switch] $CheckOnly,
    [double] $WaitHours = 3,
    [string[]] $Tables = @("assets", "production_cost", "deals", "price_decks"),
    [string] $SpotfireUrl = "http://127.0.0.1:47811/mcp"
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
    $settings = Get-Content "$env:USERPROFILE\.claude\settings.json" -Raw | ConvertFrom-Json
    foreach ($k in "CLAUDE_CODE_USE_VERTEX", "ANTHROPIC_VERTEX_BASE_URL", "CLOUD_ML_REGION", "ANTHROPIC_VERTEX_PROJECT_ID") {
        $v = $settings.env.$k
        if ($v) { Set-Item "env:$k" $v }
    }
    $env:GOOGLE_APPLICATION_CREDENTIALS = "$env:APPDATA\gcloud\application_default_credentials.json"
    $tokenFile = Get-ChildItem "$env:APPDATA\Code\agentSessionData" -Recurse -Filter file_Untitled-1.txt -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($tokenFile) { $env:SPOTFIRE_MCP_TOKEN = (Get-Content $tokenFile.FullName -Raw).Trim() }
}

function Test-Adc {
    $null = gcloud auth application-default print-access-token 2>&1
    return $LASTEXITCODE -eq 0
}

function Test-Fixture {
    $script = @"
// A script read from stdin may get "-" as argv[1]; the two arguments are always last.
const [client, url] = process.argv.slice(-2);
const { McpClient } = await import(client);
const c = new McpClient(url, { token: process.env.SPOTFIRE_MCP_TOKEN });
await c.initialize();
const r = await c.callTool('search_document_entities', { Type: 'DataTable' });
console.log((r.content || []).map((b) => b.text || '').join('\n'));
await c.close();
"@
    $client = "file:///" + ((Join-Path $harness "dist\src\mcpClient.js") -replace '\\', '/')
    $out = $script | node --input-type=module - $client $SpotfireUrl 2>&1 | Out-String
    $missing = @($Tables | Where-Object { $out -notmatch "`"$_`"" })
    if ($missing.Count -gt 0) { Log "Spotfire: missing tables $($missing -join ', ')" }
    return $missing.Count -eq 0
}

function Test-PortsFree { return -not (Get-NetTCPConnection -LocalPort 8090, 9334 -State Listen -ErrorAction SilentlyContinue) }

if ($CheckOnly) {
    Set-RunEnv
    $adc = Test-Adc
    Log "check: Vertex login $adc, fixture $($adc -and (Test-Fixture)), ports free $(Test-PortsFree)"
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
    if ((Get-Date) -gt $until) { Log "not ready after $WaitHours h (Vertex login $adc, fixture $fixture, ports free $ports); stopping"; exit 1 }
    Log "not ready: Vertex login $adc, fixture $fixture, ports free $ports; retrying in 5 min"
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
