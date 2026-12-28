#!/usr/bin/env bash
set -euo pipefail
[[ $GITHUB_REPOSITORY == bsbofmusic/dsh-keen && $GITHUB_REF == refs/heads/main ]]
api="repos/$GITHUB_REPOSITORY"
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
fail() { echo "$1" >&2; exit 1; }
check_main() {
  [[ $(git ls-remote origin refs/heads/main | cut -f1) == "$1" ]] || fail 'main changed. Run Weekly again.'
}
# A GITHUB_TOKEN push does not start push CI. Require this dispatch's exact branch and SHA.
bridge() {
  local run result
  run=$(gh api "$api/actions/workflows/test.yml/dispatches" -X POST -f "ref=$1" \
    -H 'X-GitHub-Api-Version: 2026-03-10' | jq -er .workflow_run_id)
  echo "https://github.com/$GITHUB_REPOSITORY/actions/runs/$run"
  while :; do
    result=$(gh api "$api/actions/runs/$run" | jq -er --arg branch "$1" --arg head "$2" '
      if .head_branch == $branch and .head_sha == $head and .event == "workflow_dispatch"
      then .conclusion // "pending" else error("Bridge tested a different ref") end')
    [[ $result == pending ]] || break
    sleep 10
  done
  [[ $result == success ]] || fail "Bridge: $result"
}

base=$(git rev-parse HEAD)
check_main "$base"
release=$(gh api "$api/releases/latest")
latest=$(jq -er '.tag_name | select(test("^v[0-9]+[.][0-9]+[.][0-9]+$"))' <<< "$release")
tag=$latest
published=$(git rev-parse --verify "refs/tags/$tag^{commit}")
git merge-base --is-ancestor "$published" HEAD

# Use the package's own file list. Documentation and version-only changes do not ship.
mapfile -t files < <(jq -r '.files[] | select(startswith("README") | not)' package.json)
changes=$(git diff --name-only "$published" HEAD -- "${files[@]}")
previous=$(git show "$published:package.json" | jq -Sc 'del(.version)')
next=$(jq -Sc 'del(.version)' package.json)
if [[ -n $changes || $previous != "$next" ]]; then
  version=$(jq -er '.version | select(test("^[0-9]+[.][0-9]+[.][0-9]+$"))' package.json)
  printf '%s\n' "${tag#v}" "$version" | sort -V -C
  if [[ v$version == "$tag" ]]; then
    npm version patch --no-git-tag-version --ignore-scripts
    version=$(jq -r .version package.json)
    if git show-ref --verify --quiet "refs/tags/v$version"; then fail "Tag v$version already exists"; fi
    git commit -m "Release dsh-keen $version" -- package.json
  fi
  tag="v$version"
fi

head=$(git rev-parse HEAD)
if [[ $head != "$base" ]]; then
  # Only create a new branch, and only delete it if its tip is still ours.
  branch="ci/bridge-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  ref="refs/heads/$branch"
  pushed=$(git push --porcelain --force-with-lease="$ref:" origin "$head:$ref")
  [[ $pushed == *$'\n*\t'* ]] || fail 'Candidate branch already exists'
  trap 'git push --force-with-lease="$ref:$head" origin ":$ref"' EXIT
  bridge "$branch" "$head"
  check_main "$base"
  git push origin "$head:refs/heads/main"
fi
bridge main "$head"
check_main "$head"

if [[ $tag != "$latest" ]]; then published=$head; fi
work=$(mktemp -d "$RUNNER_TEMP/bridge.XXXXXXXX")
mkdir "$work"/{source,expected,downloaded}
git archive "$published" | tar -xf - -C "$work/source"
asset=$(cd "$work/source" && npm pack --ignore-scripts --silent --pack-destination "$work")
if [[ $tag != "$latest" ]]; then
  check_main "$head"
  git push origin "$head:refs/tags/$tag"
  check_main "$head"
  gh release create "$tag" "$work/$asset" --verify-tag --target "$head" --generate-notes --latest
  release=$(gh api "$api/releases/latest")
  [[ $(jq -er .tag_name <<< "$release") == "$tag" ]]
fi

# Compare full package trees on first publish and on a retry after an interrupted index update.
digest=$(jq -er --arg name "$asset" '.assets[] | select(.name == $name) | .digest' <<< "$release")
archive="$work/verified.tgz"
gh release download "$tag" --pattern "$asset" --output - > "$archive"
[[ $digest == "sha256:$(sha256sum "$archive" | cut -d' ' -f1)" ]] || fail "Checksum mismatch for $asset"
tar -xf "$work/$asset" -C "$work/expected"
tar -xf "$archive" -C "$work/downloaded"
diff -qr --no-dereference "$work/expected" "$work/downloaded"
timestamp=$(jq -er '.published_at | fromdateiso8601' <<< "$release")
jq -e --arg sha "$published" --arg version "${tag#v}" --argjson time "$timestamp" \
  --slurpfile manifest "$work/source/package.json" '
  $manifest[0] as $pkg |
  select(.plugins[0].name == $pkg.name and $pkg.version == $version) |
  .plugins[0] |= (.icon = "https://raw.githubusercontent.com/\(env.GITHUB_REPOSITORY)/\($sha)/icon.png" |
    .description = $pkg.dsh.catalog.summary |
    .versions[0] |= (.version = $version | .publishTimestamp = $time | .source.commit = $sha | .engines = $pkg.engines))
' index.json > "$work/index.json"
if ! cmp -s index.json "$work/index.json"; then
  cp "$work/index.json" index.json
  git commit -m "Publish DSH Discover index pinned to $tag" -- index.json
  git push origin HEAD:refs/heads/main
fi
