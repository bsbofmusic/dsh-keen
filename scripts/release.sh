#!/usr/bin/env bash
set -euo pipefail
[[ $GITHUB_REPOSITORY == bsbofmusic/dsh-keen && $GITHUB_REF == refs/heads/main ]]
api="repos/$GITHUB_REPOSITORY"
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
fail() { echo "$1" >&2; exit 1; }
check_main() {
  [[ $(git ls-remote origin refs/heads/main | cut -f1) == "$(git rev-parse HEAD)" ]] || fail 'main changed. Run Weekly again.'
}
check_main
release=$(gh api "$api/releases/latest")
tag=$(jq -er '.tag_name | select(test("^v[0-9]+[.][0-9]+[.][0-9]+$"))' <<< "$release")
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
    git push origin HEAD:refs/heads/main
  fi
  tag="v$version"
fi

# A GITHUB_TOKEN push does not start push CI. Dispatch once even on quiet weeks.
head=$(git rev-parse HEAD)
run=$(gh api "$api/actions/workflows/test.yml/dispatches" -X POST -f ref=main \
  -H 'X-GitHub-Api-Version: 2026-03-10' | jq -er .workflow_run_id)
echo "https://github.com/$GITHUB_REPOSITORY/actions/runs/$run"
while :; do
  result=$(gh api "$api/actions/runs/$run" | jq -er --arg head "$head" '
    if .head_branch == "main" and .head_sha == $head and .event == "workflow_dispatch"
    then .conclusion // "pending" else error("Bridge tested a different ref") end')
  [[ $result == pending ]] || break
  sleep 10
done
[[ $result == success ]] || fail "Bridge: $result"
check_main

file=''
if [[ $tag != "$(jq -r .tag_name <<< "$release")" ]]; then
  file=$(npm pack --ignore-scripts --silent --pack-destination "$RUNNER_TEMP")
  git push origin "$head:refs/tags/$tag"
  check_main
  gh release create "$tag" "$RUNNER_TEMP/$file" --verify-tag --target "$head" --generate-notes --latest
  published=$head
  release=$(gh api "$api/releases/latest")
  [[ $(jq -er .tag_name <<< "$release") == "$tag" ]]
fi

# Also repair an interrupted run that published successfully but never updated Discover.
asset="dsh-keen-${tag#v}.tgz"
digest=$(jq -er --arg name "$asset" '.assets[] | select(.name == $name) | .digest' <<< "$release")
archive="$RUNNER_TEMP/verified.tgz"
gh release download "$tag" --pattern "$asset" --output - > "$archive"
[[ $digest == "sha256:$(sha256sum "$archive" | cut -d' ' -f1)" ]] || fail "Checksum mismatch for $asset"
if [[ -n $file ]]; then cmp "$RUNNER_TEMP/$file" "$archive"; fi
tar -xOf "$archive" package/package.json | cmp - <(git show "$published:package.json")
timestamp=$(jq -er '.published_at | fromdateiso8601' <<< "$release")
jq -e --arg sha "$published" --arg version "${tag#v}" --argjson time "$timestamp" \
  --argjson pkg "$(git show "$published:package.json")" '
  select(.plugins[0].name == $pkg.name and $pkg.version == $version) |
  .plugins[0] |= (.icon = "https://raw.githubusercontent.com/\(env.GITHUB_REPOSITORY)/\($sha)/icon.png" |
    .description = $pkg.dsh.catalog.summary |
    .versions[0] |= (.version = $version | .publishTimestamp = $time | .source.commit = $sha | .engines = $pkg.engines))
' index.json > "$RUNNER_TEMP/index.json"
if ! cmp -s index.json "$RUNNER_TEMP/index.json"; then
  cp "$RUNNER_TEMP/index.json" index.json
  git commit -m "Publish DSH Discover index pinned to $tag" -- index.json
  git push origin HEAD:refs/heads/main
fi
