const mongoose = require('mongoose');
const LearningAttempt = require('./learning-attempt.model');
const { findPublishedLearningCatalog } = require('./learning-catalog');
const { getCompletedLevelIds, getLevelState } = require('./learning-progress');

function findLevel(catalog, levelId) {
  return catalog?.modules.flatMap(module => module.levels)
    .find(level => level.id === levelId);
}

function toAttemptDto(attempt, level) {
  const question = attempt.status === 'ACTIVE' ? level.questions[attempt.questionIndex] : null;

  return {
    id: attempt._id,
    levelId: attempt.levelId,
    catalogVersion: attempt.catalogVersion,
    status: attempt.status,
    revision: attempt.revision,
    shieldsRemaining: attempt.shieldsRemaining,
    lastFeedback: attempt.lastFeedback,
    currentQuestion: question ? {
      id: question.id,
      text: question.text,
      scene: question.scene,
      options: question.options.map(({ id, text }) => ({ id, text })),
      hints: question.hints
    } : null
  };
}

async function startOrResumeAttempt(profileId, levelId) {
  const catalogs = mongoose.connection.db.collection('learning_catalogs');
  const activeFilter = { profileId, levelId, status: 'ACTIVE' };
  const existing = await LearningAttempt.findOne(activeFilter).lean();

  async function resume(attempt) {
    const savedCatalog = await catalogs.findOne({ _id: attempt.catalogVersion });
    const savedLevel = findLevel(savedCatalog, attempt.levelId);

    if (!savedLevel?.questions?.[attempt.questionIndex]) {
      return { status: 503, body: { error: 'LEARNING_SERVICE_UNAVAILABLE' } };
    }

    return { status: 200, body: { attempt: toAttemptDto(attempt, savedLevel) } };
  }

  if (existing) return resume(existing);

  const catalog = await findPublishedLearningCatalog(mongoose.connection.db);
  if (!catalog) {
    return { status: 503, body: { error: 'LEARNING_SERVICE_UNAVAILABLE' } };
  }

  const level = findLevel(catalog, levelId);
  if (!level) return { status: 404, body: { error: 'LEVEL_NOT_FOUND' } };

  const completedLevelIds = await getCompletedLevelIds(profileId);
  if (getLevelState(level, completedLevelIds) === 'LOCKED') {
    return { status: 409, body: { error: 'LEVEL_LOCKED' } };
  }

  if (!level.questions?.length || !Number.isInteger(level.initialShields)) {
    return { status: 503, body: { error: 'LEARNING_SERVICE_UNAVAILABLE' } };
  }

  try {
    const attempt = await LearningAttempt.create({
      profileId,
      levelId,
      catalogVersion: catalog._id,
      shieldsRemaining: level.initialShields
    });

    return { status: 201, body: { attempt: toAttemptDto(attempt, level) } };
  } catch (error) {
    if (error.code !== 11000) throw error;

    const winner = await LearningAttempt.findOne(activeFilter).lean();
    if (!winner) throw error;
    return resume(winner);
  }
}

module.exports = { startOrResumeAttempt, findLevel, toAttemptDto };
