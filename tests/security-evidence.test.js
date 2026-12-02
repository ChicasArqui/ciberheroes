const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const sha = 'a'.repeat(40);
let directory;
let input;
let output;

function write(artifact, filename, data) {
  const folder = path.join(input, `${artifact}-${sha}-42-1`);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(
    path.join(folder, filename),
    JSON.stringify({ commitSha: sha, ...data })
  );
}

function run(overrides = {}) {
  return spawnSync(
    process.execPath,
    ['scripts/build-evidence-manifest.cjs', input, output],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_SHA: sha,
        GITHUB_REPOSITORY: 'test/ciberheroes',
        GITHUB_RUN_ID: '42',
        GITHUB_RUN_ATTEMPT: '1',
        GITHUB_REF: 'refs/heads/feature/test',
        GITHUB_EVENT_NAME: 'push',
        SAST_RESULT: 'success',
        DAST_RESULT: 'success',
        TEST_RESULT: 'success',
        DEV_RESULT: 'skipped',
        ...overrides
      }
    }
  );
}

function manifest() {
  return JSON.parse(
    fs.readFileSync(path.join(output, 'manifest.json'), 'utf8')
  );
}

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cib42-'));
  input = path.join(directory, 'input');
  output = path.join(directory, 'output');

  write('sast-codeql', 'codeql-sanitized.json', {
    blocked: false,
    findings: []
  });

  write('dast-zap-isolated', 'zap-sanitized.json', {
    findings: []
  });

  for (const project of ['root', 'backend', 'frontend']) {
    for (const scope of ['production', 'complete']) {
      write('dependencies', `${project}-${scope}.json`, {
        counts: {
          info: 0, low: 0, moderate: 0,
          high: 0, critical: 0, total: 0
        },
        findings: []
      });
    }
  }

  for (const runner of ['jest', 'vitest']) {
    write('tests-coverage', `${runner}.json`, {
      runner,
      total: 10,
      passed: 10,
      failed: 0,
      skipped: 0,
      success: true
    });
  }

  write('tests-coverage', 'coverage.json', {
    coverage: {
      statements: 90,
      branches: 90,
      functions: 90,
      lines: 90
    }
  });

  write('smoke-docker', 'docker.json', {
    status: 'PASS'
  });
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

test('accepts complete feature branch evidence', () => {
  expect(run().status).toBe(0);
  expect(manifest().status).toBe('PASS');
  expect(manifest().checks).toContainEqual(
    expect.objectContaining({
      name: 'Development smoke',
      status: 'SKIPPED'
    })
  );
});

test('rejects evidence from another SHA', () => {
  write('smoke-docker', 'docker.json', {
    commitSha: 'b'.repeat(40),
    status: 'PASS'
  });

  expect(run().status).toBe(1);
  expect(manifest().status).toBe('FAIL');
});

test('rejects missing evidence', () => {
  fs.rmSync(
    path.join(input, `sast-codeql-${sha}-42-1`),
    { recursive: true }
  );

  expect(run().status).toBe(1);
});

test('rejects blocking CodeQL findings', () => {
  write('sast-codeql', 'codeql-sanitized.json', {
    blocked: true,
    findings: [{ ruleId: 'js/test', severity: 'high' }]
  });

  expect(run().status).toBe(1);
});

test('rejects high risk ZAP findings', () => {
  write('dast-zap-isolated', 'zap-sanitized.json', {
    findings: [{ ruleId: 10001, riskCode: 3 }]
  });

  expect(run().status).toBe(1);
});

test('rejects critical dependency findings', () => {
  write('dependencies', 'root-production.json', {
    counts: { high: 0, critical: 1 },
    findings: [{ package: 'test-package', severity: 'critical' }]
  });

  expect(run().status).toBe(1);
});

test('rejects coverage below 85 percent', () => {
  write('tests-coverage', 'coverage.json', {
    coverage: {
      statements: 90,
      branches: 84,
      functions: 90,
      lines: 90
    }
  });

  expect(run().status).toBe(1);
});

test('rejects failed Docker smoke', () => {
  write('smoke-docker', 'docker.json', {
    status: 'FAIL'
  });

  expect(run().status).toBe(1);
});

test('rejects skipped development smoke on main', () => {
  expect(run({
    GITHUB_REF: 'refs/heads/main'
  }).status).toBe(1);
});

test('accepts successful development smoke on main', () => {
  write('smoke-dev', 'development.json', {
    status: 'PASS'
  });

  expect(run({
    GITHUB_REF: 'refs/heads/main',
    DEV_RESULT: 'success'
  }).status).toBe(0);
});

test('rejects failed scanner even with clean findings', () => {
  expect(run({ DAST_RESULT: 'failure' }).status).toBe(1);
});