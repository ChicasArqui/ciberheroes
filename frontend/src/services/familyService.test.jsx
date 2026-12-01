import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
import { FamilyLookupError, lookupFamily, selectFamily } from './familyService.js';

afterEach(() => vi.restoreAllMocks());

function mockJson(body, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(body, { status }));
}

async function expectLookupError(kind) {
  await assert.rejects(() => lookupFamily('EQUIPO'), { name: FamilyLookupError.name, kind });
}

test('sends a same-origin request and returns only public profile fields', async () => {
  const fetchMock = mockJson({ profiles: [{ id: ' kid-1 ', nickname: ' Luna ', avatarId: ' zorro ', avatar: '⭐', extra: 'unused' }] });
  assert.deepEqual(await lookupFamily('EQUIPO'), [{ id: 'kid-1', nickname: 'Luna', avatarId: 'zorro' }]);
  const [[url, options]] = fetchMock.mock.calls;
  assert.equal(url, '/api/child/family/lookup');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(options.body), { familyCode: 'EQUIPO' });
});

test('returns an empty list for a family without profiles', async () => {
  mockJson({ profiles: [] });
  assert.deepEqual(await lookupFamily('EQUIPO'), []);
});

test('distinguishes an explicitly missing family', async () => {
  mockJson({ code: 'FAMILY_NOT_FOUND' }, 404);
  await expectLookupError('not-found');
});

test('does not treat an unrecognized route 404 as a missing family', async () => {
  mockJson({ error: 'Ruta de API no encontrada' }, 404);
  await expectLookupError('server');
});

test('reports a network failure and allows a new request with the same code', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new TypeError('Network error');
  });
  fetchMock.mockRejectedValueOnce(new TypeError('Network error'));
  fetchMock.mockResolvedValue(Response.json({ profiles: [] }));
  await expectLookupError('connection');
  assert.deepEqual(await lookupFamily('EQUIPO'), []);
  assert.equal(fetchMock.mock.calls.length, 2);
});

test('reports an internal server error even when the error body is HTML', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('<h1>Error</h1>', { status: 500 }));
  await expectLookupError('server');
});

test('reports invalid JSON as a malformed response', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{'));
  await expectLookupError('malformed');
});

test('reports a failure while reading the response body as a connection failure', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
    ok: true,
    status: 200,
    json: async () => { throw new TypeError('Connection interrupted'); }
  }));
  await expectLookupError('connection');
});

for (const [label, body] of [
  ['missing profiles', {}],
  ['non-array profiles', { profiles: 'invalid' }],
  ['missing profile ID', { profiles: [{ nickname: 'Luna' }] }],
  ['blank profile ID', { profiles: [{ id: ' ', nickname: 'Luna' }] }],
  ['invalid profile ID', { profiles: [{ id: {}, nickname: 'Luna' }] }],
  ['missing nickname', { profiles: [{ id: 1 }] }],
  ['blank nickname', { profiles: [{ id: 1, nickname: ' ' }] }],
  ['non-string nickname', { profiles: [{ id: 1, nickname: 3 }] }],
  ['mixed valid and invalid profiles', { profiles: [{ id: 1, nickname: 'Luna' }, null] }],
  ['duplicate profile IDs', { profiles: [{ id: 1, nickname: 'Luna' }, { id: '1', nickname: 'Sol' }] }]
]) {
  test('rejects a malformed response with ' + label, async () => {
    mockJson(body);
    await expectLookupError('malformed');
  });
}

test('ignores an unsupported avatarId and the legacy avatar field', async () => {
  mockJson({ profiles: [{ id: 0, nickname: 'Luna', avatarId: { url: '/avatar' }, avatar: '⭐' }] });
  assert.deepEqual(await lookupFamily('EQUIPO'), [{ id: 0, nickname: 'Luna', avatarId: undefined }]);
});

test('prepares selection with the same-origin session and projects only public DTO fields', async () => {
  const fetchMock = mockJson({
    profiles: [{ id: 'kid-1', nickname: 'Luna', avatarId: 'zorro', mustChangePin: true, pinHash: 'fixture' }]
  });
  assert.deepEqual(await selectFamily('EQUIPO12'), [{ id: 'kid-1', nickname: 'Luna', avatarId: 'zorro' }]);
  const [[url, options]] = fetchMock.mock.calls;
  assert.equal(url, '/api/child/family/select');
  assert.equal(options.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(options.body), { familyCode: 'EQUIPO12' });
});

test('recognizes the candidate error envelope without falling back to lookup', async () => {
  const fetchMock = mockJson({ error: 'FAMILY_NOT_FOUND' }, 404);
  await assert.rejects(() => selectFamily('EQUIPO12'), { kind: 'not-found' });
  assert.equal(fetchMock.mock.calls.length, 1);
});

test('distinguishes a rate limit from a server failure', async () => {
  mockJson({ code: 'FAMILY_LOOKUP_RATE_LIMITED' }, 429);
  await expectLookupError('rate-limited');
});
