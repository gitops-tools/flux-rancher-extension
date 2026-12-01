#!/usr/bin/env bash
#
# Check that a release tag matches the version in package.json, and print that version.
#
# Usage: check-release-tag.sh v0.1.10
#
set -euo pipefail

TAG="${1:?usage: check-release-tag.sh <tag>}"
ROOT="${ROOT:-.}"

if [[ ! "$TAG" =~ ^v[0-9] ]]; then
  echo "Tag '$TAG' must look like v<version>, for example v0.1.10." >&2
  exit 1
fi

VERSION="${TAG#v}"

ROOT_VERSION=$(jq -r .version "$ROOT/package.json")
if [[ "$ROOT_VERSION" != "$VERSION" ]]; then
  echo "Tag $TAG is version $VERSION but package.json is $ROOT_VERSION." >&2
  exit 1
fi

for pkg in "$ROOT"/pkg/*/package.json; do
  PKG_VERSION=$(jq -r .version "$pkg")
  if [[ "$PKG_VERSION" != "$VERSION" ]]; then
    echo "Tag $TAG is version $VERSION but ${pkg#"$ROOT"/} is $PKG_VERSION." >&2
    exit 1
  fi
done

echo "$VERSION"
