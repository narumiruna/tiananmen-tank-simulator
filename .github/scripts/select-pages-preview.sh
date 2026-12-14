#!/usr/bin/env bash
set -euo pipefail

# Only preview open, non-draft PRs from this repository. The version branch is not a playable preview.
pages=$(gh api --method GET --paginate --slurp "repos/$GITHUB_REPOSITORY/pulls" \
  -f state=open -f base=main -F per_page=100)
candidates=$(jq -r --arg repo "$GITHUB_REPOSITORY" --arg trigger "${TRIGGER_SHA:-}" '
  [.[][] | select(.head.repo.full_name == $repo and (.draft | not)
    and .head.ref != "changeset-release/main"
    and ($trigger == "" or .head.sha == $trigger))]
  | sort_by(.number) | reverse | .[] | [.number, .head.sha] | @tsv
' <<< "$pages")

while IFS=$'\t' read -r number sha; do
  [[ "$number" =~ ^[0-9]+$ && "$sha" =~ ^[0-9a-f]{40}$ ]] || continue
  result=$(gh api --method GET "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs" \
    -f head_sha="$sha" -f event=pull_request -F per_page=1)
  if jq -e --arg sha "$sha" --arg repo "$GITHUB_REPOSITORY" '
    .workflow_runs[0] | .conclusion == "success" and .head_sha == $sha
    and .head_repository.full_name == $repo
  ' <<< "$result" >/dev/null; then
    printf 'sha=%s\ndirectory=dev-%s\nnumber=%s\n' "$sha" "${sha:0:12}" "$number" >> "$GITHUB_OUTPUT"
    break
  fi
done <<< "$candidates"
