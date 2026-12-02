const fs = require('node:fs');

const input = process.argv[2];
const output = process.argv[3];

if (!input || !output) {
  throw new Error('Input and output reports are required.');
}

const report = JSON.parse(fs.readFileSync(input, 'utf8'));

if (!Array.isArray(report.site) || report.site.length === 0) {
  throw new Error('Invalid ZAP report.');
}

function numeric(value) {
  const result = String(value ?? '');
  if (!/^\d+$/.test(result)) {
    throw new Error('Invalid numeric report field.');
  }
  return Number(result);
}

const findings = report.site.flatMap(site => {
  if (!Array.isArray(site.alerts)) {
    throw new Error('Invalid ZAP alerts.');
  }

  return site.alerts.map(alert => ({
    ruleId: numeric(alert.pluginid),
    riskCode: numeric(alert.riskcode),
    confidence: numeric(alert.confidence),
    instances: numeric(alert.count),
    cweId: String(alert.cweid) === '-1' ? null : numeric(alert.cweid)
  }));
});

const evidence = {
  commitSha: process.env.GITHUB_SHA || null,
  scanner: 'OWASP ZAP Baseline',
  scope: process.env.SCAN_DEV === 'true' ? 'dev-passive-unauthenticated' : 'isolated-passive-unauthenticated',
  findings
};

fs.writeFileSync(output, JSON.stringify(evidence, null, 2));

console.log('Sanitized ZAP findings: ' + findings.length);