const mongoose = require('mongoose');

const passwordResetTokenSchema = new mongoose.Schema({
  guardianId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Guardian',
    required: true
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true,
    select: false
  },
  expiresAt: {
    type: Date,
    required: true
  },
  usedAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
passwordResetTokenSchema.index({ guardianId: 1, usedAt: 1 });

module.exports = mongoose.model('GuardianPasswordResetToken', passwordResetTokenSchema);
