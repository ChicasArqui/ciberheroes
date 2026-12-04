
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
  nicknameNormalized: {
    type: String,
    required: true,
    select: false
  },
  avatarId: {
    type: String,
    required: true,
    trim: true,
    enum: CHILD_AVATAR_IDS
  },
  scale: {
    type: Number,
    default: 1,
    enum: [0.8, 1, 1.2]
  },
  equippedAccessoryId: {
    type: String,
    default: null
  },
  equippedAccessoryPosition: {
    type: new mongoose.Schema({
      x: { type: Number, min: 5, max: 95, default: 50 },
      y: { type: Number, min: 5, max: 95, default: 25 }
    }, { _id: false }),
    default: () => ({ x: 50, y: 25 })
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
  active: {
    type: Boolean,
    default: true,
    required: true
  },
  pinVersion: {
    type: Number,
    default: 1,
    min: 1,
    required: true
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
}, { timestamps: true, autoIndex: false });

childProfileSchema.index(
  { familyId: 1, nicknameNormalized: 1 },
  {
    unique: true,
    name: 'uniq_active_family_nickname_normalized',
    partialFilterExpression: {
      active: true
    }
  }
);

module.exports = mongoose.model('ChildProfile', childProfileSchema);
