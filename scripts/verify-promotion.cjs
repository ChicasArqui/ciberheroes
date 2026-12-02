const REQUIRED_JOBS = [
  'CodeQL SAST / Analyze JavaScript and TypeScript',
  'Tests, lint, security and Docker',
  'Deploy to development',
  'Verify development deployment',
  'OWASP ZAP Isolated / Passive scan of CiberHeroes',
  'Consolidate security evidence'
];

async function verifyPromotionEvidence({
  sha, repository, token, request = fetch
}) {
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repository) || !/^[a-f0-9]{40}$/.test(sha)) {
    throw new Error('Missing workflow evidence configuration.');
  }

  const api = 'https://api.github.com/repos/' + repository;
  async function get(path) {
    const response = await request(api + path, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('GitHub evidence request failed.');
    return response.json();
  }

  const { workflow_runs: runs } = await get(
    '/actions/workflows/ci.yml/runs?event=push&branch=main&per_page=1&head_sha=' + sha
  );
  const run = runs?.[0];
  if (!run || run.event !== 'push' || run.head_branch !== 'main' ||
      run.head_sha !== sha || run.status !== 'completed' || run.conclusion !== 'success' ||
      !Number.isSafeInteger(run.id) || run.id < 1 ||
      !Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1) {
    throw new Error('No successful main push pipeline found for the validated SHA.');
  }

  const { jobs, total_count: total } = await get(
    '/actions/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100'
  );
  if (!Array.isArray(jobs) || jobs.length !== total ||
      !REQUIRED_JOBS.every(name => {
        const matching = jobs.filter(job => job.name === name);
        const job = matching[0];
        return matching.length === 1 && job.head_sha === sha &&
          job.status === 'completed' && job.conclusion === 'success';
      })) {
    throw new Error('The same workflow attempt must pass SAST, CI, Dev deploy, smoke test, DAST and evidence consolidation.');
  }

  return { runId: run.id, attempt: run.run_attempt };
}

module.exports = { verifyPromotionEvidence };
