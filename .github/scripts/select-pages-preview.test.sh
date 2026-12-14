#!/usr/bin/env bash
set -euo pipefail

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cat > "$dir/gh" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
args="$*"
case "$args" in
  */pulls*)
    jq -n '
      def pr($n; $repo; $ref; $draft; $sha):
        {number:$n,draft:$draft,head:{repo:{full_name:$repo},ref:$ref,sha:($sha*40)}};
      [[pr(8;"test/repo";"changeset-release/main";false;"8"),
        pr(7;"fork/repo";"feature";false;"7"), pr(6;"test/repo";"draft";true;"6")],
       [pr(5;"test/repo";"feature";false;"5"), pr(4;"test/repo";"pass";false;"4"),
        pr(3;"test/repo";"previous";false;"3")]]'
    ;;
  */actions/workflows/ci.yml/runs*)
    sha=${args#*head_sha=}
    sha=${sha%% *}
    case "$sha" in
      5*) conclusion=failure ;;
      4*|3*) conclusion=success ;;
      *) echo "Unexpected candidate" >&2; exit 1 ;;
    esac
    jq -n --arg sha "$sha" --arg conclusion "$conclusion" '
      {workflow_runs:[{conclusion:$conclusion,head_sha:$sha,head_repository:{full_name:"test/repo"}}]}'
    ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$dir/gh"
export PATH="$dir:$PATH" GITHUB_REPOSITORY=test/repo GITHUB_OUTPUT="$dir/output"
selector="$(dirname "${BASH_SOURCE[0]}")/select-pages-preview.sh"

: > "$GITHUB_OUTPUT"
TRIGGER_SHA='' bash "$selector"
diff -u <(printf 'sha=4444444444444444444444444444444444444444\ndirectory=dev-444444444444\nnumber=4\n') "$GITHUB_OUTPUT"

: > "$GITHUB_OUTPUT"
TRIGGER_SHA=3333333333333333333333333333333333333333 bash "$selector"
grep -qx 'number=3' "$GITHUB_OUTPUT"

for sha in 8888888888888888888888888888888888888888 5555555555555555555555555555555555555555; do
  : > "$GITHUB_OUTPUT"
  TRIGGER_SHA=$sha bash "$selector"
  test ! -s "$GITHUB_OUTPUT"
done
