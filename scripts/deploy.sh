#!/usr/bin/env bash
# Test-deploys packages to a throwaway Executor that this script starts on loopback and deletes
# when it ends. It never deploys anywhere else: it refuses to run when EXECUTOR_HOST is set, and
# saved sign-ins are out of its reach. To deploy a package to an Executor you use, run
# `executor apps create` yourself (README.md). Prints one line per package.
# Usage: scripts/deploy.sh <package>...
set -uo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
if [ -n "${EXECUTOR_HOST:-}" ]; then
  echo "DEPLOY REFUSED: EXECUTOR_HOST is $EXECUTOR_HOST. This script only deploys to the throwaway Executor it starts itself; unset EXECUTOR_HOST" >&2
  exit 2
fi
for tool in executor jq openssl; do
  command -v "$tool" >/dev/null || { echo "DEPLOY FAILED: $tool is not installed" >&2; exit 1; }
done

server=""
child=""
work="$(mktemp -d "${TMPDIR:-/tmp}/executor-apps-check.XXXXXX")" || exit 1
cleanup() {
  trap '' HUP INT TERM
  [ -z "$child" ] || kill "$child" 2>/dev/null
  # The server stops when its standard input closes, which also happens if this script is killed.
  exec 3>&-
  if [ -n "$server" ]; then
    for _ in $(seq 100); do kill -0 "$server" 2>/dev/null || break; sleep 0.1; done
    kill -9 "$server" 2>/dev/null
    wait "$server" 2>/dev/null
  fi
  rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# Saved sign-ins live under HOME, so the server and every command get an empty one. Only the
# launcher's downloaded releases are shared, to avoid downloading Executor on every run.
launcher="$HOME/.executor/v2/launcher"
mkdir -p "$launcher" "$work/home/.executor/v2" && ln -s "$launcher" "$work/home/.executor/v2/launcher" || exit 1
for variable in "${!EXECUTOR_@}"; do unset "$variable"; done
export HOME="$work/home" EXECUTOR_DATA_DIR="$work/data" EXECUTOR_PORT=0
export EXECUTOR_DISABLE_ANALYTICS=1 EXECUTOR_NO_UPDATE_CHECK=1
EXECUTOR_API_KEY="$(openssl rand -hex 32)" EXECUTOR_ENCRYPTION_KEY="$(openssl rand -hex 32)"
export EXECUTOR_API_KEY EXECUTOR_ENCRYPTION_KEY

: >"$work/server.out"
mkfifo "$work/stdin" && exec 3<>"$work/stdin" || exit 1
# The server's read end must not be a writer too, or it would hold its own standard input open.
EXECUTOR_SERVICE_PASSWORD="$(openssl rand -hex 32)" \
  executor serve --stdio <"$work/stdin" >"$work/server.out" 2>"$work/server.err" 3>&- &
server=$!
url=""
for _ in $(seq 600); do
  url="$(head -n 1 "$work/server.out" | jq -r '.url // empty' 2>/dev/null)"
  [ -z "$url" ] || break
  kill -0 "$server" 2>/dev/null || break
  sleep 0.2
done
if ! [[ "$url" =~ ^http://127\.0\.0\.1:[0-9]+$ ]]; then
  echo "DEPLOY FAILED: the throwaway Executor did not start" >&2
  tail -n 5 "$work/server.err" | cut -c1-1000 >&2
  exit 1
fi

# Runs an `executor` command against the throwaway server, with its output in $work/out: the CLI
# truncates piped stdout at 64KB. It runs in the background so a signal ends it at once.
run() {
  executor "$@" --host "$url" >"$work/out" 2>"$work/err" 3>&- &
  child=$!
  wait "$child"
  local code=$?
  child=""
  return $code
}
# Before the first write, the CLI itself must name this server, which has no organization.
if ! run whoami || ! jq -e --arg url "$url" '.host == $url and .organization == null' "$work/out" >/dev/null 2>&1; then
  echo "DEPLOY REFUSED: the executor CLI does not target the throwaway Executor at $url" >&2
  exit 2
fi

failed() {
  local message
  message="$(jq -r '.error.message // empty' "$work/out" 2>/dev/null)"
  [ -n "$message" ] || message="$(cat "$work/err" "$work/out")"
  echo "$name: DEPLOY FAILED $1: $message" | head -c 2000; echo
  status=1
}
status=0
for name in "$@"; do
  dir="$root/packages/$name"
  title="$(jq -r '.executor.title // empty' "$dir/package.json")"
  run apps create --name "${title:-$name}" --files "$dir" || { failed "could not create app"; continue; }
  id="$(jq -r '.id // empty' "$work/out")"
  run apps source --app "$id" || { failed "could not read source"; continue; }
  commit="$(jq -r '.revision.commit // empty' "$work/out")"
  run apps deploy --app "$id" --commit "$commit" || { failed "could not deploy"; continue; }
  if jq -e '.error' "$work/out" >/dev/null 2>&1; then failed "could not deploy"; continue; fi
  echo "$name: deployed to a throwaway Executor"
done
exit $status
