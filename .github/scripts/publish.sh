#!/usr/bin/env bash

set -eu

package_firefox_extension() {
  BROWSER=FIREFOX npm run package
  shopt -s nullglob
  packages=(dist/*-firefox-*.zip)
  if [[ ${#packages[@]} -ne 1 ]]; then
    echo "Expected exactly one Firefox package, found ${#packages[@]}." >&2
    exit 1
  fi
  printf 'target=%s\n' "${packages[0]}" >> "$GITHUB_OUTPUT"
}

package_edge_extension() {
  BROWSER=EDGE npm run package
  shopt -s nullglob
  packages=(dist/*-edge-*.zip)
  if [[ ${#packages[@]} -ne 1 ]]; then
    echo "Expected exactly one Edge package, found ${#packages[@]}." >&2
    exit 1
  fi
  printf 'target=%s\n' "${packages[0]}" >> "$GITHUB_OUTPUT"
}

package_chrome_extension() {
  BROWSER=CHROME npm run package
  shopt -s nullglob
  packages=(dist/*-chrome-*.zip)
  if [[ ${#packages[@]} -ne 1 ]]; then
    echo "Expected exactly one Chrome package, found ${#packages[@]}." >&2
    exit 1
  fi
  printf 'target=%s\n' "${packages[0]}" >> "$GITHUB_OUTPUT"
}

prepare_firefox_submission() {
  git archive --format=zip --output="$RUNNER_TEMP/source.zip" HEAD

  node_version="$(tr -d '[:space:]' < .nvmrc)"
  cat > "$RUNNER_TEMP/BUILD-INSTRUCTIONS.txt" << EOF
Build on Linux x64 with Node.js $node_version and npm.

npm ci
BROWSER=FIREFOX npm run package

The Firefox package is in dist/.
EOF
  zip -j "$RUNNER_TEMP/source.zip" "$RUNNER_TEMP/BUILD-INSTRUCTIONS.txt"

  jq -n \
    --arg summary "$(jq -r '.description' package.json)" \
    --arg license "$(jq -r '.license' package.json)" \
    '{
    summary: {"en-US": $summary},
    categories: ["other"],
    version: {license: $license}
  }' > .github/amo-metadata.json
}
