#!/usr/bin/env bash
# Validate commit messages with the repository's Commitlint config.
# Usage:
#   scripts/check-commits.sh                         # validate HEAD
#   scripts/check-commits.sh --from <rev> --to <rev> # validate a revision range
set -euo pipefail

cd "$(dirname "$0")/.."

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "error: not inside a git work tree" >&2
  exit 2
fi

if [ "$#" -gt 0 ]; then
  exec pnpm exec commitlint "$@" --verbose
fi

if ! git rev-parse --verify HEAD >/dev/null 2>&1; then
  echo "error: no commits to check yet" >&2
  exit 2
fi

git log -1 --format=%B | pnpm exec commitlint --verbose
