const express = require('express');

const { jsonResponse } = require('../utils/response');
const { ACHIEVEMENTS, getUserAchievements } = require('../services/achievementsService');
const { promisePool } = require('../db/pool');
const { getCurrentUser } = require('../services/sessionService');

const router = express.Router();

router.get('/', async (req, res) => {
  const action = req.query?.action || 'list';

  try {
    if (action === 'list') {
      return jsonResponse(res, { success: true, achievements: ACHIEVEMENTS });
    }

    if (action === 'user') {
      const user = await getCurrentUser(req, false);
      if (!user) {
        return jsonResponse(res, { success: false, message: 'Authentication required' }, 401);
      }

      const achievements = await getUserAchievements(user.id, promisePool);
      return jsonResponse(res, { success: true, achievements });
    }

    return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

module.exports = router;
