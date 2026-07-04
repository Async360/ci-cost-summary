const MS_PER_MINUTE = 60 * 1000;

/**
 * Infers a normalized OS key from a runner label (e.g. a GitHub Actions
 * `runner_name` or one of the job's `labels`). Anything that doesn't
 * clearly match a hosted OS family (including self-hosted runners) comes
 * back as 'unknown', which callers should price at $0 since there is no
 * published per-minute rate for it.
 *
 * @param {string} runnerLabel
 * @returns {'linux'|'windows'|'macos'|'unknown'}
 */
export function inferOs(runnerLabel) {
  const label = String(runnerLabel || '').toLowerCase();

  if (/self-hosted/.test(label)) {
    return 'unknown';
  }
  if (/ubuntu|linux/.test(label)) {
    return 'linux';
  }
  if (/windows|win/.test(label)) {
    return 'windows';
  }
  if (/macos|mac-|darwin/.test(label)) {
    return 'macos';
  }
  return 'unknown';
}

/**
 * Computes billed minutes the way GitHub Actions bills them: any partial
 * minute rounds up to the next whole minute. A duration of exactly 0ms
 * (e.g. a skipped/instantly-cancelled job) bills 0 minutes.
 *
 * @param {number} durationMs
 * @returns {number}
 */
export function billedMinutesFor(durationMs) {
  if (!durationMs || durationMs <= 0) {
    return 0;
  }
  return Math.ceil(durationMs / MS_PER_MINUTE);
}

/**
 * Pure cost calculator. Given a list of job summaries and a rate table,
 * returns a per-job cost breakdown plus a total. Does no I/O of any kind
 * (no network, no filesystem) so it is trivially unit-testable.
 *
 * @param {{name: string, runnerLabel: string, durationMs: (number|null|undefined)}[]} jobs
 * @param {Record<'linux'|'windows'|'macos', number>} rateTable per-minute USD rate keyed by OS
 * @returns {{rows: Array<Object>, total: {billedMinutes: number, cost: number, jobCount: number, inProgressCount: number}}}
 */
export function estimateCost(jobs, rateTable) {
  const rows = (jobs || []).map((job) => {
    const os = inferOs(job.runnerLabel);
    const ratePerMinute = rateTable && typeof rateTable[os] === 'number' ? rateTable[os] : 0;
    const isInProgress = job.durationMs === null || job.durationMs === undefined;

    const billedMinutes = isInProgress ? 0 : billedMinutesFor(job.durationMs);
    const cost = billedMinutes * ratePerMinute;

    return {
      name: job.name,
      runnerLabel: job.runnerLabel,
      os,
      durationMs: isInProgress ? null : job.durationMs,
      billedMinutes,
      ratePerMinute,
      cost,
      status: isInProgress ? 'in_progress' : 'completed',
    };
  });

  const total = rows.reduce(
    (acc, row) => {
      acc.billedMinutes += row.billedMinutes;
      acc.cost += row.cost;
      acc.jobCount += 1;
      if (row.status === 'in_progress') {
        acc.inProgressCount += 1;
      }
      return acc;
    },
    { billedMinutes: 0, cost: 0, jobCount: 0, inProgressCount: 0 }
  );

  return { rows, total };
}
