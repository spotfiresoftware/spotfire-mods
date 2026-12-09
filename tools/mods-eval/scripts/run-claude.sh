#!/usr/bin/env bash
# Runs an experiment with the Claude Code agent through the company AI gateway, from bash (what run-unattended.ps1
# does, without PowerShell). Reads the gateway settings from ~/.claude/settings.json; needs SPOTFIRE_PID (the Spotfire
# Analyst with the fixture open: spotfire-cli status) and SPOTFIRE_CLI unless the default below exists.
#   SPOTFIRE_PID=11756 scripts/run-claude.sh experiments/claude-v6.8.yaml claude-v6.8-20261209 \
#       insight-skills-v6.8-pointer-2026-12-09 [--resume ...]
# Writes runs/<experiment>.log (the harness output) and runs/<experiment>-unattended.log (start, end, exit code).
set -u
if [ $# -lt 3 ]; then
  echo "usage: SPOTFIRE_PID=<pid> $0 <config.yaml> <experiment> <baseline variant> [mods-eval run options...]" >&2
  exit 2
fi
CONFIG=$1 EXP=$2 BASELINE=$3
shift 3
: "${SPOTFIRE_PID:?set SPOTFIRE_PID to the Spotfire Analyst with the fixture open (spotfire-cli status)}"
export SPOTFIRE_PID
export SPOTFIRE_CLI="${SPOTFIRE_CLI:-C:/Users/mleehong/src/sf-engr-dxp/build/net48/spotfire-cli.exe}"
# The gateway: the apiKeyHelper and the env block of ~/.claude/settings.json.
eval "$(node -e '
const s=require(process.env.USERPROFILE+"/.claude/settings.json");
const q=v=>"\x27"+String(v).replace(/\x27/g,"\x27\\x27\x27")+"\x27";
console.log("export MODS_EVAL_API_KEY_HELPER="+q(s.apiKeyHelper));
for (const k of ["ANTHROPIC_BASE_URL","ANTHROPIC_CUSTOM_HEADERS","CLAUDE_CODE_API_KEY_HELPER_TTL_MS"]) if (s.env && s.env[k]) console.log("export "+k+"="+q(s.env[k]));
')"
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN CLAUDE_CODE_USE_VERTEX ANTHROPIC_MODEL
cd "$(dirname "$0")/.."
echo "$(date '+%F %T') start $EXP" >> "runs/$EXP-unattended.log"
npx mods-eval run --config "$CONFIG" --experiment "$EXP" --judge --report \
  --baseline "$BASELINE" --allow-managed-settings "$@" >> "runs/$EXP.log" 2>&1
code=$?
echo "$(date '+%F %T') finished exit $code" >> "runs/$EXP-unattended.log"
exit $code
