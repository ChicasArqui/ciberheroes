const mongoose = require('mongoose');

function progressCounter() {
  return {
    type: Number,
    required: true,
    default: 0,
    min: 0,
    validate: Number.isSafeInteger
  };
}

const childProgressSchema = new mongoose.Schema({
  _id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ChildProfile',
    required: true
  },
  xp: progressCounter(),
  gems: progressCounter(),
  completedLevelIds: {
    type: [String],
    required: true,
    default: []
  },
  ownedAccessoryIds: {
    type: [String],
    required: true,
    default: []
  },
  revision: progressCounter()
}, {
  collection: 'child_progress',
  timestamps: true,
  autoIndex: false
});

module.exports = mongoose.model('ChildProgress', childProgressSchema);
