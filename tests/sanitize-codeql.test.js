const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('sanitizes CodeQL SARIF and keeps useful relative metadata for blocked findings', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cib42-sarif-'));
  const file = 'backend/src/modules/auth/auth.routes.js';
  const location = (uri, line = 19) => ({
    physicalLocation: { artifactLocation: { uri }, region: { startLine: line } }
  });
  const result = (locations, details = {}) => ({
    ruleId: 'js/missing-rate-limiting',
    message: { text: 'fake-secret message' },
    locations,
    ...details
  });
  const sarif = {
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'CodeQL', rules: [{
        id: 'js/missing-rate-limiting', properties: { 'security-severity': '7.5' }
      }] } },
      artifacts: [{ location: { uri: file, uriBaseId: '%SRCROOT%' } }],
      results: [
        result([location('file:///D:/work/repo/' + file)], {
          guid: '01234567-89ab-cdef-0123-456789abcdef',
          partialFingerprints: { primaryLocationLineHash: 'abcdef0123456789:1', arbitrary: 'fake-secret' }
        }),
        result([{ physicalLocation: { artifactLocation: { index: 0 }, region: { startLine: 21 } } }]),
        result([location('file:///D:/work/repo-other/fake-secret.js')], {
          correlationGuid: 'token=fake-secret',
          partialFingerprints: { primaryLocationLineHash: 'fake-secret' }
        }),
        result([location('%2e%2e/fake-secret.js')]),
        result([location('https://example.test/fake-secret.js')]),
        result([location('.env.production')]),
        { ruleId: 'js/missing-score' }
      ]
    }]
  };
  const output = path.join(directory, 'sanitized.json');
  try {
    // Test-only directory created with mkdtempSync.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    fs.writeFileSync(path.join(directory, 'input.sarif'), JSON.stringify(sarif));
    const execution = spawnSync(process.execPath, ['scripts/sanitize-codeql.cjs', directory, output], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_WORKSPACE: 'D:/work/repo', GITHUB_SHA: 'b'.repeat(40) }
    });
    expect(execution.status).toBe(1);
    // Reads synthetic evidence from the test directory.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const raw = fs.readFileSync(output, 'utf8');
    expect(raw).not.toMatch(/fake-secret|file:|D:\/|\.env\.production/);
    const { blocked, findingCount, findings } = JSON.parse(raw);
    expect(blocked).toBe(true);
    expect(findingCount).toBe(7);
    expect(findings[0]).toEqual({
      ruleId: 'js/missing-rate-limiting',
      securityScore: 7.5,
      severity: 'high',
      location: { path: file, line: 19 },
      identifiers: {
        guid: '01234567-89ab-cdef-0123-456789abcdef',
        primaryLocationLineHash: 'abcdef0123456789:1'
      }
    });
    expect(findings[1].location).toEqual({ path: file, line: 21 });
    for (const finding of findings.slice(2)) {
      expect(finding).not.toHaveProperty('location');
      expect(finding).not.toHaveProperty('identifiers');
    }
    expect(findings[6]).toMatchObject({ severity: 'unknown', securityScore: null });

    // A malformed input must not expose parser snippets or runner paths in CI logs.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    fs.writeFileSync(path.join(directory, 'input.sarif'), 'fake-secret');
    const invalid = spawnSync(process.execPath, ['scripts/sanitize-codeql.cjs', directory, output], {
      encoding: 'utf8'
    });
    expect(invalid.status).toBe(1);
    expect(invalid.stderr.trim()).toBe('CodeQL evidence could not be sanitized.');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
