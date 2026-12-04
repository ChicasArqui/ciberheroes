const mongoose = require('mongoose');
const LearningAttempt = require('./learning-attempt.model');
const LearningAnswerRequest = require('./learning-answer-request.model');
const { findLevel, toAttemptDto } = require('./learning-attempt.service');
const { planAnswer } = require('./learning-transition');
const { toProgressDto } = require('./learning-progress');

function failure(status, error) {
  return { status, body: { error } };
}

function replay(receipt, { questionId, optionId, expectedRevision }) {
  if (receipt.request.questionId !== questionId || receipt.request.optionId !== optionId ||
      receipt.request.expectedRevision !== expectedRevision) {
    return failure(409, 'REQUEST_ID_CONFLICT');
  }

  return { status: receipt.httpStatus, body: receipt.result };
}

function revisionConflict(attempt, level) {
  return { status: 409, body: { error: 'QUESTION_NOT_CURRENT', attempt: toAttemptDto(attempt, level) } };
}

async function answerAttempt(profileId, attemptId, { questionId, optionId, requestId, expectedRevision }) {
  const request = { questionId, optionId, expectedRevision };
  const key = { profileId, attemptId, requestId };
  const receiptFilter = {
    profileId,
    attemptId: { $eq: attemptId },
    requestId: { $eq: requestId }
  };
  const ownerFilter = { _id: { $eq: attemptId }, profileId };

  const previous = await LearningAnswerRequest.findOne(receiptFilter).lean();
  if (previous) return replay(previous, request);

  const db = mongoose.connection.db;
  async function loadLevel(attempt, session) {
    const catalog = await db.collection('learning_catalogs')
      .findOne({ _id: attempt.catalogVersion }, { session });
    return findLevel(catalog, attempt.levelId);
  }

  const runTransaction = () => mongoose.connection.transaction(async session => {
    const receipt = await LearningAnswerRequest.findOne(receiptFilter).session(session).lean();
    if (receipt) return replay(receipt, request);

    const attempt = await LearningAttempt.findOne(ownerFilter).session(session).lean();
    if (!attempt) return failure(404, 'ATTEMPT_NOT_FOUND');
    const level = await loadLevel(attempt, session);
    if (!level) return failure(503, 'LEARNING_SERVICE_UNAVAILABLE');

    if (attempt.revision !== expectedRevision) return revisionConflict(attempt, level);
    const plan = planAnswer(attempt, level, request);
    if (plan.error === 'QUESTION_NOT_CURRENT') return revisionConflict(attempt, level);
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
        revision: { $eq: expectedRevision },
        catalogVersion: attempt.catalogVersion,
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
      progress: toProgressDto(progress)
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
    if (error.code !== 'QUESTION_NOT_CURRENT') throw error;

    // La escritura condicional falló y la transacción se abortó. Lee el estado
    // autorizado fuera de ese snapshot, después de comprobar el recibo.
    const receipt = await LearningAnswerRequest.findOne(receiptFilter).lean();
    if (receipt) return replay(receipt, request);
    const current = await LearningAttempt.findOne(ownerFilter).lean();
    if (!current) return failure(404, 'ATTEMPT_NOT_FOUND');
    const level = await loadLevel(current);
    return level ? revisionConflict(current, level) : failure(503, 'LEARNING_SERVICE_UNAVAILABLE');
  }
}

module.exports = { answerAttempt };
