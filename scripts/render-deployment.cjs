const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const exec = promisify(execFile);

async function getOriginMain() {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const repository = process.env.GITHUB_REPOSITORY;
    const token = process.env.GH_TOKEN;

    if (!token || !repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) {
      throw new Error('Missing GitHub repository configuration.');
    }

    const response = await fetch(
      'https://api.github.com/repos/' + repository + '/git/ref/heads/main',
      {
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json'
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
      }
    );

    if (!response.ok) {
      throw new Error('Could not read the GitHub main reference.');
    }

    const data = await response.json();
    const sha = data.object?.sha;

    if (!/^[a-f0-9]{40}$/.test(sha)) {
      throw new Error('Invalid main commit reference.');
    }

    return sha;
  }

  const { stdout } = await exec('git', ['ls-remote', '--exit-code', 'origin', 'refs/heads/main'], {
    timeout: 15000
  });
  return stdout.trim().split('\t')[0];
}

function httpsUrl(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(name + ' must be a valid HTTPS URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error(name + ' must be an HTTPS URL without credentials or a fragment.');
  }
  return url;
}

module.exports = { getOriginMain, httpsUrl };
