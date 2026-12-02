const fs = require('node:fs');
const path = require('node:path');

const input = process.argv[2];
const output = process.argv[3];

if (!input || !output) {
  throw new Error('Input directory and output report are required.');
}

const files = fs.readdirSync(input)
  .filter(file => file.endsWith('.sarif'));

if (files.length === 0) {
  throw new Error('No SARIF reports found.');
}

const findings = [];
let blocked = false;

for (const file of files) {
  const report = JSON.parse(
    fs.readFileSync(path.join(input, file), 'utf8')
  );

  if (
    report.version !== '2.1.0' ||
    !Array.isArray(report.runs) ||
    report.runs.length === 0
  ) {
    throw new Error('Invalid SARIF report.');
  }

  for (const run of report.runs) {
    if (
      run.tool?.driver?.name !== 'CodeQL' ||
      !Array.isArray(run.results)
    ) {
      throw new Error('Invalid CodeQL run.');
    }

    const rules = new Map();

    const components = [
      run.tool.driver,
      ...(run.tool.extensions || [])
    ];

    for (const component of components) {
      for (const rule of component.rules || []) {
        if (rules.has(rule.id)) {
          const previous = rules.get(rule.id);

          if (
            previous.properties?.['security-severity'] !==
            rule.properties?.['security-severity']
          ) {
            throw new Error('Conflicting CodeQL rule metadata.');
          }
        }

        rules.set(rule.id, rule);
      }
    }

    for (const result of run.results) {
      const ruleId = result.ruleId;

      if (
        typeof ruleId !== 'string' ||
        !/^[a-zA-Z0-9_./-]+$/.test(ruleId)
      ) {
        throw new Error('Invalid CodeQL rule identifier.');
      }

      const rule = rules.get(ruleId);
      const rawScore = rule?.properties?.['security-severity'];

      const score = rawScore == null || rawScore === ''
        ? null
        : Number(rawScore);

      const validScore =
        score !== null &&
        Number.isFinite(score) &&
        score >= 0 &&
        score <= 10;

      const severity = !validScore ? 'unknown'
        : score >= 9 ? 'critical'
        : score >= 7 ? 'high'
        : score >= 4 ? 'medium'
        : 'low';

      if (
        severity === 'critical' ||
        severity === 'high' ||
        severity === 'unknown'
      ) {
        blocked = true;
      }

      findings.push({
        ruleId,
        securityScore: validScore ? score : null,
        severity
      });
    }
  }
}

const evidence = {
  commitSha: process.env.GITHUB_SHA || null,
  scanner: 'CodeQL',
  scope: 'static-analysis',
  reportCount: files.length,
  findingCount: findings.length,
  blocked,
  findings
};

fs.writeFileSync(
  output,
  JSON.stringify(evidence, null, 2)
);

console.log('CodeQL findings: ' + findings.length);

if (blocked) {
  console.error('CodeQL findings require security review.');
  process.exitCode = 1;
}