const mongoose = require('mongoose');

async function getCompletedLevelIds(profileId) {
  const progress = await mongoose.connection.db.collection('child_progress').findOne(
    { _id: profileId },
    { projection: { completedLevelIds: 1 } }
  );

  return new Set(progress?.completedLevelIds ?? []);
}

function getLevelState(level, completedLevelIds) {
  if (completedLevelIds.has(level.id)) return 'COMPLETED';

  return level.requiresLevelIds.every(id => completedLevelIds.has(id))
    ? 'AVAILABLE'
    : 'LOCKED';
}

module.exports = { getCompletedLevelIds, getLevelState };
