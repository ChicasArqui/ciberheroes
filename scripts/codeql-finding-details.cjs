const path = require('node:path');

function repositoryPath(value) {
  if (typeof value !== 'string' || value.length > 512 ||
      !/^[a-zA-Z0-9_.@/-]+$/.test(value)) return undefined;

  const segments = value.split('/');
  if (segments.some(segment => !segment || segment === '.' ||
    segment === '..' || /^\.env(?:\.|$)/i.test(segment))) return undefined;
  return value;
}

function safeFindingDetails({ location, identifiers }) {
  const file = repositoryPath(location?.path);
  const line = location?.line;
  const guid = identifiers?.guid;
  const correlationGuid = identifiers?.correlationGuid;
  const lineHash = identifiers?.primaryLocationLineHash;
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const ids = {
    ...(typeof guid === 'string' && uuid.test(guid) ? { guid } : {}),
    ...(typeof correlationGuid === 'string' && uuid.test(correlationGuid) ? { correlationGuid } : {}),
    ...(typeof lineHash === 'string' && /^[0-9a-f]{16,128}(?::[0-9]{1,10})?$/i.test(lineHash)
      ? { primaryLocationLineHash: lineHash } : {})
  };

  return {
    ...(file ? {
      location: { path: file, ...(Number.isSafeInteger(line) && line > 0 ? { line } : {}) }
    } : {}),
    ...(Object.keys(ids).length ? { identifiers: ids } : {})
  };
}

function localPathFromUri(uri) {
  if (typeof uri !== 'string' || uri.length > 4096 || /[?#]/.test(uri)) return undefined;
  try {
    if (/^file:/i.test(uri)) {
      const url = new URL(uri);
      if (url.hostname || url.username || url.password) return undefined;
      return decodeURIComponent(url.pathname).replace(/^\/([a-z]:\/)/i, '$1');
    }
    if (/^[a-z][a-z\d+.-]*:/i.test(uri) && !/^[a-z]:[\\/]/i.test(uri)) return undefined;
    return decodeURIComponent(uri).replace(/\\/g, '/');
  } catch {
    return undefined;
  }
}

function sarifFindingDetails(result, run, workspace) {
  const physical = result.locations?.[0]?.physicalLocation;
  const location = physical?.artifactLocation;
  const indexed = Number.isSafeInteger(location?.index) && location.index >= 0
    ? run.artifacts?.[location.index]?.location : undefined;
  const uri = location?.uri ?? indexed?.uri;
  const baseId = location?.uriBaseId ?? indexed?.uriBaseId;
  let file = localPathFromUri(uri);
  if (file && (path.isAbsolute(file) || /^[a-z]:\//i.test(file))) {
    const flavor = /^[a-z]:\//i.test(file) ? path.win32 : path.posix;
    file = flavor.isAbsolute(workspace) && !file.startsWith('//')
      ? flavor.relative(workspace, file).replace(/\\/g, '/') : undefined;
  } else if (baseId && baseId !== '%SRCROOT%') {
    file = undefined;
  }

  return safeFindingDetails({
    location: { path: file, line: physical?.region?.startLine },
    identifiers: {
      guid: result.guid,
      correlationGuid: result.correlationGuid,
      primaryLocationLineHash: result.partialFingerprints?.primaryLocationLineHash
    }
  });
}

module.exports = { safeFindingDetails, sarifFindingDetails };
