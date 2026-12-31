#!/usr/bin/env bash
# Compares how long this run's jobs took with scripts/job-times.json. Time spent waiting for a runner does not count.
set -euo pipefail
cd "$(dirname "$0")"

budgets=$(cat job-times.json)
for _ in {1..30}; do
  jobs=$(gh api --paginate --slurp "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/jobs?per_page=100")
  # GitHub can list a job as running for a moment after the jobs that wait for it have started.
  running=$(jq -r --argjson budgets "$budgets" '
    .[].jobs[] | select(.completed_at == null and (.name | sub(" [0-9]+$"; "") | in($budgets))) | .name' <<< "$jobs")
  [ -n "$running" ] || break
  sleep 1
done
[ -z "$running" ] || { echo "GitHub still lists these jobs as running: $running"; exit 1; }

jq -nr --argjson budgets "$budgets" --arg repeat "Run changed tests ten times in random order" -f job-times.jq <<< "$jobs"
