const fs = require('node:fs');
const path = require('node:path');
const { safeFindingDetails } = require('./codeql-finding-details.cjs');
const { loadReviewContext, reviewDecisions } = require('./codeql-review-policy.cjs');

const input = process.argv[2];
const output = process.argv[3];

const sha = process.env.GITHUB_SHA;
const repository = process.env.GITHUB_REPOSITORY;
const runId = process.env.GITHUB_RUN_ID;
const attempt = process.env.GITHUB_RUN_ATTEMPT;

if (
  !input || !output ||
  !/^[a-f0-9]{40}$/i.test(sha || '') ||
  !/^[\w.-]+\/[\w.-]+$/.test(repository || '') ||
  !/^\d+$/.test(runId || '') ||
  !/^\d+$/.test(attempt || '')
) {
  throw new Error('Invalid evidence manifest configuration.');
}

const runUrl =
  'https://github.com/' + repository +
  '/actions/runs/' + runId +
  '/attempts/' + attempt;

const reportUrl = runUrl;
const checks = [];
const findings = [];

let blocked = false;

function addCheck(name, status, reason) {
  checks.push({
    name,
    status,
    reportUrl,
    ...(reason ? { reason } : {})
  });

  if (status === 'FAIL' || status === 'MISSING') {
    blocked = true;
  }
}

function readEvidence(name, artifact, filename, evaluate) {
  try {
    const file = path.join(
      input,
      artifact + '-' + sha + '-' + runId + '-' + attempt,
      filename
    );

    const report = JSON.parse(fs.readFileSync(file, 'utf8'));

    if (report.commitSha !== sha) {
      throw new Error('Evidence SHA mismatch.');
    }

    evaluate(report);
  } catch {
    addCheck(name, 'MISSING', 'Evidence unavailable or invalid.');
  }
}

function addFinding(check, reference, impact, decision, details = {}) {
  findings.push({
    check,
    reference: String(reference),
    impact,
    decision,
    evidenceUrl: reportUrl,
    ...details
  });
}

readEvidence(
  'CodeQL SAST',
  'sast-codeql',
  'codeql-sanitized.json',
  report => {
    if (!Array.isArray(report.findings) ||
        typeof report.blocked !== 'boolean') {
      throw new Error('Invalid SAST evidence.');
    }

    let blockingFindings = report.blocked;
    const context = loadReviewContext();
    const reviews = reviewDecisions(report.findings, context);
    for (const [index, finding] of report.findings.entries()) {
      const review = report.reviewSubjectDigest === context.subjectDigest ? reviews[index] : null;
      const severity = ['low', 'medium', 'high', 'critical', 'unknown'].includes(finding.severity)
        ? finding.severity : 'unknown';
      const blocking = ['high', 'critical', 'unknown'].includes(severity) && !review;
      const ruleId = typeof finding.ruleId === 'string' && /^[a-zA-Z0-9_./-]+$/.test(finding.ruleId)
        ? finding.ruleId : 'unknown';
      blockingFindings ||= blocking || ruleId === 'unknown';
      addFinding(
        'CodeQL SAST',
        ruleId,
        ruleId === 'unknown' ? 'unknown' : severity,
        blocking || ruleId === 'unknown' ? 'BLOCK' : review ? 'APPROVED_EXCEPTION' : 'REVIEW_REQUIRED',
        { ...safeFindingDetails(finding), ...(review ? { review } : {}) }
      );
    }
    addCheck('CodeQL SAST', blockingFindings ? 'FAIL' : 'PASS');
  }
);

readEvidence(
  'OWASP ZAP',
  'dast-zap-isolated',
  'zap-sanitized.json',
  report => {
    if (!Array.isArray(report.findings)) {
      throw new Error('Invalid DAST evidence.');
    }

    const high = report.findings.some(f => f.riskCode >= 3);

    addCheck(
      'OWASP ZAP',
      high || process.env.DAST_RESULT !== 'success'
        ? 'FAIL' : 'PASS'
    );

    for (const finding of report.findings) {
      const impact = ['info', 'low', 'medium', 'high'][finding.riskCode]
        || 'unknown';

      addFinding(
        'OWASP ZAP',
        finding.ruleId,
        impact,
        finding.riskCode >= 3 ? 'BLOCK' : 'REVIEW_REQUIRED'
      );
    }
  }
);

for (const project of ['root', 'backend', 'frontend']) {
  for (const scope of ['production', 'complete']) {
    const name = 'Dependencies ' + project + ' ' + scope;

    readEvidence(
      name,
      'dependencies',
      project + '-' + scope + '.json',
      report => {
        if (!report.counts || !Array.isArray(report.findings)) {
          throw new Error('Invalid dependency evidence.');
        }

        const blocking =
          report.counts.high > 0 ||
          report.counts.critical > 0;

        addCheck(name, blocking ? 'FAIL' : 'PASS');

        for (const finding of report.findings) {
          addFinding(
            name,
            finding.package,
            finding.severity,
            ['high', 'critical'].includes(finding.severity)
              ? 'BLOCK' : 'REVIEW_REQUIRED'
          );
        }
      }
    );
  }
}

for (const runner of ['jest', 'vitest']) {
  readEvidence(
    runner,
    'tests-coverage',
    runner + '.json',
    report => {
      addCheck(
        runner,
        report.success === true &&
        report.failed === 0 &&
        report.passed > 0
          ? 'PASS' : 'FAIL'
      );
    }
  );
}

readEvidence(
  'Coverage',
  'tests-coverage',
  'coverage.json',
  report => {
    const metrics = ['statements', 'branches', 'functions', 'lines'];

    const passed = metrics.every(metric =>
      typeof report.coverage?.[metric] === 'number' &&
      report.coverage[metric] >= 85 &&
      report.coverage[metric] <= 100
    );

    addCheck('Coverage', passed ? 'PASS' : 'FAIL');
  }
);

readEvidence(
  'Docker smoke',
  'smoke-docker',
  'docker.json',
  report => {
    addCheck('Docker smoke', report.status === 'PASS' ? 'PASS' : 'FAIL');
  }
);

const devRequired =
  process.env.GITHUB_REF === 'refs/heads/main' &&
  ['push', 'workflow_dispatch'].includes(
    process.env.GITHUB_EVENT_NAME
  );

if (process.env.DEV_RESULT === 'skipped' && devRequired) {
  addCheck(
    'Development smoke',
    'FAIL',
    'Required development smoke was skipped.'
  );
} else if (process.env.DEV_RESULT === 'skipped') {
  addCheck(
    'Development smoke',
    'SKIPPED',
    'Development deployment is not applicable to this run.'
  );
} else {
  readEvidence(
    'Development smoke',
    'smoke-dev',
    'development.json',
    report => {
      addCheck(
        'Development smoke',
        report.status === 'PASS' ? 'PASS' : 'FAIL'
      );
    }
  );
}

for (const [name, result] of [
  ['SAST workflow', process.env.SAST_RESULT],
  ['DAST workflow', process.env.DAST_RESULT],
  ['Test and build workflow', process.env.TEST_RESULT]
]) {
  addCheck(name, result === 'success' ? 'PASS' : 'FAIL');
}

if (!['success', 'skipped'].includes(process.env.DEV_RESULT)) {
  addCheck('Development workflow', 'FAIL');
}

fs.mkdirSync(output, { recursive: true });

fs.writeFileSync(
  path.join(output, 'manifest.json'),
  JSON.stringify({
    commitSha: sha,
    runUrl,
    runAttempt: Number(attempt),
    status: blocked ? 'FAIL' : 'PASS',
    checks
  }, null, 2)
);

fs.writeFileSync(
  path.join(output, 'findings.json'),
  JSON.stringify({
    commitSha: sha,
    runUrl,
    findings
  }, null, 2)
);

console.log('Evidence checks: ' + checks.length);
console.log('Security findings: ' + findings.length);

if (blocked) {
  process.exitCode = 1;
}