#!/usr/bin/env bash

set -eu

update_api() {
  npm update --package-lock-only --ignore-scripts @vscode-icons/vscode-icons-api
  if ! git diff --quiet -- package.json package-lock.json; then
    git config user.name "vscode-icons-bot[bot]"
    git config user.email "vscode-icons-bot[bot]@users.noreply.github.com"
    git add package.json package-lock.json
    git commit -m "chore(deps): update vscode-icons-api"
    echo "committed=true" >> "$GITHUB_OUTPUT"
  else
    echo "committed=false" >> "$GITHUB_OUTPUT"
  fi
}

push_new_release() {
  version=$(npm version minor --ignore-scripts)
  echo "version=$version" >> "$GITHUB_OUTPUT"
  git push --atomic origin "HEAD:$GITHUB_REF" "refs/tags/$version"
}
