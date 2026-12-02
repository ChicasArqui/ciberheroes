const express = require('express');
const mongoose = require('mongoose');
const { requireCompletedChildSetup } = require('../profiles/child-auth.middleware');

const router = express.Router();

router.get('/modules', requireCompletedChildSetup, async (req, res, next) => {
  try {
    const catalog = await mongoose.connection.db
      .collection('learning_catalogs')
      .findOne(
        { publishedAt: { $exists: true } },
        { sort: { publishedAt: -1, _id: -1 } }
      );

    if (!catalog) {
      return res.status(503).json({ error: 'LEARNING_SERVICE_UNAVAILABLE' });
    }

    const modules = catalog.modules
      .sort((a, b) => a.order - b.order)
      .map(module => ({
        id: module.id,
        title: module.title,
        order: module.order,
        levels: module.levels
          .sort((a, b) => a.order - b.order)
          .map(level => ({
            id: level.id,
            title: level.title,
            order: level.order,
            state: level.requiresLevelIds.length === 0 ? 'AVAILABLE' : 'LOCKED'
          }))
      }));

    return res.json({ catalogVersion: catalog._id, modules });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
