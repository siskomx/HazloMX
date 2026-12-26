#!/usr/bin/env bash
# Called by release.yml. CHECK_ONLY=1 prepares the files without changing the release.
set -euo pipefail
fail() { echo "::error::$1"; exit 1; }
repo=${GITHUB_REPOSITORY:?}
source=${SOURCE_SHA:?}
[[ $TAG =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[a-z]+\.[0-9]+)?$ ]] || fail "Use a version such as v0.1.0-alpha.7"
name="Hazlo-Mexa-${TAG#v}-windows-x64-setup.exe"

# Leave finished releases alone.
if release=$(gh api "repos/$repo/releases/tags/$TAG" 2>/dev/null) &&
  jq -e --arg name "$name" '[.assets[] | select(.state == "uploaded") | .name] | contains([$name, "SHA256SUMS"])' <<< "$release" > /dev/null; then
  echo "$TAG already has its installer"; exit 0
fi

# An existing tag decides the source; a new one is created on the commit just checked.
commit=$(gh api "repos/$repo/commits/$TAG" --jq .sha 2>/dev/null) || commit=$source
echo "Source: $commit"

# Only an installer built from this exact commit on main, after every check passed.
for attempt in $(seq 160); do
  read -r run status conclusion < <(gh api "repos/$repo/actions/workflows/windows.yml/runs?head_sha=$commit&branch=main&event=push&per_page=1" --jq '.workflow_runs[0] | "\(.id) \(.status) \(.conclusion)"')
  [[ $run != null ]] || fail "The Windows checks never ran on main for $commit"
  [[ $status != completed ]] || break
  echo "Waiting for the Windows checks ($status)"; sleep 30
done
[[ $status == completed && $conclusion == success ]] || fail "The Windows checks did not pass: https://github.com/$repo/actions/runs/$run"
artifact=$(gh api "repos/$repo/actions/runs/$run/artifacts" --jq '[.artifacts[] | select(.name == "hazlo-mexa-test-installer" and (.expired | not)) | .id][0] // empty')
[[ -n $artifact ]] || fail "The tested installer expired. Re-run https://github.com/$repo/actions/runs/$run and try again"

work=$(mktemp -d)
gh api "repos/$repo/actions/artifacts/$artifact/zip" > "$work/installer.zip"
unzip -q "$work/installer.zip" -d "$work/unpacked"
mapfile -t found < <(find "$work/unpacked" -type f -name '*-setup.exe')
[[ ${#found[@]} == 1 ]] || fail "Expected one installer, found ${#found[@]}"
mv "${found[0]}" "$work/$name"
(cd "$work" && sha256sum "$name" | tee SHA256SUMS)

notes="docs/releases/$TAG.md"
[[ -f $notes ]] || { notes="$work/notes.md"; echo "Unsigned Windows installer built from $commit. Compare it with SHA256SUMS before installing." > "$notes"; }
[[ -z ${CHECK_ONLY:-} ]] || { echo "Ready: $work"; exit 0; }

if ! gh release view "$TAG" --repo "$repo" > /dev/null 2>&1; then
  kind=(); [[ $TAG != *-* ]] || kind=(--prerelease)
  # Stays a draft until the files are there, so nobody finds a release without an installer.
  gh release create "$TAG" --repo "$repo" --target "$commit" --title "Hazlo Mexa ${TAG#v}" --notes-file "$notes" --draft "${kind[@]}"
fi
gh release upload "$TAG" "$work/$name" "$work/SHA256SUMS" --repo "$repo" --clobber
if [[ -z $(gh release view "$TAG" --repo "$repo" --json body --jq .body) ]]; then
  gh release edit "$TAG" --repo "$repo" --notes-file "$notes"
fi
gh release edit "$TAG" --repo "$repo" --target "$commit" --draft=false
gh release view "$TAG" --repo "$repo" --json url,assets --jq '.url, .assets[].name'
