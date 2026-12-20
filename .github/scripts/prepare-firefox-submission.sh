#!/usr/bin/env sh

set -eu

git archive --format=zip --output="$RUNNER_TEMP/source.zip" HEAD

node_version="$(tr -d '[:space:]' < .nvmrc)"
cat > "$RUNNER_TEMP/BUILD-INSTRUCTIONS.txt" <<EOF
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
