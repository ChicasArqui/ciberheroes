export async function getHealth() {
  const response = await fetch('/health');
  if (!response.ok) {
    throw new Error(`Health request failed with status ${response.status}`);
  }

  const health = await response.json();
  if (
    health.status !== 'healthy' ||
    health.server !== 'running' ||
    !['connected', 'disconnected'].includes(health.database)
  ) {
    throw new Error('The API returned an invalid health response');
  }

  return health;
}

async function apiRequest(path, { includeProgressRevision = false, ...options } = {}) {
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...options.headers
  };

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include'
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || 'API_REQUEST_FAILED');
    error.code = data.error || 'API_REQUEST_FAILED';
    error.status = response.status;
    error.retryAfter = data.retryAfter || Number(response.headers.get('Retry-After')) || undefined;
    error.challenge = data.challenge;
    error.resetSelection = data.resetSelection === true;
    if (data.error === 'QUESTION_NOT_CURRENT') error.attempt = data.attempt;
    throw error;
  }

  if (includeProgressRevision) {
    return { ...data, revision: response.headers.get('X-Child-Progress-Revision') };
  }
  return data;
}

const API_ERROR_MESSAGES = {
  INVALID_INPUT: 'Revisa los datos e inténtalo nuevamente.',
  FAMILY_NOT_FOUND: 'No encontramos esa familia. Revisa el código e inténtalo de nuevo.',
  FAMILY_LOOKUP_RATE_LIMITED: 'Se hicieron muchas búsquedas desde esta conexión. Espera un minuto e inténtalo de nuevo.',
  FAMILY_LOOKUP_UNAVAILABLE: 'No pudimos comprobar la familia en este momento. Inténtalo más tarde.',
  FAMILY_LOOKUP_FAILED: 'Ocurrió un problema al buscar la familia. Inténtalo nuevamente.',
  INVALID_SESSION_STATE: 'Cierra tu sesión actual antes de cambiar al acceso infantil.',
  FAMILY_SELECTION_EXPIRED: 'La selección venció. Ingresa nuevamente el código familiar.',
  FAMILY_SELECTION_REQUIRED: 'Ingresa nuevamente el código familiar para continuar.',
  INVALID_CREDENTIALS: 'El PIN no es correcto. Revísalo e inténtalo de nuevo.',
  TOO_MANY_REQUESTS: 'Demasiados intentos. Espera un momento antes de volver a intentarlo.',
  PIN_MISMATCH: 'Los PIN no coinciden. Escríbelos nuevamente.',
  PIN_MUST_DIFFER_FROM_TEMPORARY: 'El nuevo PIN debe ser diferente al PIN temporal.',
  INVALID_PIN: 'El PIN debe tener seis dígitos.',
  TEMPORARY_PIN_EXPIRED: 'El acceso temporal venció. Pide a tu Guardián un PIN nuevo.',
  SESSION_EXPIRED: 'Tu sesión venció. Ingresa de nuevo con tu código familiar.',
  SESSION_UPDATE_FAILED: 'Tu PIN se guardó, pero el acceso se cerró. Ingresa de nuevo con tu nuevo PIN.'
};

export function getApiErrorMessage(error, fallback) {
  if (error?.code === 'TOO_MANY_REQUESTS' || error?.code === 'FAMILY_LOOKUP_RATE_LIMITED') {
    const seconds = Math.ceil(Number(error.retryAfter));
    if (seconds > 0 && seconds < 60) {
      const wait = seconds === 1 ? 'un segundo' : `${seconds} segundos`;
      return `Demasiados intentos. Vuelve a intentarlo en ${wait}.`;
    }
    const minutes = Math.max(1, Math.ceil(seconds / 60) || 1);
    return `Demasiados intentos. Vuelve a intentarlo en ${minutes} min.`;
  }
  return API_ERROR_MESSAGES[error?.code] || fallback;
}

export function registerGuardian({ email, password }) {
  return apiRequest('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
}

export function loginGuardian({ email, password, challengeToken }) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, ...(challengeToken ? { challengeToken } : {}) })
  });
}

export function getGuardianAuthProviders() {
  return apiRequest('/api/auth/providers');
}

export function requestGuardianPasswordReset(email) {
  return apiRequest('/api/auth/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export function resetGuardianPassword({ token, password, confirmationPassword }) {
  return apiRequest('/api/auth/password-reset/confirm', {
    method: 'POST',
    body: JSON.stringify({ token, password, confirmationPassword })
  });
}

export function logoutGuardian() {
  return apiRequest('/api/auth/logout', {
    method: 'POST'
  });
}

export function logoutChild() {
  return apiRequest('/api/auth/logout', {
    method: 'POST',
    headers: { 'X-Logout-Scope': 'child' }
  });
}

export function getGuardianFamily() {
  return apiRequest('/api/guardian/family');
}

export function getChildProfiles() {
  return apiRequest('/api/guardian/profiles');
}

export function getGuardianProfileProgress(profileId, { signal } = {}) {
  return apiRequest(`/api/guardian/profiles/${encodeURIComponent(profileId)}/progress`, { signal });
}

export function createChildProfile({
  nickname,
  avatarId,
  temporaryPin,
  confirmationPin
}) {
  return apiRequest('/api/guardian/profiles', {
    method: 'POST',
    body: JSON.stringify({
      nickname,
      avatarId,
      temporaryPin,
      confirmationPin
    })
  });
}

export function updateChildProfile(profileId, updates) {
  return apiRequest(`/api/guardian/profiles/${encodeURIComponent(profileId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
}

export function resetChildProfilePin(profileId, { temporaryPin, confirmationPin }) {
  return apiRequest(
    `/api/guardian/profiles/${encodeURIComponent(profileId)}/pin/reset`,
    {
      method: 'POST',
      body: JSON.stringify({ temporaryPin, confirmationPin })
    }
  );
}

export function deleteChildProfile(profileId) {
  return apiRequest(`/api/guardian/profiles/${encodeURIComponent(profileId)}`, {
    method: 'DELETE'
  });
}

export function loginChild({ profileId, pin }) {
  return apiRequest('/api/child/pin/verify', {
    method: 'POST',
    body: JSON.stringify({ profileId, pin })
  });
}

export function selectChildFamily({ familyCode }) {
  return apiRequest('/api/child/family/lookup', {
    method: 'POST',
    body: JSON.stringify({ familyCode })
  });
}

export function getChildSession() {
  return apiRequest('/api/child/session');
}

export function getChildProfile() {
  return apiRequest('/api/child/me/profile');
}

export function getChildAccessories() {
  return apiRequest('/api/child/me/accessories');
}

export function getChildShop() {
  return apiRequest('/api/child/me/shop');
}

export function redeemChildAccessory({ accessoryId, requestId, expectedPriceGems }) {
  return apiRequest('/api/child/me/shop/redemptions', {
    method: 'POST',
    body: JSON.stringify({ accessoryId, requestId, expectedPriceGems })
  });
}

export function getChildRedemptionReceipt(requestId) {
  return apiRequest(`/api/child/me/shop/redemptions/${encodeURIComponent(requestId)}`);
}

export function updateChildProfilePersonalization(updates) {
  return apiRequest('/api/child/me/profile', {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
}

export function getChildLessons() {
  return apiRequest('/api/lecciones');
}

export function changeChildPin({ newPin, confirmationPin }) {
  return apiRequest('/api/child/pin/change', {
    method: 'POST',
    body: JSON.stringify({ newPin, confirmationPin })
  });
}


export function getChildLearningMap() {
  return apiRequest('/api/child/learning/modules');
}

export function getChildProgress({ signal } = {}) {
  return apiRequest('/api/child/me/progress', { signal, includeProgressRevision: true });
}

export function getChildAchievements({ signal } = {}) {
  return apiRequest('/api/child/me/achievements', { signal, includeProgressRevision: true });
}

export function getLatestChildMissionAttempt(levelId) {
  return apiRequest(`/api/child/learning/levels/${encodeURIComponent(levelId)}/attempt`);
}

export function startChildMission(levelId) {
  return apiRequest('/api/child/learning/attempts', {
    method: 'POST',
    body: JSON.stringify({ levelId })
  });
}

export function submitChildMissionAnswer(attemptId, { questionId, optionId, requestId, expectedRevision }) {
  return apiRequest(`/api/child/learning/attempts/${encodeURIComponent(attemptId)}/answers`, {
    method: 'POST',
    body: JSON.stringify({ questionId, optionId, requestId, expectedRevision })
  });
}
