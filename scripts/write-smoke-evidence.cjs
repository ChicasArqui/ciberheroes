const fs = require('node:fs');
const path = require('node:path');

const output = process.argv[2];
const scope = process.argv[3];
const outcome = process.argv[4];
const sha = process.env.GITHUB_SHA;

if (!output || !['docker', 'development'].includes(scope)) {
  throw new Error('Invalid smoke evidence configuration.');
}

if (!/^[a-f0-9]{40}$/i.test(sha || '')) {
  throw new Error('Invalid candidate SHA.');
}

const statuses = new Map([
  ['success', 'PASS'],
  ['failure', 'FAIL'],
  ['skipped', 'SKIPPED'],
  ['cancelled', 'CANCELLED']
]);

if (!statuses.has(outcome)) {
  throw new Error('Invalid smoke outcome.');
}

const evidence = {
  commitSha: sha,
  scope,
  status: statuses.get(outcome),
  checks: [
    'React application',
    'JavaScript assets',
    'CSS assets',
    'Application health',
    'MongoDB connection',
    'Candidate commit SHA',
    'Five protected routes',
    ...(scope === 'docker' ? ['Authenticated guardian fixture and revocation'] : [])
  ].map(name => ({
    name,
    status: outcome === 'success' ? 'PASS' : 'UNVERIFIED'
  }))
};

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(evidence, null, 2));

console.log('Smoke evidence: ' + scope + ' ' + evidence.status);