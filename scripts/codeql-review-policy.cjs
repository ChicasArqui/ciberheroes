const { createHash, createPublicKey, verify } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { safeFindingDetails } = require('./codeql-finding-details.cjs');

const registryPath = '.github/codeql/reviews.json';
const repositoryRoot = path.resolve(__dirname, '..');
const login = /^[a-z0-9-]{1,39}$/i;
const fingerprint = /^[0-9a-f]{16,128}(?::[0-9]{1,10})?$/i;
const sha256 = /^[0-9a-f]{64}$/;

function git(args) {
  return execFileSync('git', args, { cwd: repositoryRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

function candidateDigest(expectedSha) {
  const head = git(['rev-parse', 'HEAD']).trim();
  if (head !== expectedSha) throw new Error('Candidate SHA mismatch');
  const tree = git(['ls-tree', '-r', '-z', 'HEAD']).split('\0');
  const contents = tree.filter(entry => entry.slice(entry.indexOf('\t') + 1) !== registryPath);
  return createHash('sha256').update(contents.join('\0')).digest('hex');
}

function findingKey(finding) {
  const details = safeFindingDetails(finding);
  const file = details.location?.path;
  const line = details.location?.line;
  const hash = details.identifiers?.primaryLocationLineHash;
  if (!file || !line || !hash || typeof finding.ruleId !== 'string') return undefined;
  return JSON.stringify([finding.ruleId, file, line, hash]);
}

function approvalPayload(record, repository) {
  return Buffer.from(JSON.stringify([
    'cib42-codeql-review-v1', repository, record.alert, record.ruleId,
    record.location.path, record.location.line, record.fingerprint,
    record.subjectDigest, record.severity, record.securityScore, record.justification,
    record.evidence, record.responsible, record.reviewer, record.reviewedAt, record.status
  ]));
}

function validEvidence(url, repository) {
  if (typeof url !== 'string') return false;
  const prefix = 'https://github.com/' + repository + '/';
  if (!url.startsWith(prefix)) return false;
  return /^(?:actions\/runs\/\d+(?:\/(?:job|artifacts|attempts)\/\d+)?|pull\/\d+#pullrequestreview-\d+)$/
    .test(url.slice(prefix.length));
}

function verifyReview(record, finding, context) {
  if (record.status !== 'APPROVED' ||
      !Number.isSafeInteger(record.alert) || record.alert < 1 ||
      !sha256.test(context.subjectDigest || '') || record.subjectDigest !== context.subjectDigest ||
      !['high', 'critical'].includes(finding.severity) || record.severity !== finding.severity ||
      !Number.isFinite(finding.securityScore) || finding.securityScore < 7 || finding.securityScore > 10 ||
      (finding.securityScore >= 9) !== (finding.severity === 'critical') ||
      record.securityScore !== finding.securityScore ||
      typeof record.justification !== 'string' || !record.justification.trim() ||
      !Array.isArray(record.evidence) || !record.evidence.length ||
      !record.evidence.every(url => validEvidence(url, context.repository)) ||
      typeof record.reviewedAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(record.reviewedAt) ||
      !Number.isFinite(Date.parse(record.reviewedAt)) ||
      new Date(record.reviewedAt).toISOString() !== record.reviewedAt ||
      Date.parse(record.reviewedAt) > Date.now() ||
      typeof record.responsible !== 'string' || !login.test(record.responsible) ||
      typeof record.reviewer !== 'string' || !login.test(record.reviewer) ||
      !Array.isArray(context.authors) || !context.authors.length) return false;

  const reviewer = record.reviewer.toLowerCase();
  if (reviewer === record.responsible.toLowerCase() ||
      context.authors.some(author => !login.test(author) || author.toLowerCase() === reviewer)) return false;

  const key = context.keys?.[reviewer];
  if (typeof key !== 'string' || typeof record.signature !== 'string' ||
      !/^[A-Za-z0-9+/]{59}=$/.test(key) ||
      !/^[A-Za-z0-9+/]{86}==$/.test(record.signature)) return false;

  try {
    const publicKey = createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
    return publicKey.asymmetricKeyType === 'ed25519' &&
      verify(null, approvalPayload(record, context.repository), publicKey, Buffer.from(record.signature, 'base64'));
  } catch {
    return false;
  }
}

function reviewDecisions(findings, context) {
  const keys = findings.map(findingKey);
  const byKey = new Map();
  for (const record of context.reviews) {
    if (!record || typeof record.fingerprint !== 'string' || !fingerprint.test(record.fingerprint)) continue;
    const key = findingKey({
      ...record,
      identifiers: { primaryLocationLineHash: record.fingerprint }
    });
    if (key) byKey.set(key, [...(byKey.get(key) || []), record]);
  }
  return findings.map((finding, index) => {
    const key = keys[index];
    const records = byKey.get(key);
    if (!key || records?.length !== 1 || keys.indexOf(key) !== keys.lastIndexOf(key)) return null;
    const [record] = records;
    if (!verifyReview(record, finding, context)) return null;
    return { alert: record.alert, reviewer: record.reviewer, reviewedAt: record.reviewedAt };
  });
}

function loadReviewContext() {
  const registry = JSON.parse(fs.readFileSync(path.join(repositoryRoot, registryPath), 'utf8'));
  if (registry.version !== 1 || !Array.isArray(registry.reviews)) throw new Error('Invalid review registry');
  const context = { reviews: registry.reviews };
  const { CODEQL_REVIEW_TRUSTED_KEYS, CODEQL_CANDIDATE_AUTHOR, GITHUB_ACTOR, GITHUB_REPOSITORY,
    GITHUB_SHA, GITHUB_TRIGGERING_ACTOR } = process.env;
  if (!CODEQL_CANDIDATE_AUTHOR || !GITHUB_ACTOR ||
      !/^[\w.-]+\/[\w.-]+$/.test(GITHUB_REPOSITORY || '') || !/^[a-f0-9]{40}$/.test(GITHUB_SHA || '')) {
    return context;
  }
  const keys = CODEQL_REVIEW_TRUSTED_KEYS ? JSON.parse(CODEQL_REVIEW_TRUSTED_KEYS) : {};
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) throw new Error('Invalid trusted keys');
  return {
    ...context,
    keys,
    repository: GITHUB_REPOSITORY,
    authors: [CODEQL_CANDIDATE_AUTHOR, GITHUB_ACTOR, GITHUB_TRIGGERING_ACTOR].filter(Boolean),
    subjectDigest: candidateDigest(GITHUB_SHA)
  };
}

if (require.main === module) {
  try {
    console.log(candidateDigest(git(['rev-parse', 'HEAD']).trim()));
  } catch {
    console.error('Could not identify the CodeQL review candidate.');
    process.exitCode = 1;
  }
}

module.exports = { approvalPayload, loadReviewContext, reviewDecisions };
