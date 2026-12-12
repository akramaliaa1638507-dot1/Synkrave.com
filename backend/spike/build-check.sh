#!/usr/bin/env bash
# SPIKE ONLY (phase 8). Tries to really build every project folder that run-spike.ts wrote.
# Usage: bash backend/spike/build-check.sh <folder with the *-runN project folders>
# Set BUILD_CHECK_DRY=1 to only print what would run.
#
# SECURITY: this runs code written by a model (npm install and next build execute project code).
# Run it ONLY where there are no secrets: the workflow runs it in a separate job without the API key.
set -u
ROOT="${1:-spike-out}"
RESULTS="$ROOT/build-results.md"
LIMIT="${BUILD_CHECK_TIMEOUT:-900}"

{
  echo "# Build check"
  echo
  echo "| Project | Kind | Install | Check | Seconds |"
  echo "|---|---|---|---|---|"
} > "$RESULTS"

for dir in "$ROOT"/*-run*/; do
  [ -f "$dir/package.json" ] || continue
  name="$(basename "$dir")"
  if grep -q '"next"' "$dir/package.json"; then
    kind="next"; check="npx next build"
  elif grep -q '"expo"' "$dir/package.json"; then
    kind="expo"; check="npx tsc --noEmit && npx expo export --platform android --output-dir dist-check"
  else
    kind="node"; check="npx tsc --noEmit"
  fi

  if [ "${BUILD_CHECK_DRY:-0}" = "1" ]; then
    echo "[dry] $name ($kind): npm install --no-audit --no-fund ; $check"
    continue
  fi

  start=$(date +%s)
  install_status="ok"
  check_status="ok"
  ( cd "$dir" && timeout "$LIMIT" npm install --no-audit --no-fund > install.log 2>&1 ) || install_status="FAILED"
  if [ "$install_status" = "ok" ]; then
    ( cd "$dir" && timeout "$LIMIT" bash -c "$check" > check.log 2>&1 ) || check_status="FAILED"
  else
    check_status="not run"
  fi
  seconds=$(( $(date +%s) - start ))
  echo "| $name | $kind | $install_status | $check_status | $seconds |" >> "$RESULTS"
  echo "Finished $name: install $install_status, check $check_status (${seconds}s)"
done

{
  echo
  echo "Last lines of every failed log are in the artifact (install.log and check.log inside each project folder)."
} >> "$RESULTS"
cat "$RESULTS"
