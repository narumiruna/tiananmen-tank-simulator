#!/usr/bin/env bash
set -euo pipefail

repo="repos/$GITHUB_REPOSITORY"
pulls=$(gh api --paginate "$repo/pulls?state=open&base=main&sort=updated&direction=desc&per_page=100" \
  --jq '.[] | select(.head.repo.id == .base.repo.id) | [.number, .head.sha, .head.ref] | @tsv')

# A completed CI run may refer to a PR that has since closed or moved to a new commit.
while IFS=$'\t' read -r number sha branch; do
  [[ -n "$sha" ]] || continue
  if [[ -n "${TRIGGER_SHA:-}" && "$sha" != "$TRIGGER_SHA" ]]; then
    continue
  fi

  passing_sha=$(gh api --method GET "$repo/actions/workflows/ci.yml/runs" \
    -f event=pull_request -f branch="$branch" -f head_sha="$sha" -f per_page=1 \
    --jq '.workflow_runs[0]
      | select(.head_repository.id == .repository.id and .status == "completed" and .conclusion == "success")
      | .head_sha')
  [[ "$passing_sha" == "$sha" ]] || continue

  printf 'sha=%s\ndirectory=pr-%s\nnumber=%s\n' "$sha" "$number" "$number" >> "$GITHUB_OUTPUT"
  break
done <<< "$pulls"
