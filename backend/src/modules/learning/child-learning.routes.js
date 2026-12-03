const express = require('express');
const mongoose = require('mongoose');
const { requireCompletedChildSetup } = require('../profiles/child-auth.middleware');

const { startOrResumeAttempt, getLatestAttempt } = require('./learning-attempt.service');
const { answerAttempt } = require('./learning-answer.service');
const { findPublishedLearningCatalog } = require('./learning-catalog');

const { getLearningProgress, getLevelState } = require('./learning-progress');

const router = express.Router();

router.get('/modules', requireCompletedChildSetup, async (req, res, next) => {
  try {
    const catalog = await findPublishedLearningCatalog(mongoose.connection.db);

    if (!catalog) {
      return res.status(503).json({ error: 'LEARNING_SERVICE_UNAVAILABLE' });
    }

    const progress = await getLearningProgress(req.childProfile._id);
    const completedLevelIds = new Set(progress.completedLevelIds);
    const modules = catalog.modules
      .sort((a, b) => a.order - b.order)
      .map(module => ({
        id: module.id,
        title: module.title,
        order: module.order,
        levels: module.levels
          .sort((a, b) => a.order - b.order)
          .map(level => ({
            id: level.id,
            title: level.title,
            order: level.order,
            objective: level.objective,
            state: getLevelState(level, completedLevelIds)
          }))
      }));

    return res.json({ catalogVersion: catalog._id, modules, progress });
  } catch (error) {
    return next(error);
  }
});

router.get('/levels/:levelId/attempt', requireCompletedChildSetup, async (req, res, next) => {
  try {
    const result = await getLatestAttempt(req.childProfile._id, req.params.levelId);
    return res.status(result.status).json(result.body);
  } catch (error) {
    return next(error);
  }
});

router.post('/attempts', requireCompletedChildSetup, async (req, res, next) => {
  const { levelId } = req.body || {};
  if (typeof levelId !== 'string' || !levelId.trim()) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  try {
    const result = await startOrResumeAttempt(req.childProfile._id, levelId);
    return res.status(result.status).json(result.body);
  } catch (error) {
    return next(error);
  }
});

router.post('/attempts/:attemptId/answers', requireCompletedChildSetup, async (req, res, next) => {
  const body = req.body || {};
  const fields = ['questionId', 'optionId', 'requestId', 'expectedRevision'];
  const { questionId, optionId, requestId, expectedRevision } = body;
  const values = [questionId, optionId, requestId];

  if (!values.every(value => typeof value === 'string' && value.trim()) ||
      !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
      Object.keys(body).some(key => !fields.includes(key))) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  try {
    const result = await answerAttempt(req.childProfile._id, req.params.attemptId, {
      questionId, optionId, requestId, expectedRevision
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
