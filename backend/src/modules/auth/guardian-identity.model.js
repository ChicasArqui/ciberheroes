const mongoose = require('mongoose');

const guardianIdentitySchema = new mongoose.Schema({
  provider: {
    type: String,
    enum: ['google', 'facebook'],
    required: true
  },
  providerId: {
    type: String,
    required: true
  },
  guardianId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Guardian',
    required: true
  }
}, { timestamps: true });

guardianIdentitySchema.index({ provider: 1, providerId: 1 }, { unique: true });
guardianIdentitySchema.index({ guardianId: 1 });

module.exports = mongoose.model('GuardianIdentity', guardianIdentitySchema);
