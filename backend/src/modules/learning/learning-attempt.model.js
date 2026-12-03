const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');

const feedbackSchema = new mongoose.Schema({
  questionId: { type: String, required: true },
  optionId: { type: String, required: true },
  correct: { type: Boolean, required: true },
  text: { type: String, required: true }
}, { _id: false });

const attemptSchema = new mongoose.Schema({
  _id: { type: String, default: randomUUID },
  profileId: { type: mongoose.Schema.Types.ObjectId, required: true },
  levelId: { type: String, required: true },
  catalogVersion: { type: String, required: true },
  status: {
    type: String,
    enum: ['ACTIVE', 'PASSED', 'EXHAUSTED'],
    default: 'ACTIVE',
    required: true
  },
  questionIndex: { type: Number, min: 0, default: 0 },
  shieldsRemaining: { type: Number, min: 0, required: true },
  lastFeedback: { type: feedbackSchema, default: null },
  revision: { type: Number, min: 0, default: 0 }
}, { timestamps: true });

attemptSchema.index(
  { profileId: 1, levelId: 1 },
  { unique: true, partialFilterExpression: { status: 'ACTIVE' } }
);

attemptSchema.index({ profileId: 1, levelId: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model('LearningAttempt', attemptSchema, 'learning_attempts');
