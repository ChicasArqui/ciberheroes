import { afterEach, expect, it, vi } from 'vitest';
import {
  changeChildPin,
  createChildProfile,
  loginChild,
  resetChildProfilePin,
  selectChildFamily
} from './api.js';

afterEach(() => vi.unstubAllGlobals());

it('envía los PIN y el código familiar exclusivamente en el cuerpo JSON', async () => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({})
  });
  vi.stubGlobal('fetch', fetchMock);

  const profileId = 'test-profile';
  const temporary = { temporaryPin: '831764', confirmationPin: '831764' };
  const personal = { newPin: '946027', confirmationPin: '946027' };
  const family = { familyCode: 'TESTCODE' };
  const profile = { nickname: 'Pipo', avatarId: 'zorro', ...temporary };
  const verification = { profileId, pin: temporary.temporaryPin };

  await createChildProfile(profile);
  await resetChildProfilePin(profileId, temporary);
  await selectChildFamily(family);
  await loginChild(verification);
  await changeChildPin(personal);

  expect(fetchMock.mock.calls).toEqual([
    ['/api/guardian/profiles', requestOptions(profile)],
    ['/api/guardian/profiles/test-profile/pin/reset', requestOptions(temporary)],
    ['/api/child/family/lookup', requestOptions(family)],
    ['/api/child/pin/verify', requestOptions(verification)],
    ['/api/child/pin/change', requestOptions(personal)]
  ]);
});

function requestOptions(body) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body)
  };
}
