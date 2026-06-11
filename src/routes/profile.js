const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const { promisePool } = require('../db/pool');
const { sanitize } = require('../utils/helpers');
const { jsonResponse, notAllowed } = require('../utils/response');
const { requireAuth } = require('../middleware/auth');
const { getCurrentUser } = require('../services/sessionService');
const { getUserAchievements } = require('../services/achievementsService');
const { getAllBadges } = require('../services/badgesService');
const { cropAnimatedGif } = require('../services/gifCropService');
const { env } = require('../config/env');

const router = express.Router();

const upload = multer({ storage: multer.memoryStorage() });
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

async function removeFileIfExists(filePath) {
  if (!filePath) return;
  if (fs.existsSync(filePath)) {
    await fs.promises.unlink(filePath);
  }
}

router.get('/get', async (req, res) => {
  const playerId = req.query?.id ? Number(req.query.id) : null;
  const username = req.query?.username ? sanitize(req.query.username) : null;

  try {
    const currentUser = await getCurrentUser(req, false);

    if (!playerId && !username) {
      if (!currentUser) {
        return jsonResponse(res, { success: false, message: 'Not authenticated' }, 401);
      }
    }

    const badgesMap = await getAllBadges();

    let userRows;
    if (username) {
      [userRows] = await promisePool.execute(
        `
          SELECT u.*, s.*
          FROM users u
          LEFT JOIN user_stats s ON u.id = s.user_id
          WHERE u.username = ?
          LIMIT 1
        `,
        [username]
      );
    } else {
      const lookupPlayerId = playerId || currentUser?.player_id;
      [userRows] = await promisePool.execute(
        `
          SELECT u.*, s.*
          FROM users u
          LEFT JOIN user_stats s ON u.id = s.user_id
          WHERE u.player_id = ?
          LIMIT 1
        `,
        [lookupPlayerId]
      );
    }

    if (!userRows.length) {
      return jsonResponse(res, { success: false, message: 'User not found' }, 404);
    }

    const user = userRows[0];
    const isSelf = Boolean(currentUser && currentUser.id === user.id);

    const [recentMatches] = await promisePool.execute(
      `
        SELECT match_id, wpm, accuracy, placement, game_mode, time_taken_ms, was_eliminated, created_at
        FROM match_history
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 10
      `,
      [user.id]
    );

    const [friendCountRows] = await promisePool.execute(
      "SELECT COUNT(*) AS count FROM friends WHERE (user_id = ? OR friend_id = ?) AND status = 'accepted'",
      [user.id, user.id]
    );

    const [commentsRows] = await promisePool.execute(
      `
        SELECT c.*, u.username, u.display_name, u.player_id, u.profile_picture,
               c.reply_to_id, r.username AS reply_to_username
        FROM profile_comments c
        JOIN users u ON c.commenter_id = u.id
        LEFT JOIN profile_comments pc ON c.reply_to_id = pc.id
        LEFT JOIN users r ON pc.commenter_id = r.id
        WHERE c.profile_user_id = ?
        ORDER BY c.created_at DESC
        LIMIT 20
      `,
      [user.id]
    );

    let friendshipStatus = null;
    if (currentUser && !isSelf) {
      const [friendshipRows] = await promisePool.execute(
        `
          SELECT status, user_id
          FROM friends
          WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
          LIMIT 1
        `,
        [currentUser.id, user.id, user.id, currentUser.id]
      );

      if (friendshipRows.length) {
        const friendship = friendshipRows[0];
        friendshipStatus = friendship.status;
        if (friendship.status === 'pending') {
          friendshipStatus = friendship.user_id === currentUser.id ? 'pending_sent' : 'pending_received';
        }
      }
    }

    const achievements = await getUserAchievements(user.id, promisePool);

    const [userBadgeRows] = await promisePool.execute(
      'SELECT badge_id, awarded_at FROM user_badges WHERE user_id = ? ORDER BY awarded_at ASC',
      [user.id]
    );

    const badges = userBadgeRows
      .filter((row) => badgesMap[row.badge_id])
      .map((row) => ({
        ...badgesMap[row.badge_id],
        id: row.badge_id
      }));

    const totalRaces = Number(user.total_races || 0);
    const wins = Number(user.wins || 0);
    const winRate = totalRaces > 0 ? Math.round((wins / totalRaces) * 1000) / 10 : 0;

    return jsonResponse(res, {
      success: true,
      isSelf,
      friendshipStatus,
      profile: {
        id: user.id,
        playerId: user.player_id,
        username: user.username,
        displayName: user.display_name || user.username,
        profilePicture: user.profile_picture,
        profileBanner: user.profile_banner || null,
        primaryColor: user.primary_color || '#1a1a2e',
        accentColor: user.accent_color || '#4f46e5',
        statusMessage: user.status_message || null,
        bio: user.bio,
        pronouns: user.pronouns,
        timezone: user.timezone || null,
        country: user.country || null,
        isAdmin: Boolean(user.is_admin),
        showAdminBadge: Boolean(user.show_admin_badge ?? 1),
        isOnline: Boolean(user.is_online),
        lastActive: user.last_active,
        createdAt: user.created_at,
        friendCount: Number(friendCountRows[0]?.count || 0),
        badges,
        stats: {
          totalRaces,
          wins,
          avgWpm: Math.round(Number(user.avg_wpm || 0) * 10) / 10,
          bestWpm: Number(user.best_wpm || 0),
          winRate,
          classicGames: Number(user.games_played_classic || 0),
          squidGames: Number(user.games_played_squidgame || 0),
          eliminations: Number(user.squidgame_eliminations || 0),
          currentStreak: Number(user.current_streak || 0),
          bestStreak: Number(user.best_streak || 0)
        },
        achievements,
        recentMatches,
        comments: commentsRows.map((comment) => ({
          id: comment.id,
          content: comment.content,
          createdAt: comment.created_at,
          replyToId: comment.reply_to_id ? Number(comment.reply_to_id) : null,
          replyToUsername: comment.reply_to_username || null,
          commenter: {
            playerId: comment.player_id,
            username: comment.username,
            displayName: comment.display_name || comment.username,
            profilePicture: comment.profile_picture
          }
        }))
      }
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.post('/update', requireAuth, async (req, res) => {
  const input = req.body || {};
  const updates = [];
  const params = [];

  try {
    if (Object.prototype.hasOwnProperty.call(input, 'displayName')) {
      const displayName = sanitize(input.displayName).slice(0, 50);
      updates.push('display_name = ?');
      params.push(displayName || null);
    }

    if (Object.prototype.hasOwnProperty.call(input, 'bio')) {
      const bio = sanitize(input.bio).slice(0, 500);
      updates.push('bio = ?');
      params.push(bio);
    }

    if (Object.prototype.hasOwnProperty.call(input, 'pronouns')) {
      const pronouns = sanitize(input.pronouns).slice(0, 50);
      updates.push('pronouns = ?');
      params.push(pronouns);
    }

    if (Object.prototype.hasOwnProperty.call(input, 'statusMessage')) {
      const status = sanitize(input.statusMessage).slice(0, 100);
      updates.push('status_message = ?');
      params.push(status || null);
    }

    if (Object.prototype.hasOwnProperty.call(input, 'primaryColor')) {
      const color = input.primaryColor;
      if (/^#[0-9A-Fa-f]{6}$/.test(color)) {
        updates.push('primary_color = ?');
        params.push(color);
      }
    }

    if (Object.prototype.hasOwnProperty.call(input, 'accentColor')) {
      const color = input.accentColor;
      if (/^#[0-9A-Fa-f]{6}$/.test(color)) {
        updates.push('accent_color = ?');
        params.push(color);
      }
    }

    if (Object.prototype.hasOwnProperty.call(input, 'timezone')) {
      const timezone = sanitize(input.timezone);
      if (timezone && Intl.supportedValuesOf('timeZone').includes(timezone)) {
        updates.push('timezone = ?');
        params.push(timezone);
      } else if (timezone === '') {
        updates.push('timezone = ?');
        params.push(null);
      }
    }

    if (Object.prototype.hasOwnProperty.call(input, 'country')) {
      const country = sanitize(input.country).toUpperCase().slice(0, 2);
      if (country && /^[A-Z]{2}$/.test(country)) {
        updates.push('country = ?');
        params.push(country);
      } else if (country === '' || input.country === '') {
        updates.push('country = ?');
        params.push(null);
      }
    }

    if (Object.prototype.hasOwnProperty.call(input, 'showAdminBadge')) {
      updates.push('show_admin_badge = ?');
      params.push(input.showAdminBadge ? 1 : 0);
    }

    if (!updates.length) {
      return jsonResponse(res, { success: false, message: 'No updates provided' }, 400);
    }

    params.push(req.user.id);
    await promisePool.execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

    return jsonResponse(res, { success: true, message: 'Profile updated' });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Update failed' }, 500);
  }
});

router.post('/avatar', requireAuth, upload.single('avatar'), async (req, res) => {
  try {
    if (!req.file) {
      return jsonResponse(res, { success: false, message: 'No file uploaded' }, 400);
    }

    if (req.file.size > env.MAX_AVATAR_SIZE) {
      return jsonResponse(res, { success: false, message: 'File too large (max 2MB)' }, 400);
    }

    if (!ALLOWED_IMAGE_TYPES.includes(req.file.mimetype)) {
      return jsonResponse(res, { success: false, message: 'Invalid file type' }, 400);
    }

    await fs.promises.mkdir(env.AVATARS_DIR, { recursive: true });

    const extension = ({
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/gif': 'gif',
      'image/webp': 'webp'
    })[req.file.mimetype];

    const filename = `avatar_${req.user.id}_${Math.floor(Date.now() / 1000)}.${extension}`;
    const targetPath = path.join(env.AVATARS_DIR, filename);

    const [rows] = await promisePool.execute('SELECT profile_picture FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    const oldPicture = rows[0]?.profile_picture;

    if (oldPicture) {
      await removeFileIfExists(path.join(env.AVATARS_DIR, path.basename(oldPicture)));
    }

    const outputBuffer =
      req.file.mimetype === 'image/gif' && req.body?.crop
        ? await cropAnimatedGif(req.file.buffer, req.body.crop, { outputWidth: 512, outputHeight: 512 })
        : req.file.buffer;

    await fs.promises.writeFile(targetPath, outputBuffer);

    const pictureUrl = `uploads/avatars/${filename}`;
    await promisePool.execute('UPDATE users SET profile_picture = ? WHERE id = ?', [pictureUrl, req.user.id]);

    return jsonResponse(res, { success: true, profilePicture: pictureUrl });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Database error' }, 500);
  }
});

router.post('/banner', requireAuth, upload.single('banner'), async (req, res) => {
  try {
    if (req.body?.action === 'clear') {
      const [rows] = await promisePool.execute('SELECT profile_banner FROM users WHERE id = ? LIMIT 1', [req.user.id]);
      const oldBanner = rows[0]?.profile_banner;

      if (oldBanner) {
        await removeFileIfExists(path.resolve(env.ROOT_DIR, oldBanner));
      }

      await promisePool.execute('UPDATE users SET profile_banner = NULL WHERE id = ?', [req.user.id]);
      return jsonResponse(res, { success: true, message: 'Banner removed' });
    }

    if (!req.file) {
      return jsonResponse(res, { success: false, message: 'No file uploaded' }, 400);
    }

    if (!ALLOWED_IMAGE_TYPES.includes(req.file.mimetype)) {
      return jsonResponse(res, { success: false, message: 'Invalid file type. Use JPG, PNG, GIF, or WebP' }, 400);
    }

    if (req.file.size > env.MAX_BANNER_SIZE) {
      return jsonResponse(res, { success: false, message: 'File too large. Maximum 5MB' }, 400);
    }

    await fs.promises.mkdir(env.BANNERS_DIR, { recursive: true });

    const [rows] = await promisePool.execute('SELECT profile_banner FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    const oldBanner = rows[0]?.profile_banner;
    if (oldBanner) {
      await removeFileIfExists(path.resolve(env.ROOT_DIR, oldBanner));
    }

    const extension =
      req.file.mimetype === 'image/gif' ? 'gif' : (path.extname(req.file.originalname).replace('.', '') || 'png').toLowerCase();
    const filename = `banner_${req.user.id}_${Math.floor(Date.now() / 1000)}.${extension}`;
    const targetPath = path.join(env.BANNERS_DIR, filename);
    const relativePath = `uploads/banners/${filename}`;

    const outputBuffer =
      req.file.mimetype === 'image/gif' && req.body?.crop
        ? await cropAnimatedGif(req.file.buffer, req.body.crop, { outputWidth: 1500, outputHeight: 300 })
        : req.file.buffer;

    await fs.promises.writeFile(targetPath, outputBuffer);
    await promisePool.execute('UPDATE users SET profile_banner = ? WHERE id = ?', [relativePath, req.user.id]);

    return jsonResponse(res, {
      success: true,
      message: 'Banner uploaded successfully',
      bannerUrl: relativePath
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Failed to save file' }, 500);
  }
});

router.all('/update', (req, res, next) => (req.method === 'POST' ? next() : notAllowed(res)));
router.all('/avatar', (req, res, next) => (req.method === 'POST' ? next() : notAllowed(res)));
router.all('/banner', (req, res, next) => (req.method === 'POST' ? next() : notAllowed(res)));

module.exports = router;
