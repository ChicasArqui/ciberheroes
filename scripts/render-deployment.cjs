const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const exec = promisify(execFile);

async function getOriginMain() {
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
