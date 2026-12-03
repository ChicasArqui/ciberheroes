const mongoose = require('mongoose');

function toProgressDto(progress) {
  return {
    xp: progress?.xp ?? 0,
    gems: progress?.gems ?? 0,
    completedLevelIds: progress?.completedLevelIds ?? []
  };
}

async function getLearningProgress(profileId) {
  const progress = await mongoose.connection.db.collection('child_progress').findOne(
    { _id: profileId },
    { projection: { xp: 1, gems: 1, completedLevelIds: 1 } }
  );
  return toProgressDto(progress);
}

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

module.exports = { getLearningProgress, getCompletedLevelIds, getLevelState, toProgressDto };
