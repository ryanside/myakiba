#!/usr/bin/env bash
# Usage: scripts/test-pushed.sh [base]
# Runs the tests of every package changed since the base, and of every package that depends on one.
# The base is what origin has of this branch, or where the branch left origin/main.
set -euo pipefail

# In a worktree Git hands its hooks GIT_DIR, and a test that commits in a scratch repo would then
# commit to this one.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

branch=$(git branch --show-current)
base=${1:-$(git rev-parse --verify --quiet "refs/remotes/origin/$branch" || git merge-base HEAD origin/main)}

packages=("--filter=...[$base]")
if [[ -z "${TEST_DATABASE_URL:-}" || -z "${TEST_REDIS_URL:-}" ]]; then
  echo "TEST_DATABASE_URL or TEST_REDIS_URL is not set, so CI alone runs the server, db and redis tests."
  packages+=("--filter=!server" "--filter=!@myakiba/db" "--filter=!@myakiba/redis")
fi

bunx turbo run test "${packages[@]}" --output-logs=errors-only
# The tooling tests read files of every package, so any change can break one.
bun run test tooling
