const { generateKeyPairSync, sign } = require('node:crypto');
const { approvalPayload, reviewDecisions } = require('../scripts/codeql-review-policy.cjs');

const repository = 'test/ciberheroes';
const subjectDigest = 'b'.repeat(64);
const fingerprint = 'abcdef0123456789:1';
const finding = {
  ruleId: 'js/missing-rate-limiting',
  location: { path: 'backend/src/modules/auth/auth.routes.js', line: 19 },
  identifiers: { primaryLocationLineHash: fingerprint },
  severity: 'high',
  securityScore: 7.5
};
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const trustedKey = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');

function signed(fields = {}) {
  const record = {
    alert: 1,
    ruleId: finding.ruleId,
    location: finding.location,
    fingerprint,
    subjectDigest,
    severity: 'high',
    securityScore: 7.5,
    justification: 'Synthetic review of route quota.',
    evidence: ['https://github.com/test/ciberheroes/actions/runs/123'],
    responsible: 'test-author',
    reviewer: 'test-reviewer',
    reviewedAt: '2025-01-01T00:00:00.000Z',
    status: 'APPROVED',
    ...fields
  };
  return { ...record, signature: sign(null, approvalPayload(record, repository), privateKey).toString('base64') };
}

function decisions(reviews, findings = [finding], overrides = {}) {
  return reviewDecisions(findings, {
    repository,
    authors: ['test-author'],
    subjectDigest,
    keys: { 'test-reviewer': trustedKey },
    reviews,
    ...overrides
  });
}

test('a pending or rejected review does not exempt a finding even if signed', () => {
  for (const status of ['PENDING_REVIEW', 'REJECTED']) {
    expect(decisions([signed({ status })])).toEqual([null]);
  }
});

test('an independently signed approval exempts only the exact finding', () => {
  expect(decisions([signed()])).toEqual([
    { alert: 1, reviewer: 'test-reviewer', reviewedAt: '2025-01-01T00:00:00.000Z' }
  ]);
});

test.each([
  ['changed fingerprint', { identifiers: { primaryLocationLineHash: 'abcdef0123456789:2' } }],
  ['new rule', { ruleId: 'js/new-rule' }],
  ['changed line', { location: { ...finding.location, line: 20 } }],
  ['changed file', { location: { ...finding.location, path: 'backend/src/app.js' } }],
  ['unknown severity', { severity: 'unknown', securityScore: null }],
  ['changed score', { securityScore: 7.6 }],
  ['missing fingerprint', { identifiers: {} }]
])('blocks a finding with %s', (_label, changes) => {
  expect(decisions([signed()], [{ ...finding, ...changes }])).toEqual([null]);
});

test('a matching approval does not cover new or ambiguous findings', () => {
  const newFinding = { ...finding, identifiers: { primaryLocationLineHash: 'abcdef0123456789:2' } };
  expect(decisions([signed()], [finding, newFinding])).toEqual([expect.any(Object), null]);
  expect(decisions([signed()], [finding, finding])).toEqual([null, null]);
  expect(decisions([signed(), signed()])).toEqual([null]);
});

test.each([
  ['missing evidence', { evidence: [] }],
  ['unrelated evidence', { evidence: ['https://example.test/report'] }],
  ['missing justification', { justification: '' }],
  ['invalid date', { reviewedAt: '2025-02-30T00:00:00.000Z' }],
  ['responsible person self-approval', { responsible: 'TEST-REVIEWER' }]
])('blocks formally signed records with %s', (_label, changes) => {
  expect(decisions([signed(changes)])).toEqual([null]);
});

test.each([
  ['no configured key', { keys: {} }],
  ['different source tree', { subjectDigest: 'c'.repeat(64) }],
  ['candidate author self-approval', { authors: ['TEST-REVIEWER'] }],
  ['missing authenticated author', { authors: [] }],
  ['different repository', { repository: 'other/ciberheroes' }]
])('blocks otherwise valid approval with %s', (_label, context) => {
  expect(decisions([signed()], [finding], context)).toEqual([null]);
});

test('blocks a signature copied from a different review', () => {
  expect(decisions([{ ...signed(), justification: 'Modified after signing.' }])).toEqual([null]);
});
