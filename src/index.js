import * as core from '@actions/core';
import * as github from '@actions/github';
import { fileURLToPath } from 'node:url';
import { estimateCost } from './estimate.js';
import { RATES_USD_PER_MINUTE } from './rates.js';

function formatUsd(amount) {
  return `$${amount.toFixed(4)}`;
}

function formatDuration(ms) {
  if (ms === null || ms === undefined) {
    return 'in progress';
  }
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}

function osLabel(os) {
  switch (os) {
    case 'linux':
      return 'Linux';
    case 'windows':
      return 'Windows';
    case 'macos':
      return 'macOS';
    default:
      return 'Unknown / self-hosted';
  }
}

/**
 * Turns a raw GitHub Actions job object (as returned by the Jobs API) into
 * the plain {name, runnerLabel, durationMs} shape the pure estimator in
 * ./estimate.js expects. This is the only place API-shaped data touches
 * the cost math.
 */
function toEstimatorJob(job) {
  const label =
    job.labels && job.labels.length > 0 ? job.labels.join(',') : job.runner_name || '';

  const durationMs =
    job.completed_at && job.started_at
      ? new Date(job.completed_at).getTime() - new Date(job.started_at).getTime()
      : null;

  return {
    name: job.name,
    runnerLabel: label,
    durationMs,
  };
}

async function run() {
  try {
    const token = core.getInput('github-token', { required: true });
    const octokit = github.getOctokit(token);
    const { context } = github;
    const { owner, repo } = context.repo;
    const runId = context.runId;

    const { data } = await octokit.rest.actions.listJobsForWorkflowRun({
      owner,
      repo,
      run_id: runId,
      per_page: 100,
    });

    const jobs = (data.jobs || []).map(toEstimatorJob);
    const { rows, total } = estimateCost(jobs, RATES_USD_PER_MINUTE);

    const tableRows = rows.map((row) => [
      row.name,
      osLabel(row.os),
      row.status === 'in_progress' ? 'in progress' : formatDuration(row.durationMs),
      row.status === 'in_progress' ? '-' : String(row.billedMinutes),
      row.status === 'in_progress' ? 'pending' : formatUsd(row.cost),
    ]);

    const summary = core.summary
      .addHeading('CI Cost Summary', 2)
      .addRaw(
        "Estimated cost of this workflow run's jobs on hosted GitHub Actions runners, " +
          "based on GitHub's published per-minute rates for **private** repositories. " +
          'If this repository is public, these minutes are actually free to you - see the ' +
          'action README for details.'
      )
      .addEOL()
      .addTable([
        [
          { data: 'Job', header: true },
          { data: 'Runner', header: true },
          { data: 'Duration', header: true },
          { data: 'Billed minutes', header: true },
          { data: 'Estimated cost', header: true },
        ],
        ...tableRows,
        [
          { data: 'Total', header: true },
          { data: '' },
          { data: '' },
          { data: String(total.billedMinutes) },
          { data: formatUsd(total.cost) },
        ],
      ]);

    if (total.inProgressCount > 0) {
      summary.addEOL().addRaw(
        `Note: ${total.inProgressCount} job(s) were still in progress when this summary was ` +
          'generated, so their duration and cost are not final.'
      );
    }

    await summary.write();

    core.setOutput('total-cost-usd', total.cost.toFixed(4));
    core.setOutput('total-billed-minutes', String(total.billedMinutes));
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
  }
}

export { run, toEstimatorJob, formatDuration, formatUsd, osLabel };

const isMainModule = process.argv[1] === fileURLToPath(import.meta.url);
if (isMainModule) {
  run();
}
