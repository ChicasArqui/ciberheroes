const { deployProduction } = require('../scripts/deploy-production.cjs');
const { verifyPromotionEvidence } = require('../scripts/verify-promotion.cjs');

const sha = 'a'.repeat(40);
const repository = 'example/ciberheroes';
const names = [
  'CodeQL SAST / Analyze JavaScript and TypeScript',
  'Tests, lint, security and Docker',
  'Deploy to development',
  'Verify development deployment',
  'OWASP ZAP Isolated / Passive scan of CiberHeroes',
  'Consolidate security evidence'
];
const completeRun = {
  id: 42, run_attempt: 2, event: 'push', head_branch: 'main', head_sha: sha,
  status: 'completed', conclusion: 'success'
};

function simulate({ run = completeRun, jobs, apiStatus = 200 } = {}) {
  const evidenceJobs = jobs || names.map(name => ({
    name, head_sha: sha, status: 'completed', conclusion: 'success'
  }));
  const api = jest.fn(async url => {
    if (apiStatus !== 200) return new Response(null, { status: apiStatus });
    return Response.json(url.includes('/attempts/')
      ? { jobs: evidenceJobs, total_count: evidenceJobs.length }
      : { workflow_runs: [run] });
  });
  const readEvidence = () => verifyPromotionEvidence({ sha, repository, token: 'fake-token', request: api });
  const hook = jest.fn();
  const deploy = () => deployProduction({
    sha, hookUrl: 'https://render.example.test/deploy?key=fake', productionUrl: 'https://prod.example.test',
    readMain: async () => sha, readEvidence, request: hook
  });
  return { api, readEvidence, deploy, hook };
}

test('reads the CI workflow for the exact SHA and checks the same run attempt', async () => {
  const { api, readEvidence } = simulate();
  await expect(readEvidence()).resolves.toEqual({ runId: 42, attempt: 2 });
  expect(api.mock.calls[0][0]).toContain('/actions/workflows/ci.yml/runs?event=push&branch=main');
  expect(api.mock.calls[0][0]).toContain('head_sha=' + sha);
  expect(api.mock.calls[1][0]).toContain('/actions/runs/42/attempts/2/jobs');
});

test.each(names.flatMap(name => ['failure', 'cancelled', 'skipped', 'missing'].map(status => [name, status])))(
  '%s with status %s prevents the production hook',
  async (failedJob, conclusion) => {
    const jobs = names.filter(name => conclusion !== 'missing' || name !== failedJob).map(name => ({
      name, head_sha: sha, status: 'completed', conclusion: name === failedJob ? conclusion : 'success'
    }));
    const { deploy, hook } = simulate({ jobs });
    await expect(deploy()).rejects.toThrow('Deployment was not requested');
    expect(hook).not.toHaveBeenCalled();
  }
);

test.each([
  { head_sha: 'b'.repeat(40) },
  { head_branch: 'other' },
  { event: 'pull_request' },
  { conclusion: 'failure' },
  { status: 'in_progress' }
])('rejects a run that does not provide eligible evidence: %j', async overrides => {
  const { deploy, hook } = simulate({ run: { ...completeRun, ...overrides } });
  await expect(deploy()).rejects.toThrow('Deployment was not requested');
  expect(hook).not.toHaveBeenCalled();
});

test('fails closed when GitHub evidence is unavailable', async () => {
  const { deploy, hook } = simulate({ apiStatus: 503 });
  await expect(deploy()).rejects.toThrow('Deployment was not requested');
  expect(hook).not.toHaveBeenCalled();
});
