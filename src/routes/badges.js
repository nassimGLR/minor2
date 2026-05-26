const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const { promisePool } = require('../db/pool');
const { jsonResponse } = require('../utils/response');
const { sanitize } = require('../utils/helpers');
const { getAllBadges, DEFAULT_BADGES } = require('../services/badgesService');
const { getCurrentUser } = require('../services/sessionService');
const { env } = require('../config/env');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_BADGE_SIZE
  }
});

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

async function requireAdminUser(req, res) {
  const user = await getCurrentUser(req, false);
  if (!user) {
    jsonResponse(res, { success: false, message: 'Authentication required' }, 401);
    return null;
  }
  if (!user.is_admin) {
    jsonResponse(res, { success: false, message: 'Admin only' }, 403);
    return null;
  }
  return user;
}

router.get('/', async (req, res) => {
  const action = req.query?.action || 'list';

  try {
    const badges = await getAllBadges();

    switch (action) {
      case 'list':
        return jsonResponse(res, { success: true, badges });

      case 'user': {
        const playerId = Number(req.query?.playerId || 0);
        const [rows] = await promisePool.execute(
          `
            SELECT ub.badge_id, ub.awarded_at
            FROM user_badges ub
            JOIN users u ON ub.user_id = u.id
            WHERE u.player_id = ?
            ORDER BY ub.awarded_at ASC
          `,
          [playerId]
        );

        const result = rows
          .filter((row) => badges[row.badge_id])
          .map((row) => ({
            ...badges[row.badge_id],
            id: row.badge_id,
            awardedAt: row.awarded_at
          }));

        return jsonResponse(res, { success: true, badges: result });
      }

      default:
        return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
    }
  } catch (error) {
    return jsonResponse(res, { success: false, message: `Server error: ${error.message}` }, 500);
  }
});

router.post('/', upload.single('icon'), async (req, res) => {
  const action = req.query?.action || 'list';

  try {
    const badges = await getAllBadges();

    switch (action) {
      case 'award': {
        const currentUser = await requireAdminUser(req, res);
        if (!currentUser) return;

        const playerId = Number(req.body?.playerId || 0);
        const badgeId = sanitize(req.body?.badgeId || '');

        if (!badges[badgeId]) {
          return jsonResponse(res, { success: false, message: 'Invalid badge' }, 400);
        }

        const [users] = await promisePool.execute('SELECT id, username FROM users WHERE player_id = ? LIMIT 1', [playerId]);
        const user = users[0];
        if (!user) {
          return jsonResponse(res, { success: false, message: 'User not found' }, 404);
        }

        try {
          await promisePool.execute('INSERT INTO user_badges (user_id, badge_id, awarded_by) VALUES (?, ?, ?)', [
            user.id,
            badgeId,
            currentUser.id
          ]);

          return jsonResponse(res, {
            success: true,
            message: `Awarded ${badges[badgeId].name} badge to ${user.username}`
          });
        } catch (error) {
          if (String(error.message).toLowerCase().includes('duplicate')) {
            return jsonResponse(res, { success: false, message: 'User already has this badge' }, 400);
          }
          throw error;
        }
      }

      case 'revoke': {
        const currentUser = await requireAdminUser(req, res);
        if (!currentUser) return;

        const playerId = Number(req.body?.playerId || 0);
        const badgeId = sanitize(req.body?.badgeId || '');

        await promisePool.execute(
          `
            DELETE ub FROM user_badges ub
            JOIN users u ON ub.user_id = u.id
            WHERE u.player_id = ? AND ub.badge_id = ?
          `,
          [playerId, badgeId]
        );

        return jsonResponse(res, { success: true, message: 'Badge revoked' });
      }

      case 'create': {
        const currentUser = await requireAdminUser(req, res);
        if (!currentUser) return;

        if (!req.file) {
          return jsonResponse(res, { success: false, message: 'Badge icon required' }, 400);
        }

        const badgeId = sanitize(req.body?.badgeId || '');
        const name = sanitize(req.body?.name || '');
        const color = sanitize(req.body?.color || '#ffffff');

        if (!badgeId || !name) {
          return jsonResponse(res, { success: false, message: 'Badge ID and name required' }, 400);
        }

        if (!/^[a-z0-9_]+$/.test(badgeId)) {
          return jsonResponse(res, { success: false, message: 'Badge ID: lowercase letters, numbers, underscores only' }, 400);
        }

        if (badges[badgeId]) {
          return jsonResponse(res, { success: false, message: 'Badge ID already exists' }, 400);
        }

        if (!ALLOWED_TYPES.includes(req.file.mimetype)) {
          return jsonResponse(res, { success: false, message: 'Invalid file type. Use PNG, JPG, GIF, or WebP' }, 400);
        }

        if (req.file.size > env.MAX_BADGE_SIZE) {
          return jsonResponse(res, { success: false, message: 'File too large. Max 500KB' }, 400);
        }

        await fs.promises.mkdir(env.BADGES_DIR, { recursive: true });

        const extension = (path.extname(req.file.originalname).replace('.', '') || 'png').toLowerCase();
        const filename = `${badgeId}.${extension}`;
        const targetPath = path.join(env.BADGES_DIR, filename);

        await fs.promises.writeFile(targetPath, req.file.buffer);

        const iconUrl = `uploads/badges/${filename}`;
        await promisePool.execute(
          'INSERT INTO custom_badges (badge_id, name, icon_url, color, created_by) VALUES (?, ?, ?, ?, ?)',
          [badgeId, name, iconUrl, color, currentUser.id]
        );

        return jsonResponse(res, {
          success: true,
          message: `Created badge: ${name}`,
          badge: {
            id: badgeId,
            name,
            icon: iconUrl,
            color,
            type: 'image'
          }
        });
      }

      case 'delete': {
        const currentUser = await requireAdminUser(req, res);
        if (!currentUser) return;

        const badgeId = sanitize(req.body?.badgeId || '');

        if (DEFAULT_BADGES[badgeId]) {
          return jsonResponse(res, { success: false, message: 'Cannot delete default badges' }, 400);
        }

        const [rows] = await promisePool.execute('SELECT icon_url FROM custom_badges WHERE badge_id = ? LIMIT 1', [badgeId]);
        if (rows.length) {
          const filePath = path.resolve(env.ROOT_DIR, rows[0].icon_url);
          if (fs.existsSync(filePath)) {
            await fs.promises.unlink(filePath);
          }

          await promisePool.execute('DELETE FROM custom_badges WHERE badge_id = ?', [badgeId]);
          await promisePool.execute('DELETE FROM user_badges WHERE badge_id = ?', [badgeId]);
        }

        return jsonResponse(res, { success: true, message: 'Badge deleted' });
      }

      default:
        return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
    }
  } catch (error) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return jsonResponse(res, { success: false, message: 'File too large. Max 500KB' }, 400);
    }

    return jsonResponse(res, { success: false, message: `Server error: ${error.message}` }, 500);
  }
});

module.exports = router;
