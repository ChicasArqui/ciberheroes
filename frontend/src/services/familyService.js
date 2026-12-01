export class FamilyLookupError extends Error {
  constructor(kind) {
    super(kind);
    this.name = 'FamilyLookupError';
    this.kind = kind;
  }
}

async function readLookupJson(response) {
  try {
    return await response.json();
  } catch (error) {
    throw new FamilyLookupError(error instanceof SyntaxError ? 'malformed' : 'connection');
  }
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseProfiles(data) {
  if (!Array.isArray(data?.profiles)) {
    throw new FamilyLookupError('malformed');
  }

  const seenIds = new Set();

  return data.profiles.map(profile => {
    const { id, nickname, avatarId } = profile ?? {};
    if ((!isNonBlankString(id) && !Number.isSafeInteger(id)) || !isNonBlankString(nickname)) {
      throw new FamilyLookupError('malformed');
    }

    const normalizedId = typeof id === 'string' ? id.trim() : id;
    const key = String(normalizedId);
    if (seenIds.has(key)) {
      throw new FamilyLookupError('malformed');
    }
    seenIds.add(key);

    return {
      id: normalizedId,
      nickname: nickname.trim(),
      avatarId: isNonBlankString(avatarId) ? avatarId.trim() : undefined
    };
  });
}

async function requestFamilyProfiles(familyCode, endpoint, readErrorCode) {
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ familyCode })
    });
  } catch {
    throw new FamilyLookupError('connection');
  }

  if (response.status === 404) {
    // The Express fallback also returns 404 when the route is missing.
    const data = await readLookupJson(response);
    if (readErrorCode(data) === 'FAMILY_NOT_FOUND') {
      throw new FamilyLookupError('not-found');
    }
  }

  if (response.status === 429) {
    throw new FamilyLookupError('rate-limited');
  }

  if (!response.ok) {
    throw new FamilyLookupError('server');
  }

  return parseProfiles(await readLookupJson(response));
}

export function lookupFamily(familyCode) {
  return requestFamilyProfiles(familyCode, '/api/child/family/lookup', data => data?.code);
}

// Candidate contract from PR #24. Only use it once session ownership is agreed.
export function selectFamily(familyCode) {
  return requestFamilyProfiles(familyCode, '/api/child/family/select', data => data?.error);
}
