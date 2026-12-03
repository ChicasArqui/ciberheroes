jest.mock('../src/modules/profiles/child-profile.model', () => ({ findOne: jest.fn() }));
jest.mock('../src/modules/learning/learning-catalog', () => ({
  findPublishedLearningCatalog: jest.fn()
}));
jest.mock('../src/modules/learning/learning-progress', () => ({
  getLearningProgress: jest.fn()
}));

const ChildProfile = require('../src/modules/profiles/child-profile.model');
const { findPublishedLearningCatalog } = require('../src/modules/learning/learning-catalog');
const { getLearningProgress } = require('../src/modules/learning/learning-progress');
const getGuardianProfileProgress = require('../src/modules/profiles/guardian-progress.controller');

const profileId = '64b7c0010000000000000011';
const familyId = '64b7c0010000000000000002';
const req = { params: { profileId }, guardianFamilyId: familyId };

function response() {
  const res = { json: jest.fn() };
  res.status = jest.fn().mockReturnValue(res);
  return res;
}

function profileQuery(profile) {
  return { select: () => ({ lean: async () => profile }) };
}

beforeEach(() => jest.resetAllMocks());

test('rechaza el perfil si se dio de baja mientras el servidor consultaba el progreso', async () => {
  ChildProfile.findOne.mockReturnValueOnce(profileQuery({ _id: profileId }))
    .mockReturnValueOnce(profileQuery(null));
  getLearningProgress.mockResolvedValue({ xp: 50, completedLevelIds: ['desconocidos'] });
  findPublishedLearningCatalog.mockResolvedValue({ modules: [] });
  const res = response();

  await getGuardianProfileProgress(req, res, jest.fn());

  const ownActiveProfile = { _id: profileId, familyId, active: true };
  expect(ChildProfile.findOne.mock.calls).toEqual([[ownActiveProfile], [ownActiveProfile]]);
  expect(res.status).toHaveBeenCalledWith(404);
  expect(res.json).toHaveBeenCalledWith({ error: 'PROFILE_NOT_FOUND' });
});

test('conserva el manejador de errores de la API si falla MongoDB', async () => {
  const error = new Error('database unavailable');
  ChildProfile.findOne.mockReturnValueOnce(profileQuery({ _id: profileId }));
  getLearningProgress.mockRejectedValue(error);
  findPublishedLearningCatalog.mockResolvedValue({ modules: [] });
  const res = response();
  const next = jest.fn();

  await getGuardianProfileProgress(req, res, next);

  expect(next).toHaveBeenCalledWith(error);
  expect(res.json).not.toHaveBeenCalled();
});
