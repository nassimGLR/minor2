const express = require('express');

const { promisePool } = require('../../db/pool');
const { jsonResponse } = require('../../utils/response');
const { sanitize } = require('../../utils/helpers');
const { getCurrentUser } = require('../../services/sessionService');

const router = express.Router();

router.all('/', async (req, res) => {
  const action = req.query?.action || 'list';

  try {
    if (action === 'list-user') {
      const playerId = Number(req.query?.playerId || 0);

      const [targetRows] = await promisePool.execute('SELECT id FROM users WHERE player_id = ? LIMIT 1', [playerId]);
      if (!targetRows.length) {
        return jsonResponse(res, { success: false, message: 'User not found' }, 404);
      }

      const targetUserId = targetRows[0].id;

      const [friends] = await promisePool.execute(
        `
          SELECT u.player_id, u.username, u.profile_picture, u.is_online, s.best_wpm
          FROM friends f
          JOIN users u ON (f.friend_id = u.id AND f.user_id = ?) OR (f.user_id = u.id AND f.friend_id = ?)
          LEFT JOIN user_stats s ON u.id = s.user_id
          WHERE f.status = 'accepted' AND u.id != ?
          ORDER BY u.is_online DESC, s.best_wpm DESC
        `,
        [targetUserId, targetUserId, targetUserId]
      );

      return jsonResponse(res, { success: true, friends });
    }

    const user = await getCurrentUser(req, false);
    if (!user) {
      return jsonResponse(res, { success: false, message: 'Authentication required' }, 401);
    }

    const userId = user.id;

    switch (action) {
      case 'pending-count': {
        const [rows] = await promisePool.execute('SELECT COUNT(*) AS count FROM friends WHERE friend_id = ? AND status = ?', [
          userId,
          'pending'
        ]);
        return jsonResponse(res, { success: true, count: Number(rows[0]?.count || 0) });
      }

      case 'pending': {
        const [requests] = await promisePool.execute(
          `
            SELECT u.id, u.player_id, u.username, u.profile_picture, f.created_at
            FROM friends f
            JOIN users u ON f.user_id = u.id
            WHERE f.friend_id = ? AND f.status = 'pending'
            ORDER BY f.created_at DESC
          `,
          [userId]
        );

        return jsonResponse(res, { success: true, requests });
      }

      case 'list': {
        const [friends] = await promisePool.execute(
          `
            SELECT u.id, u.player_id, u.username, u.profile_picture, u.is_online, u.last_active,
                   s.best_wpm, s.total_races
            FROM friends f
            JOIN users u ON (f.friend_id = u.id AND f.user_id = ?) OR (f.user_id = u.id AND f.friend_id = ?)
            LEFT JOIN user_stats s ON u.id = s.user_id
            WHERE f.status = 'accepted' AND u.id != ?
            ORDER BY u.is_online DESC, u.last_active DESC
          `,
          [userId, userId, userId]
        );

        const [pendingReceived] = await promisePool.execute(
          `
            SELECT u.id, u.player_id, u.username, u.profile_picture, f.created_at
            FROM friends f
            JOIN users u ON f.user_id = u.id
            WHERE f.friend_id = ? AND f.status = 'pending'
            ORDER BY f.created_at DESC
          `,
          [userId]
        );

        const [pendingSent] = await promisePool.execute(
          `
            SELECT u.id, u.player_id, u.username, u.profile_picture, f.created_at
            FROM friends f
            JOIN users u ON f.friend_id = u.id
            WHERE f.user_id = ? AND f.status = 'pending'
            ORDER BY f.created_at DESC
          `,
          [userId]
        );

        return jsonResponse(res, {
          success: true,
          friends,
          pendingReceived,
          pendingSent
        });
      }

      case 'add': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const targetPlayerId = Number(req.body?.playerId || 0);
        const targetUsername = req.body?.username ? sanitize(req.body.username) : null;

        let query;
        let value;
        if (targetUsername) {
          query = 'SELECT id, username FROM users WHERE username = ? LIMIT 1';
          value = targetUsername;
        } else {
          query = 'SELECT id, username FROM users WHERE player_id = ? LIMIT 1';
          value = targetPlayerId;
        }

        const [userRows] = await promisePool.execute(query, [value]);
        if (!userRows.length) {
          return jsonResponse(res, { success: false, message: 'User not found' }, 404);
        }

        const targetUser = userRows[0];
        if (targetUser.id === userId) {
          return jsonResponse(res, { success: false, message: 'Cannot add yourself' }, 400);
        }

        const [existingRows] = await promisePool.execute(
          'SELECT * FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
          [userId, targetUser.id, targetUser.id, userId]
        );

        if (existingRows.length) {
          const existing = existingRows[0];

          if (existing.status === 'accepted') {
            return jsonResponse(res, { success: false, message: `Already friends with ${targetUser.username}` }, 400);
          }

          if (existing.status === 'pending') {
            if (existing.user_id === targetUser.id) {
              await promisePool.execute('UPDATE friends SET status = ? WHERE id = ?', ['accepted', existing.id]);
              return jsonResponse(res, {
                success: true,
                message: `Friend request from ${targetUser.username} accepted!`
              });
            }

            return jsonResponse(res, { success: false, message: `Request already sent to ${targetUser.username}` }, 400);
          }
        }

        await promisePool.execute('INSERT INTO friends (user_id, friend_id, status) VALUES (?, ?, ?)', [
          userId,
          targetUser.id,
          'pending'
        ]);

        return jsonResponse(res, {
          success: true,
          message: `Friend request sent to ${targetUser.username}!`
        });
      }

      case 'accept': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const targetPlayerId = Number(req.body?.playerId || 0);
        const [targetRows] = await promisePool.execute('SELECT id FROM users WHERE player_id = ? LIMIT 1', [targetPlayerId]);

        if (!targetRows.length) {
          return jsonResponse(res, { success: false, message: 'User not found' }, 404);
        }

        const targetUserId = targetRows[0].id;

        const [result] = await promisePool.execute(
          `
            UPDATE friends
            SET status = 'accepted'
            WHERE user_id = ? AND friend_id = ? AND status = 'pending'
          `,
          [targetUserId, userId]
        );

        if (result.affectedRows === 0) {
          return jsonResponse(res, { success: false, message: 'No pending request found' }, 404);
        }

        return jsonResponse(res, { success: true, message: 'Friend request accepted' });
      }

      case 'remove': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const targetPlayerId = Number(req.body?.playerId || 0);
        const [targetRows] = await promisePool.execute('SELECT id FROM users WHERE player_id = ? LIMIT 1', [targetPlayerId]);

        if (!targetRows.length) {
          return jsonResponse(res, { success: false, message: 'User not found' }, 404);
        }

        const targetUserId = targetRows[0].id;

        await promisePool.execute(
          'DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
          [userId, targetUserId, targetUserId, userId]
        );

        return jsonResponse(res, { success: true, message: 'Removed' });
      }

      default:
        return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
    }
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

module.exports = router;
