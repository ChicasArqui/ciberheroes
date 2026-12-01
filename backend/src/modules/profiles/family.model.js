const mongoose = require('mongoose');

const familySchema = new mongoose.Schema({
  familyCode: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true,
    match: /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/
  },
  active: {
    type: Boolean,
    default: true
  }
}, { timestamps: true });

module.exports = mongoose.model('Family', familySchema);
