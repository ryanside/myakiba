# Fails when the steps of a CI job took longer than its budget. Input: the jobs of one run, as GitHub's API lists them.
# It is read with `inputs`, so an empty answer fails too. Validate has already required every job to succeed.
# $budgets: seconds per job name, without a shard's number.
def seconds: (.completed_at | fromdate) - (.started_at | fromdate);
def name_without_shard: .name | sub(" [0-9]+$"; "");

# GitHub's delays decide most of the time these take: a checkout once took 146 s. They are shown but not counted.
def githubs: .name | ltrimstr("Post ") | IN(
  "Set up job", "Complete job", "Check out repository", "Check out the base", "Set up Bun",
  "Set up the Node version AMO's reviewers build with"
);
# How long this takes depends on how many tests the PR changes, so it is shown but not counted.
def repeats: .name == "Run changed tests ten times in random order";

[inputs[]] as $pages
| [$pages[].jobs[]] as $jobs
| ($pages[0].total_count // "unknown") as $total
| [
    $jobs[]
    | select(name_without_shard | in($budgets))
    | [.steps[] | select(.conclusion != "skipped")] as $steps
    | [$steps[] | select((githubs or repeats) | not)] as $counted
    | {
        name,
        budget: $budgets[name_without_shard],
        took: ([$counted[] | seconds] | add // 0),
        setup: ([$steps[] | select(githubs) | seconds] | add // 0),
        repeated: ([$steps[] | select(repeats) | seconds] | add // 0),
        slowest: ($counted | sort_by(-seconds) | .[:3] | map("\(.name) \(seconds) s") | join(", "))
      }
  ] as $measured
| ($budgets | keys - [$jobs[] | name_without_shard]) as $missing
| ($measured | sort_by(-.took)[] | "\(if .took > .budget then "FAILED" else "ok    " end) \(.name): \(.took) s of \(.budget) s, plus \(.setup) s of GitHub's own steps\(if .repeated > 0 then " and \(.repeated) s of repeated tests" else "" end)"),
  ($measured[] | select(.took > .budget)
    | "\n\(.name) took \(.took) s, over its budget of \(.budget) s in scripts/job-times.json. Slowest steps: \(.slowest).\nMake it faster. Raise the budget only when the job has to do more."),
  ($missing[] | "\nNo job is named \(.). Rename or remove it in scripts/job-times.json."),
  (if ($jobs | length) != $total then "\nGitHub listed \($jobs | length) of this run's \($total) jobs, so not every job was measured." else empty end),
  (if ($missing | length) > 0 or ($jobs | length) != $total or any($measured[]; .took > .budget) then "\n" | halt_error(1) else empty end)
