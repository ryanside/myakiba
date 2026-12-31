# Fails when a CI job took longer than its budget. Input: the jobs of one run, as GitHub's API lists them.
# $budgets: seconds per job name, without a shard's number. $repeat: the step whose time depends on the PR.
def seconds: (.completed_at | fromdate) - (.started_at | fromdate);
def name_without_shard: .name | sub(" [0-9]+$"; "");

[.[].jobs[]] as $jobs
| [
    $jobs[]
    | select(.conclusion == "success" and (name_without_shard | in($budgets)))
    | [.steps[] | select(.completed_at != null and .conclusion != "skipped")] as $steps
    | {
        name,
        budget: $budgets[name_without_shard],
        took: (seconds - ([$steps[] | select(.name == $repeat) | seconds] | add // 0)),
        slowest: ([$steps[] | select(.name != $repeat)] | sort_by(-seconds) | .[:3] | map("\(.name) \(seconds) s") | join(", "))
      }
  ] as $measured
| ($budgets | keys - [$jobs[] | name_without_shard]) as $missing
| ($measured | sort_by(-.took)[] | "\(if .took > .budget then "FAILED" else "ok    " end) \(.name): \(.took) s of \(.budget) s"),
  ($measured[] | select(.took > .budget)
    | "\n\(.name) took \(.took) s, over its budget of \(.budget) s in scripts/job-times.json. Slowest steps: \(.slowest).\nMake it faster. Raise the budget only when the job has to do more."),
  ($missing[] | "\nNo job is named \(.). Rename or remove it in scripts/job-times.json."),
  (if ($missing | length) > 0 or any($measured[]; .took > .budget) then "\n" | halt_error(1) else empty end)
