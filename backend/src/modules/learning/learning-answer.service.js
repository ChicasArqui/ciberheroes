const mongoose = require('mongoose');
const LearningAttempt = require('./learning-attempt.model');
const LearningAnswerRequest = require('./learning-answer-request.model');
const { findLevel, toAttemptDto } = require('./learning-attempt.service');
const { planAnswer } = require('./learning-transition');

function failure(status, error) {
  return { status, body: { error } };
}

function replay(receipt, { questionId, optionId }) {
  if (receipt.request.questionId !== questionId || receipt.request.optionId !== optionId) {
    return failure(409, 'REQUEST_ID_CONFLICT');
  }

  return { status: receipt.httpStatus, body: receipt.result };
}

async function answerAttempt(profileId, attemptId, { questionId, optionId, requestId }) {
  const request = { questionId, optionId };
  const key = { profileId, attemptId, requestId };
  const ownerFilter = { _id: attemptId, profileId };

  const previous = await LearningAnswerRequest.findOne(key).lean();
  if (previous) return replay(previous, request);

  // Mantener la revision original incluso si MongoDB reintenta la transaccion.
  const initial = await LearningAttempt.findOne(ownerFilter).select('revision').lean();
  if (!initial) return failure(404, 'ATTEMPT_NOT_FOUND');

  const db = mongoose.connection.db;
  const runTransaction = () => mongoose.connection.transaction(async session => {
    const receipt = await LearningAnswerRequest.findOne(key).session(session).lean();
    if (receipt) return replay(receipt, request);

    const attempt = await LearningAttempt.findOne(ownerFilter).session(session).lean();
    if (!attempt) return failure(404, 'ATTEMPT_NOT_FOUND');
    if (attempt.revision !== initial.revision) return failure(409, 'QUESTION_NOT_CURRENT');

    const catalog = await db.collection('learning_catalogs')
      .findOne({ _id: attempt.catalogVersion }, { session });
    const level = findLevel(catalog, attempt.levelId);
    if (!level) return failure(503, 'LEARNING_SERVICE_UNAVAILABLE');

    const plan = planAnswer(attempt, level, request);
    if (plan.error) {
      return failure(plan.error === 'INVALID_INPUT' ? 400 : 409, plan.error);
    }

    const progressCollection = db.collection('child_progress');
    let progress = await progressCollection.findOne({ _id: profileId }, { session });
    const reward = { xp: 0, gems: 0, firstCompletion: false };

    if (plan.changes.status === 'PASSED' && !progress?.completedLevelIds.includes(level.id)) {
      const { xp, gems } = level.reward || {};
      if (!Number.isSafeInteger(xp) || xp < 0 || !Number.isSafeInteger(gems) || gems < 0) {
        return failure(503, 'LEARNING_SERVICE_UNAVAILABLE');
      }

      const now = new Date();
      progress = await progressCollection.findOneAndUpdate(
        { _id: profileId, completedLevelIds: { $ne: level.id } },
        {
          $inc: { xp, gems, revision: 1 },
          $addToSet: { completedLevelIds: level.id },
          $set: { updatedAt: now },
          $setOnInsert: { ownedAccessoryIds: [], createdAt: now }
        },
        { session, upsert: true, returnDocument: 'after' }
      );
      Object.assign(reward, { xp, gems, firstCompletion: true });
    }

    const updated = await LearningAttempt.findOneAndUpdate(
      {
        ...ownerFilter,
        status: 'ACTIVE',
        revision: initial.revision,
        questionIndex: attempt.questionIndex
      },
      { $set: plan.changes, $inc: { revision: 1 } },
      { session, returnDocument: 'after', runValidators: true }
    ).lean();

    // Lanzar el error aborta la transaccion, incluido cualquier premio.
    if (!updated) {
      const error = new Error('QUESTION_NOT_CURRENT');
      error.code = 'QUESTION_NOT_CURRENT';
      throw error;
    }

    const body = {
      attempt: toAttemptDto(updated, level),
      correct: plan.correct,
      feedback: plan.changes.lastFeedback.text,
      reward,
      progress: {
        xp: progress?.xp ?? 0,
        gems: progress?.gems ?? 0,
        completedLevelIds: progress?.completedLevelIds ?? []
      }
    };

    await new LearningAnswerRequest({ ...key, request, httpStatus: 200, result: body })
      .save({ session });

    return { status: 200, body };
  });

  try {
    // Dos transacciones pueden intentar crear el primer progreso del perfil.
    return await runTransaction().catch(error => {
      if (error.code !== 11000) throw error;
      return runTransaction();
    });
  } catch (error) {
    if (error.code === 'QUESTION_NOT_CURRENT') return failure(409, error.code);
    throw error;
  }
}

module.exports = { answerAttempt };
