const express = require('express');
const {
  requireCompletedChildSetup
} = require('../profiles/child-auth.middleware');
const ChildProgress = require('./child-progress.model');

const router = express.Router();

router.get('/me/progress', requireCompletedChildSetup, async (req, res, next) => {
  try {
    const progress = await ChildProgress.findById(req.childProfile._id)
      .select('xp gems completedLevelIds -_id')
      .lean();

    return res.json({
      progress: progress ?? { xp: 0, gems: 0, completedLevelIds: [] }
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
