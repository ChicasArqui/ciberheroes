
const mongoose = require('mongoose');
const { CHILD_AVATAR_IDS } = require('./child-profile.constants');

const childProfileSchema = new mongoose.Schema({
  familyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Family',
    required: true,
    index: true
  },
  nickname: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 20
  },
  avatarId: {
    type: String,
    required: true,
    trim: true,
    enum: CHILD_AVATAR_IDS
  },
  pinHash: {
    type: String,
    required: true,
    select: false
  },
  temporaryPinExpiresAt: {
    type: Date,
    default: null
  },
  temporaryPinFingerprint: {
    type: String,
    select: false
  },
  authVersion: {
    type: Number,
    default: 0,
    min: 0
  },
  profileVersion: {
    type: Number,
    default: 0,
    min: 0
  },
  mustChangePin: {
    type: Boolean,
    default: true,
    required: true
  }
}, { timestamps: true });

childProfileSchema.index(
  { familyId: 1, temporaryPinFingerprint: 1 },
  {
    unique: true,
    name: 'uniq_family_active_temporary_pin',
    partialFilterExpression: {
      mustChangePin: true,
      temporaryPinFingerprint: { $type: 'string' }
    }
  }
);

module.exports = mongoose.model('ChildProfile', childProfileSchema);
