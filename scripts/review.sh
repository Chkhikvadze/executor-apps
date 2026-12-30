#!/usr/bin/env bash
# Records that a pull request's change was reviewed by someone who did not write it. Merging to
# main publishes to everyone, so main requires this record and a green `gate` (README.md).
# Usage: scripts/review.sh <pull request> --commit <reviewed commit> --author <who> --reviewer <who>
#        scripts/review.sh <pull request> --text-only    (only .md files changed)
# A pull request runs its own copy of the checks, so it could switch them off, and publish.yml holds
# the publishing token. A change to any of those files is recorded only with --checks-reviewed: the
# reviewer read them for exactly that. Run this script from an up-to-date main.
# The record is the commit status `review`, so a new push needs a new one. When only main moved,
# record it again with the commit that was reviewed: it is accepted if the change is identical.
set -euo pipefail
repo="UsefulSoftwareCo/executor-apps"
stop() { echo "NOT RECORDED: $1" >&2; exit 1; }
[ $# -ge 2 ] || { sed -n '2,11p' "$0" >&2; exit 2; }
number="$1"; shift
commit="" author="" reviewer="" text=no checks=no
while [ $# -gt 0 ]; do
  case "$1" in
    --commit) commit="${2:-}"; shift 2 ;;
    --author) author="${2:-}"; shift 2 ;;
    --reviewer) reviewer="${2:-}"; shift 2 ;;
    --text-only) text=yes; shift ;;
    --checks-reviewed) checks=yes; shift ;;
    *) stop "unknown option $1" ;;
  esac
done
[[ "$number" =~ ^[0-9]+$ ]] || stop "the pull request must be a number"
pull="$(gh api "repos/$repo/pulls/$number")"
[ "$(jq -r '.state + " " + .base.ref' <<<"$pull")" = "open main" ] || stop "#$number is not open against main"
head="$(jq -r .head.sha <<<"$pull")"

files="$(gh api --paginate "repos/$repo/pulls/$number/files" --jq '.[] | .filename, (.previous_filename // empty)')"
[ -n "$files" ] || stop "could not read the files #$number changes"
# GitHub lists at most 3,000 files.
[ "$(jq -r .changed_files <<<"$pull")" -le 3000 ] || stop "#$number changes more files than GitHub lists; split it"
if [ "$text" = yes ]; then
  other="$(grep -v '\.md$' <<<"$files" || true)"
  [ -z "$other" ] || stop "#$number changes more than text: $(head -n 3 <<<"$other" | tr '\n' ' ')"
  description="Text only, no review needed"
else
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || stop "--commit must be the full commit that was reviewed"
  [ -n "$author" ] && [ -n "$reviewer" ] || stop "name both --author and --reviewer"
  same() { tr '[:upper:]' '[:lower:]' <<<"$1" | tr -d ' ._-'; }
  [ "$(same "$author")" != "$(same "$reviewer")" ] || stop "$reviewer wrote the change, so someone else must review it"
  guarded="$(grep -E '^(\.github/|scripts/|package\.json$|bun\.lock$|tsconfig\.json$)' <<<"$files" || true)"
  [ -z "$guarded" ] || [ "$checks" = yes ] || stop "#$number changes the checks or publishing: $(head -n 3 <<<"$guarded" | tr '\n' ' '). The reviewer must have looked for a weakened check or a leaked token; then add --checks-reviewed"
  if [ "$commit" != "$head" ]; then
    git fetch -q "https://github.com/$repo.git" main "$commit" "$head" || stop "could not read both commits"
    main="$(git ls-remote "https://github.com/$repo.git" refs/heads/main | cut -f1)"
    change() { git diff --full-index --binary "$(git merge-base "$main" "$1")" "$1"; }
    reviewed="$(change "$commit" | sha256sum)" && current="$(change "$head" | sha256sum)" || stop "could not compare both commits"
    [ "$reviewed" = "$current" ] || stop "the change is not the one reviewed at ${commit:0:10}; review ${head:0:10}"
  fi
  description="Reviewed by someone who did not write it"
fi
[ "$(gh api "repos/$repo/pulls/$number" --jq .head.sha)" = "$head" ] || stop "#$number got a new push just now; review that"
gh api -X POST "repos/$repo/statuses/$head" -f state=success -f context=review -f "description=$description" >/dev/null
echo "review recorded for #$number at ${head:0:10}"
