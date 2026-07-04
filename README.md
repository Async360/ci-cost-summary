# CI Cost Summary

A GitHub Action that posts a per-job cost estimate for the current workflow
run straight into the job summary — no SaaS signup, no external service, no
data leaving your workflow. It reads this run's job list from GitHub's own
REST API, multiplies each job's billed minutes by GitHub's own published
per-minute runner rates, and writes a markdown table to
`$GITHUB_STEP_SUMMARY`.

Every other tool in this space wants you to install an app, forward your CI
data to a third-party dashboard, and pay a subscription to look at numbers
GitHub already publishes for free. This one is a single action step.

## What it does

1. Calls `GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs` for the
   current run.
2. For each job, figures out which runner OS it used (Linux, Windows, or
   macOS) from the job's labels/runner name, and computes its duration from
   `started_at` / `completed_at`.
3. Rounds each job's duration up to the next whole minute — this is how
   GitHub itself bills Actions minutes, partial minutes always round up.
4. Looks up the per-minute rate for that OS (see [`src/rates.js`](src/rates.js))
   and multiplies it out.
5. Writes a table to the job summary, one row per job, plus a total row.

## Example output

This is what shows up in the "Summary" page of a workflow run:

## CI Cost Summary

Estimated cost of this workflow run's jobs on hosted GitHub Actions runners, based on GitHub's published per-minute rates for **private** repositories. If this repository is public, these minutes are actually free to you — see the caveat below.

| Job | Runner | Duration | Billed minutes | Estimated cost |
| --- | --- | --- | --- | --- |
| build | Linux | 3m 42s | 4 | $0.0240 |
| test (windows) | Windows | 5m 10s | 6 | $0.0600 |
| test (macos) | macOS | 2m 5s | 3 | $0.1860 |
| **Total** | | | **13** | **$0.2700** |

## Usage

Add it as a step near the end of a job, or as a final job that depends on
the ones you want measured:

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test

  cost-summary:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: Async360/ci-cost-summary@v1
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

The action needs `actions: read` permission (or the default token, which
already has it for the current repository) to list this run's jobs:

```yaml
permissions:
  actions: read
```

### Inputs

| Name | Required | Default | Description |
| --- | --- | --- | --- |
| `github-token` | no | `${{ github.token }}` | Token used to read this run's job list. |

### Outputs

| Name | Description |
| --- | --- |
| `total-cost-usd` | Total estimated cost of the run, as a string, e.g. `"0.2700"`. |
| `total-billed-minutes` | Total billed minutes across all jobs in the run. |

## The rate model, and its honest limits

The numbers in [`src/rates.js`](src/rates.js) are GitHub's own published
per-minute rates for **private repository** hosted runners, taken directly
from GitHub's billing documentation. They are cited with the exact source
URL and the date they were last checked, right in that file.

A few things worth knowing before you trust the dollar figure:

- **Public repositories get Actions minutes for free**, full stop — this
  action's dollar output on a public repo is a hypothetical ("what this
  would cost if it were private"), not a real charge. This repository's own
  CI, for example, costs nothing to run, even though its summary will show
  a nonzero estimate.
- **Self-hosted runners have no GitHub-billed per-minute cost.** Jobs that
  run on a self-hosted or otherwise unrecognized runner label are priced at
  $0 in the summary (with the runner column shown as "Unknown / self-hosted")
  rather than silently guessed at.
- **Rates change.** GitHub cut hosted-runner prices as of January 1, 2026.
  If GitHub changes them again, this action's numbers will be stale until
  someone updates them — see below.
- This only accounts for the standard 2-core (Linux/Windows) and 3-or-4-core
  (macOS) runner tiers. Larger runners (xlarge, 8-core, etc.) bill at higher
  rates that aren't modeled here.

### Updating the rate table

When GitHub changes its published Actions pricing:

1. Check the current numbers at
   https://docs.github.com/en/billing/reference/actions-runner-pricing
2. Update the values in [`src/rates.js`](src/rates.js), and update the
   "Verified" date and source comment at the top of that file.
3. Run `npm test` to make sure nothing else assumed the old numbers.
4. Rebuild the bundle (`npm run build`) and commit the updated `dist/`
   alongside the source change — CI will fail the build-drift check if you
   forget this.

## Development

```bash
npm ci
npm test            # runs the unit tests (node --test)
npm run build        # bundles src/index.js -> dist/index.js
npm run verify-dist   # rebuilds and fails if dist/ doesn't match the committed version
```

The cost math lives entirely in [`src/estimate.js`](src/estimate.js) as a
pure function — `estimateCost(jobs, rateTable) -> {rows, total}` — with no
network or filesystem access, so it's fully covered by the unit tests in
[`test/estimate.test.js`](test/estimate.test.js) without ever touching the
GitHub API.

`dist/index.js` is a committed, bundled build (via `esbuild`) of
`src/index.js` plus its dependencies, since GitHub Actions runs a JS action
directly without an `npm install` step. If you change anything under
`src/`, rebuild and commit `dist/` — CI checks that the two stay in sync.

## License

MIT © 2026 Async360. See [LICENSE](LICENSE).
