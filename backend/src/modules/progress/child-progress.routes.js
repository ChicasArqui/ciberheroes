const express = require('express');
const mongoose = require('mongoose');
const { createHash } = require('node:crypto');
const {
  requireCompletedChildSetup
} = require('../profiles/child-auth.middleware');
const { getLearningProgress } = require('../learning/learning-progress');
const { findPublishedLearningCatalog } = require('../learning/learning-catalog');
const { deriveAchievements } = require('./child-achievements');

const router = express.Router();

function respondWithProgressRevision(res, profileId, progress, body) {
  // Incluye el saldo para detectar también débitos que no cambian los niveles.
  const revision = createHash('sha256')
    .update(JSON.stringify([String(profileId), progress]))
    .digest('hex');
  return res.set('X-Child-Progress-Revision', revision).json(body);
}

router.get('/me/progress', requireCompletedChildSetup, async (req, res, next) => {
  try {
    const profileId = req.childProfile._id;
    const progress = await getLearningProgress(profileId);
    return respondWithProgressRevision(res, profileId, progress, { progress });
  } catch (error) {
    return next(error);
  }
});

router.get('/me/achievements', requireCompletedChildSetup, async (req, res, next) => {
  if (Object.keys(req.query).length || Object.keys(req.body ?? {}).length) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  try {
    const catalog = await findPublishedLearningCatalog(mongoose.connection.db);
    if (!catalog) return res.status(503).json({ error: 'LEARNING_SERVICE_UNAVAILABLE' });

    const profileId = req.childProfile._id;
    const progress = await getLearningProgress(profileId);
    const achievements = deriveAchievements(new Set(progress.completedLevelIds));
    return respondWithProgressRevision(res, profileId, progress, { achievements });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
