const mongoose = require('mongoose');

const requestSchema = new mongoose.Schema({
  questionId: { type: String, required: true },
  optionId: { type: String, required: true },
  expectedRevision: { type: Number, min: 0, required: true, validate: Number.isSafeInteger }
}, { _id: false });

const answerRequestSchema = new mongoose.Schema({
  profileId: { type: mongoose.Schema.Types.ObjectId, required: true },
  attemptId: { type: String, required: true },
  requestId: { type: String, required: true },
  request: { type: requestSchema, required: true },
  httpStatus: { type: Number, required: true },
  result: { type: mongoose.Schema.Types.Mixed, required: true }
}, { timestamps: true });

answerRequestSchema.index(
  { profileId: 1, attemptId: 1, requestId: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  'LearningAnswerRequest',
  answerRequestSchema,
  'learning_answer_requests'
);
