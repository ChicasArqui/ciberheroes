const Guardian = require('./guardian.model');
const GuardianIdentity = require('./guardian-identity.model');
const PasswordResetToken = require('./password-reset-token.model');
const Family = require('../profiles/family.model');
const ChildProfile = require('../profiles/child-profile.model');

async function ensureAuthIndexes() {
  await Promise.all([
    Guardian.createIndexes(),
    GuardianIdentity.createIndexes(),
    PasswordResetToken.createIndexes(),
    Family.createIndexes(),
    ChildProfile.createIndexes()
  ]);
}

module.exports = { ensureAuthIndexes };
