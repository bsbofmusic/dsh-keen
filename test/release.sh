#!/usr/bin/env bash
# Real commits, tags and npm tarballs. Only the GitHub service is simulated.
set -euo pipefail
src=$PWD
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
export RUNNER_TEMP=$root GITHUB_REPOSITORY=bsbofmusic/dsh-keen GITHUB_REF=refs/heads/main
export HOME=$root GH_TOKEN=offline npm_config_offline=true GITHUB_RUN_ID=42 GITHUB_RUN_ATTEMPT=1
git init -q --bare -b main "$root/origin"
git init -q -b main "$root/work"
cd "$root/work"
git remote add origin "$root/origin"
git config user.name Test
git config user.email test@example.org
jq '.version = "1.0.0"' "$src/package.json" > package.json
cp "$src/index.json" .
echo 'export default 1' > setup.mjs

gh() {
  local branch result=${CI_RESULT:-success}
  case "$1 $2" in
    'api repos/bsbofmusic/dsh-keen/releases/latest')
      if [[ ${PACK:-} ]]; then
        jq --arg hash "$(sha256sum "$PACK" | cut -d' ' -f1)" '.assets[0].digest = ("sha256:"+$hash)' "$RUNNER_TEMP/release"
      else jq . "$RUNNER_TEMP/release"; fi ;;
    'api repos/bsbofmusic/dsh-keen/actions/workflows/test.yml/dispatches')
      branch=${6#ref=}
      git --git-dir="$RUNNER_TEMP/origin" rev-parse --verify "refs/heads/$branch" > "$RUNNER_TEMP/tested"
      echo "$branch" > "$RUNNER_TEMP/branch"
      echo "$branch $(<"$RUNNER_TEMP/tested")" >> "$RUNNER_TEMP/checks"
      if [[ ${DRIFT:-} ]]; then
        git push -q origin "$(git commit-tree 'origin/main^{tree}' -p origin/main -m concurrent):refs/heads/main"
      elif [[ ${MOVE_BRANCH:-} && $branch != main ]]; then
        git push -q origin "$(git commit-tree 'HEAD^{tree}' -p HEAD -m writer):refs/heads/$branch"
      fi
      echo '{"workflow_run_id":42}' ;;
    'api repos/bsbofmusic/dsh-keen/actions/runs/42')
      branch=$(<"$RUNNER_TEMP/branch")
      if [[ $branch == main && ${FAIL_MAIN:-} ]]; then result=failure; fi
      jq -n --arg sha "${CI_SHA:-$(<"$RUNNER_TEMP/tested")}" --arg result "$result" --arg branch "$branch" \
        '{event:"workflow_dispatch", head_branch:$branch, head_sha:$sha, status:"completed", conclusion:$result}' ;;
    'release create')
      [[ ! -e $RUNNER_TEMP/$3.tgz && -z ${FAIL_CREATE:-} ]] || return 1
      [[ $(git --git-dir="$RUNNER_TEMP/origin" rev-parse "$3") == "$(<"$RUNNER_TEMP/tested")" ]] || return 1
      cp "$4" "$RUNNER_TEMP/$3.tgz"
      jq -n --arg tag "$3" --arg file "${4##*/}" --arg hash "$(sha256sum "$4" | cut -d' ' -f1)" \
        '{tag_name:$tag, published_at:"2026-01-01T00:00:00Z", assets:[{name:$file, digest:("sha256:"+$hash)}]}' > "$RUNNER_TEMP/release" ;;
    'release download')
      if [[ ${CORRUPT:-} ]]; then echo bad; else cat "${PACK:-$RUNNER_TEMP/$3.tgz}"; fi ;;
    *) echo "Unexpected gh invocation: $*" >&2; return 1 ;;
  esac
}
export -f gh
commit() { git add .; git commit -qm "$1"; git push -q origin HEAD:main; }
weekly() {
  local dir result=0
  dir=$(mktemp -d "$root/checkout.XXXXXX")
  git clone -q "$root/origin" "$dir"
  : > "$root/checks"
  (cd "$dir" && bash "$src/scripts/release.sh") || result=$?
  git pull -q --ff-only origin main
  return "$result"
}

commit initial
git push -q origin HEAD:refs/tags/v1.0.0
git tag v1.0.0
git rev-parse HEAD > "$root/tested"
gh release create v1.0.0 "$root/$(npm pack --ignore-scripts --silent --pack-destination "$root")"
weekly
jq -e --arg sha "$(git rev-parse v1.0.0)" '.plugins[0].versions[0] | .source.commit == $sha and .publishTimestamp == 1767225600' index.json

mkdir -p .github test scripts
touch README.md .github/ci test/bridge.mjs scripts/ci.sh
commit maintenance
before=$(git rev-parse HEAD)
weekly
[[ $(git rev-parse HEAD) == "$before" && $(<"$root/checks") == "main $before" ]]

echo 'export default 2' > setup.mjs
commit product
product=$(git rev-parse HEAD)
if CI_RESULT=failure weekly; then exit 1; fi
[[ $(git rev-parse HEAD) == "$product" && $(<"$root/branch") != main ]]
[[ -z $(git ls-remote origin "refs/heads/$(<"$root/branch")") ]]
if CI_RESULT=failure MOVE_BRANCH=yes weekly; then exit 1; fi
other=$(<"$root/branch")
[[ $(git --git-dir="$root/origin" rev-parse "$other^") == "$(<"$root/tested")" ]]
export GITHUB_RUN_ATTEMPT=2
if CI_SHA=$product weekly; then exit 1; fi
if DRIFT=yes weekly; then exit 1; fi
[[ $(git rev-parse HEAD^) == "$product" && $(jq -r .version package.json) == 1.0.0 ]]
if FAIL_MAIN=yes weekly; then exit 1; fi
mapfile -t checks < "$root/checks"
versioned=$(git rev-parse HEAD)
[[ ${#checks[@]} == 2 && ${checks[0]} == *" $versioned" && ${checks[1]} == "main $versioned" ]]
[[ -z $(git ls-remote origin "refs/heads/${checks[0]% *}") && $(jq -r .version package.json) == 1.0.1 ]]
[[ -z $(git ls-remote origin refs/tags/v1.0.1) ]]
if FAIL_CREATE=yes weekly; then exit 1; fi
[[ $(git --git-dir="$root/origin" rev-parse v1.0.1) == "$versioned" && ! -e $root/v1.0.1.tgz ]]
if CORRUPT=yes weekly; then exit 1; fi
tar -xf "$root/v1.0.1.tgz" -C "$root"
tar -czf "$root/repacked.tgz" -C "$root" package
echo changed > "$root/package/setup.mjs"
tar -czf "$root/modified.tgz" -C "$root" package
if PACK="$root/modified.tgz" weekly; then exit 1; fi
[[ $(jq -r '.plugins[0].versions[0].version' index.json) == 1.0.0 ]]
PACK="$root/repacked.tgz" weekly
[[ $(git rev-parse HEAD^) == "$(git --git-dir="$root/origin" rev-parse v1.0.1)" ]]
[[ $(jq -r '.plugins[0].versions[0].version' index.json) == 1.0.1 ]]

npm version minor --no-git-tag-version --ignore-scripts
echo 'export default 3' > setup.mjs
commit preversioned
weekly
[[ $(git --git-dir="$root/origin" rev-parse v1.1.0) == "$(git rev-parse HEAD^)" ]]

git push -q origin HEAD:refs/tags/v1.1.1
echo 'export default 4' > setup.mjs
commit conflict
before=$(git rev-parse HEAD)
if weekly; then exit 1; fi
[[ $(git --git-dir="$root/origin" rev-parse main) == "$before" ]]
[[ $(git --git-dir="$root/origin" rev-parse v1.1.1) == "$(git rev-parse "$before^")" ]]
