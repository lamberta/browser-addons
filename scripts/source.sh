#!/bin/sh
# Zips what Mozilla's reviewers need to build one add-on into
# <add-on>/web-ext-artifacts/source.zip: the shared setup at the root, the
# add-on's folder, and every other workspace's package.json, which `npm ci`
# checks against the lockfile.
#
# Usage, from an add-on's folder: sh ../scripts/source.sh <add-on>
set -eu

addon="$1"
cd "$(dirname "$0")/.."
out="$addon/web-ext-artifacts/source.zip"

others=$(node -p '
  require("./package.json").workspaces
    .filter((name) => name !== process.argv[1])
    .map((name) => `${name}/package.json`)
    .join(" ")
' "$addon")

mkdir -p "$addon/web-ext-artifacts"
rm -f "$out"
# shellcheck disable=SC2086 # $others is a list of paths without spaces
zip -qr "$out" \
  LICENSE README.md AGENTS.md RELEASING.md \
  package.json package-lock.json .npmrc .prettierrc tsconfig.base.json \
  $others "$addon" \
  -x "$addon/dist/*" "$addon/web-ext-artifacts/*" "$addon/node_modules/*" \
     "$addon/.npm-cache/*" "*.DS_Store"
