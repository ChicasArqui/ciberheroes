const fs = require('node:fs');
const path = require('node:path');

const input = process.argv[2];
const output = process.argv[3];

if (!input || !output) {
  throw new Error('Evidence directories are required.');
}

function read(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function count(value) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error('Invalid test count.');
  }
  return value;
}

fs.mkdirSync(output, { recursive: true });

let failed = false;

for (const runner of ['jest', 'vitest']) {
  try {
    const report = read(path.join(input, runner + '-raw.json'));

    const evidence = {
      commitSha: process.env.GITHUB_SHA || null,
      runner,
      total: count(report.numTotalTests),
      passed: count(report.numPassedTests),
      failed: count(report.numFailedTests),
      skipped: count(report.numPendingTests),
      success: report.success === true
    };

    if (
      evidence.total === 0 ||
      evidence.passed === 0 ||
      evidence.total !== evidence.passed + evidence.failed + evidence.skipped ||
      evidence.failed > 0 ||
      !evidence.success
    ) {
      failed = true;
    }

    fs.writeFileSync(
      path.join(output, runner + '.json'),
      JSON.stringify(evidence, null, 2)
    );

    console.log(runner + ': ' + evidence.passed + ' tests passed');
  } catch {
    failed = true;
    console.error(runner + ': invalid or missing test evidence');
  }
}

try {
  const report = read(path.join(input, 'coverage-summary.json'));

  const coverage = Object.fromEntries(
    ['statements', 'branches', 'functions', 'lines'].map(metric => {
      const value = report.total?.[metric]?.pct;

      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 100
      ) {
        throw new Error('Invalid coverage metric.');
      }

      if (value < 85) {
        failed = true;
      }

      return [metric, value];
    })
  );

  fs.writeFileSync(
    path.join(output, 'coverage.json'),
    JSON.stringify({
      commitSha: process.env.GITHUB_SHA || null,
      threshold: 85,
      coverage,
      passed: Object.values(coverage).every(value => value >= 85)
    }, null, 2)
  );

  console.log('Coverage evidence generated.');
} catch {
  failed = true;
  console.error('Invalid or missing coverage evidence.');
}

if (failed) {
  process.exitCode = 1;
}