const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR || 'security-evidence/dependencies'
);

fs.mkdirSync(outputDir, { recursive: true });

const projects = [
  ['root', '.'],
  ['backend', 'backend'],
  ['frontend', 'frontend']
];

let failed = false;

for (const [project, directory] of projects) {
  for (const scope of ['production', 'complete']) {
    const args = ['audit', '--json', '--audit-level=high'];

    if (scope === 'production') {
      args.push('--omit=dev');
    } else {
      args.push('--include=dev');
    }

    const npmCli = process.env.npm_execpath;

    if (!npmCli || !fs.existsSync(npmCli)) {
      throw new Error('Set npm_execpath to the npm CLI for the selected Node.js runtime.');
    }

    const result = spawnSync(process.execPath, [npmCli, ...args], {
      cwd: path.resolve(directory),
      encoding: 'utf8',
      shell: false,
      timeout: 120000,
      maxBuffer: 10 * 1024 * 1024
    });

    const name = `${project}-${scope}`;

    try {
      if (result.error || result.signal) {
        throw new Error('Audit execution failed');
      }

      const report = JSON.parse(result.stdout);
      const counts = report.metadata?.vulnerabilities;

      if (
        report.error ||
        !counts ||
        !['info', 'low', 'moderate', 'high', 'critical', 'total']
          .every(key => Number.isInteger(counts[key]) && counts[key] >= 0)
      ) {
        throw new Error('Invalid audit report');
      }

      const findings = Object.values(report.vulnerabilities || {})
        .map(item => ({
          package: item.name,
          severity: item.severity,
          range: item.range,
          advisories: (item.via || [])
            .filter(entry => typeof entry === 'object' && entry !== null)
            .map(entry => ({
              reference: String(entry.source),
              severity: entry.severity,
              range: entry.range
            }))
        }));

      const evidence = {
        commitSha: process.env.GITHUB_SHA || null,
        project,
        scope,
        counts,
        findings
      };

      fs.writeFileSync(
        path.join(outputDir, `${name}.json`),
        JSON.stringify(evidence, null, 2)
      );

      console.log(
        `${name}: ${counts.total} vulnerabilities; ` +
        `${counts.high} high; ${counts.critical} critical`
      );

      if (result.status !== 0 || counts.high > 0 || counts.critical > 0) {
        failed = true;
      }
    } catch {
      console.error(`${name}: audit could not be validated`);
      failed = true;
    }
  }
}

if (failed) {
  process.exitCode = 1;
}