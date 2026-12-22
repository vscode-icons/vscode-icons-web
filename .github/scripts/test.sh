#!/usr/bin/env bash

set -euo pipefail

find_changed_files() {
  if [[ -z "$BASE_SHA" ]]; then
    BASE_SHA=$(git rev-parse "$HEAD_SHA^" 2> /dev/null || echo 0)
  fi
  # A shallow clone may not contain the base commit. Fetch it, or fall
  # back to linting everything.
  if [[ ! "$BASE_SHA" =~ ^0+$ ]]; then
    git cat-file -e "$BASE_SHA^{commit}" 2> /dev/null \
      || git fetch -q --no-tags --depth=1 origin "$BASE_SHA" 2> /dev/null \
      || BASE_SHA=0
  fi
  if [[ "$BASE_SHA" =~ ^0+$ ]]; then
    BASE_SHA=$(git hash-object -t tree /dev/null) || return 1
  fi
  git diff --name-only -z --diff-filter=ACMR \
    "$BASE_SHA" "$HEAD_SHA" > "$RUNNER_TEMP/changed-files" || return 1
  for task_name in prettier eslint markdown svg; do
    : > "$RUNNER_TEMP/$task_name-files" || return 1
  done
  while IFS= read -r -d '' file_path; do
    [[ -f "$file_path" ]] || continue
    printf '%s\0' "$file_path" >> "$RUNNER_TEMP/prettier-files" || return 1
    case "$file_path" in
      *.js | *.cjs | *.mjs | *.jsx | *.ts | *.cts | *.mts | *.tsx)
        task_name=eslint
        ;;
      *.md)
        task_name=markdown
        ;;
      *.svg)
        task_name=svg
        ;;
      *)
        continue
        ;;
    esac
    printf '%s\0' "$file_path" >> "$RUNNER_TEMP/$task_name-files" || return 1
  done < "$RUNNER_TEMP/changed-files"
}

install_chrome_for_testing() {
  node --input-type=module -e "import { Browser } from '@puppeteer/browsers';
import { installBrowserForTesting } from './src/utils.ts';
await installBrowserForTesting(Browser.CHROME);"
}

allow_chrome_sandbox_user_namespaces() {
  # Ubuntu restricts user namespaces for Chrome outside system paths.
  local chrome_path
  chrome_path=$(readlink -f .cache/chrome/browser) || return 1
  sudo -A tee /etc/apparmor.d/vscode-icons-chrome > /dev/null << EOF || return 1
abi <abi/4.0>,
include <tunables/global>
profile vscode-icons-chrome "$chrome_path" flags=(unconfined) {
  userns,
}
EOF
  sudo -A apparmor_parser -r /etc/apparmor.d/vscode-icons-chrome
}
