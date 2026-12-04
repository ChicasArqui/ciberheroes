const { setTimeout: sleep } = require('node:timers/promises');
const { getOriginMain, httpsUrl } = require('./render-deployment.cjs');
const { verify, verifyHealth } = require('./verify-deployment.cjs');

async function requireCurrentMain(sha, readMain) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('A full Git SHA is required.');
  let current;
  try {
    current = await readMain();
  } catch {
    throw new Error('Could not verify the current origin/main.');
  }
  if (current !== sha) {
    throw new Error('This run was superseded by a newer main commit.');
  }
}

async function triggerDevelopment({ sha, hookUrl, readMain = getOriginMain, request = fetch }) {
  const hook = httpsUrl(hookUrl, 'RENDER_DEV_HOOK');
  hook.searchParams.set('ref', sha);
  await requireCurrentMain(sha, readMain);

  let response;
  try {
    response = await request(hook, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000)
    });
  } catch {
    throw new Error('Render Dev hook request failed or timed out. Check Render before retrying.');
  }
  if (response.body) await response.body.cancel().catch(() => {});
  if (response.status !== 200 && response.status !== 202) {
    throw new Error('Render Dev hook returned HTTP ' + response.status + '.');
  }
  console.log('Render Dev accepted SHA ' + sha + ' (HTTP ' + response.status + ').');
}

async function verifyDevelopment({
  sha, devUrl, readMain = getOriginMain, request = fetch,
  verificationMs = 10 * 60 * 1000, retryMs = 10000, once = false
}) {
  const target = httpsUrl(devUrl, 'DEV_URL');
  if (target.pathname !== '/' || target.search) throw new Error('DEV_URL must be the application origin.');

  const deadline = AbortSignal.timeout(verificationMs);
  const boundedRequest = (url, options) => request(url, {
    ...options,
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([options.signal, deadline])
  });
  const checks = { requireDatabase: true, requireLearningCatalog: true, expectedCommit: sha, request: boundedRequest };

  while (!deadline.aborted) {
    // GitHub's concurrency group excludes other main pipelines, not external Render deploys.
    await requireCurrentMain(sha, readMain);
    if (deadline.aborted) break;
    try {
      if (!once) await verifyHealth(target, checks);
      await verify(target, checks);
    } catch {
      if (once) throw new Error('Render Dev did not pass the smoke test for the expected SHA.');
      if (!deadline.aborted) {
        console.log('Render Dev is not ready at the expected SHA. Waiting.');
        await sleep(retryMs, undefined, { signal: deadline }).catch(() => {});
      }
      continue;
    }
    await requireCurrentMain(sha, readMain);
    if (!deadline.aborted) return;
  }

  throw new Error('Timed out waiting for React, API, MongoDB and the expected SHA in Render Dev.');
}

if (require.main === module) {
  const mode = process.argv[2];
  const sha = process.env.GITHUB_SHA;
  const run = mode === 'trigger'
    ? triggerDevelopment({ sha, hookUrl: process.env.RENDER_DEV_HOOK })
    : mode === 'wait' || mode === 'check'
      ? verifyDevelopment({ sha, devUrl: process.env.DEV_URL, once: mode === 'check' })
      : Promise.reject(new Error('Expected trigger, wait or check.'));
  run.catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { triggerDevelopment, verifyDevelopment };
