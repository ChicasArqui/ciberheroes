const mongoose = require('mongoose');
const ChildProfile = require('./child-profile.model');
const { findPublishedLearningCatalog } = require('../learning/learning-catalog');
const { getLearningProgress } = require('../learning/learning-progress');

async function getGuardianProfileProgress(req, res, next) {
  const { profileId } = req.params;
  if (!mongoose.isObjectIdOrHexString(profileId)) {
    return res.status(400).json({ error: 'INVALID_PROFILE_ID' });
  }

  try {
    const familyId = req.guardianFamilyId;
    if (!familyId) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });

    const ownActiveProfile = { _id: profileId, familyId, active: true };
    const profile = await ChildProfile.findOne(ownActiveProfile).select('_id').lean();
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });

    const [catalog, { xp, completedLevelIds }] = await Promise.all([
      findPublishedLearningCatalog(mongoose.connection.db),
      getLearningProgress(profile._id)
    ]);

    // La baja puede confirmarse mientras se consultan el progreso y el catálogo.
    const current = await ChildProfile.findOne(ownActiveProfile)
      .select('_id nickname avatarId').lean();
    if (!current) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    if (!catalog) return res.status(503).json({ error: 'LEARNING_SERVICE_UNAVAILABLE' });

    const completed = new Set(completedLevelIds);
    const modules = catalog.modules.map(({ id, title, levels }) => ({
      id,
      title,
      completedLevels: levels.filter(level => completed.has(level.id)).length,
      totalLevels: levels.length
    }));

    return res.json({
      profile: { id: String(current._id), nickname: current.nickname, avatarId: current.avatarId },
      progress: { xp, completedLevelIds, modules }
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = getGuardianProfileProgress;
