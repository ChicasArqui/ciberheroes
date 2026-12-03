const express = require('express');
const {
  requireCompletedChildSetup
} = require('../profiles/child-auth.middleware');
const { getLearningProgress } = require('../learning/learning-progress');

const router = express.Router();

router.get('/me/progress', requireCompletedChildSetup, async (req, res, next) => {
  try {
    const progress = await getLearningProgress(req.childProfile._id);
    return res.json({ progress });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
