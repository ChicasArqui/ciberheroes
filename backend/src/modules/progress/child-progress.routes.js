const express = require('express');
const mongoose = require('mongoose');
const {
  requireCompletedChildSetup
} = require('../profiles/child-auth.middleware');
const { getLearningProgress, getCompletedLevelIds } = require('../learning/learning-progress');
const { findPublishedLearningCatalog } = require('../learning/learning-catalog');
const { deriveAchievements } = require('./child-achievements');

const router = express.Router();

router.get('/me/progress', requireCompletedChildSetup, async (req, res, next) => {
  try {
    const progress = await getLearningProgress(req.childProfile._id);
    return res.json({ progress });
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

    const completedLevelIds = await getCompletedLevelIds(req.childProfile._id);
    return res.json({ achievements: deriveAchievements(completedLevelIds) });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
