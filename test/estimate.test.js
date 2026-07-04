import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateCost } from '../src/estimate.js';

// Simple rate table used across tests so a real change to src/rates.js
// doesn't ripple through every assertion here.
const rates = {
  linux: 0.006,
  windows: 0.010,
  macos: 0.062,
};

test('sub-minute duration rounds up to one billed minute', () => {
  const jobs = [
    { name: 'build', runnerLabel: 'ubuntu-latest', durationMs: 1000 }, // 1 second
  ];

  const { rows, total } = estimateCost(jobs, rates);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].billedMinutes, 1);
  assert.equal(rows[0].cost, rates.linux * 1);
  assert.equal(total.billedMinutes, 1);
  assert.ok(Math.abs(total.cost - rates.linux) < 1e-9);
});

test('duration exactly on a minute boundary does not round up an extra minute', () => {
  const jobs = [
    { name: 'build', runnerLabel: 'ubuntu-latest', durationMs: 60000 }, // exactly 1 minute
  ];

  const { rows } = estimateCost(jobs, rates);

  assert.equal(rows[0].billedMinutes, 1);
});

test('one millisecond past a minute boundary rounds up to the next minute', () => {
  const jobs = [
    { name: 'build', runnerLabel: 'ubuntu-latest', durationMs: 60001 },
  ];

  const { rows } = estimateCost(jobs, rates);

  assert.equal(rows[0].billedMinutes, 2);
});

test('mixed runner types in one run are priced with their own rate', () => {
  const jobs = [
    { name: 'build-linux', runnerLabel: 'ubuntu-latest', durationMs: 90 * 1000 }, // 90s -> 2 min
    { name: 'build-windows', runnerLabel: 'windows-latest', durationMs: 60 * 1000 }, // 60s -> 1 min
    { name: 'build-macos', runnerLabel: 'macos-latest', durationMs: 30 * 1000 }, // 30s -> 1 min
  ];

  const { rows, total } = estimateCost(jobs, rates);

  const linuxRow = rows.find((r) => r.name === 'build-linux');
  const windowsRow = rows.find((r) => r.name === 'build-windows');
  const macosRow = rows.find((r) => r.name === 'build-macos');

  assert.equal(linuxRow.os, 'linux');
  assert.equal(linuxRow.billedMinutes, 2);
  assert.ok(Math.abs(linuxRow.cost - rates.linux * 2) < 1e-9);

  assert.equal(windowsRow.os, 'windows');
  assert.equal(windowsRow.billedMinutes, 1);
  assert.ok(Math.abs(windowsRow.cost - rates.windows * 1) < 1e-9);

  assert.equal(macosRow.os, 'macos');
  assert.equal(macosRow.billedMinutes, 1);
  assert.ok(Math.abs(macosRow.cost - rates.macos * 1) < 1e-9);

  const expectedTotalMinutes = 2 + 1 + 1;
  const expectedTotalCost = rates.linux * 2 + rates.windows * 1 + rates.macos * 1;
  assert.equal(total.billedMinutes, expectedTotalMinutes);
  assert.ok(Math.abs(total.cost - expectedTotalCost) < 1e-9);
});

test('zero-duration job bills zero minutes and zero cost', () => {
  const jobs = [
    { name: 'skipped-job', runnerLabel: 'ubuntu-latest', durationMs: 0 },
  ];

  const { rows, total } = estimateCost(jobs, rates);

  assert.equal(rows[0].billedMinutes, 0);
  assert.equal(rows[0].cost, 0);
  assert.equal(total.cost, 0);
  assert.equal(total.billedMinutes, 0);
});

test('a job still in progress (no completed_at / null duration) is handled without throwing', () => {
  const jobs = [
    { name: 'still-running', runnerLabel: 'ubuntu-latest', durationMs: null },
    { name: 'finished', runnerLabel: 'ubuntu-latest', durationMs: 60000 },
  ];

  assert.doesNotThrow(() => estimateCost(jobs, rates));

  const { rows, total } = estimateCost(jobs, rates);
  const inProgressRow = rows.find((r) => r.name === 'still-running');

  assert.equal(inProgressRow.status, 'in_progress');
  assert.equal(inProgressRow.billedMinutes, 0);
  assert.equal(inProgressRow.cost, 0);

  // The in-progress job should not silently poison the total for the
  // job that already finished.
  assert.equal(total.billedMinutes, 1);
  assert.ok(Math.abs(total.cost - rates.linux) < 1e-9);
  assert.equal(total.inProgressCount, 1);
});

test('unrecognized or self-hosted runner labels are priced at zero rather than throwing', () => {
  const jobs = [
    { name: 'custom-runner', runnerLabel: 'self-hosted', durationMs: 5 * 60 * 1000 },
  ];

  const { rows } = estimateCost(jobs, rates);

  assert.equal(rows[0].os, 'unknown');
  assert.equal(rows[0].ratePerMinute, 0);
  assert.equal(rows[0].cost, 0);
});

test('estimateCost is pure: same input always produces the same output, no mutation', () => {
  const jobs = [
    { name: 'build', runnerLabel: 'ubuntu-latest', durationMs: 1000 },
  ];
  const jobsCopy = JSON.parse(JSON.stringify(jobs));

  estimateCost(jobs, rates);

  assert.deepEqual(jobs, jobsCopy);
});

test('empty jobs list returns an empty rows array and a zeroed total', () => {
  const { rows, total } = estimateCost([], rates);

  assert.deepEqual(rows, []);
  assert.equal(total.cost, 0);
  assert.equal(total.billedMinutes, 0);
  assert.equal(total.jobCount, 0);
});
