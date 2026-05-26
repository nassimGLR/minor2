const express = require('express');

const { promisePool } = require('../../db/pool');
const { jsonResponse } = require('../../utils/response');
const { sanitize } = require('../../utils/helpers');
const { getCurrentUser } = require('../../services/sessionService');

const router = express.Router();

router.all('/', async (req, res) => {
  const action = req.query?.action || 'list';

  try {
    switch (action) {
      case 'list': {
        const playerId = Number(req.query?.playerId || 0);

        const [profileRows] = await promisePool.execute('SELECT id FROM users WHERE player_id = ? LIMIT 1', [playerId]);
        if (!profileRows.length) {
          return jsonResponse(res, { success: false, message: 'User not found' }, 404);
        }

        const profileUserId = profileRows[0].id;

        const [comments] = await promisePool.execute(
          `
            SELECT c.*, u.username, u.player_id, u.profile_picture,
                   r.username AS reply_to_username
            FROM profile_comments c
            JOIN users u ON c.commenter_id = u.id
            LEFT JOIN profile_comments pc ON c.reply_to_id = pc.id
            LEFT JOIN users r ON pc.commenter_id = r.id
            WHERE c.profile_user_id = ?
            ORDER BY c.created_at DESC
            LIMIT 50
          `,
          [profileUserId]
        );

        return jsonResponse(res, {
          success: true,
          comments: comments.map((comment) => ({
            id: comment.id,
            content: comment.content,
            createdAt: comment.created_at,
            replyToId: comment.reply_to_id ? Number(comment.reply_to_id) : null,
            replyToUsername: comment.reply_to_username || null,
            commenter: {
              playerId: comment.player_id,
              username: comment.username,
              profilePicture: comment.profile_picture
            }
          }))
        });
      }

      case 'add': {
        const user = await getCurrentUser(req, false);
        if (!user) {
          return jsonResponse(res, { success: false, message: 'Authentication required' }, 401);
        }

        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const playerId = Number(req.body?.playerId || 0);
        const content = sanitize(req.body?.content || '');
        let replyToId = req.body?.replyToId ? Number(req.body.replyToId) : null;

        if (content.length < 1 || content.length > 500) {
          return jsonResponse(res, { success: false, message: 'Comment must be 1-500 characters' }, 400);
        }

        const [profileRows] = await promisePool.execute('SELECT id FROM users WHERE player_id = ? LIMIT 1', [playerId]);
        if (!profileRows.length) {
          return jsonResponse(res, { success: false, message: 'User not found' }, 404);
        }

        const profileUserId = profileRows[0].id;

        let replyToUsername = null;
        if (replyToId) {
          const [replyRows] = await promisePool.execute(
            `
              SELECT c.id, u.username
              FROM profile_comments c
              JOIN users u ON c.commenter_id = u.id
              WHERE c.id = ? AND c.profile_user_id = ?
              LIMIT 1
            `,
            [replyToId, profileUserId]
          );

          if (!replyRows.length) {
            replyToId = null;
          } else {
            replyToUsername = replyRows[0].username;
          }
        }

        const [insertResult] = await promisePool.execute(
          'INSERT INTO profile_comments (profile_user_id, commenter_id, reply_to_id, content) VALUES (?, ?, ?, ?)',
          [profileUserId, user.id, replyToId, content]
        );

        return jsonResponse(res, {
          success: true,
          comment: {
            id: insertResult.insertId,
            content,
            createdAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
            replyToId,
            replyToUsername,
            commenter: {
              playerId: user.player_id,
              username: user.username,
              profilePicture: user.profile_picture
            }
          }
        });
      }

      case 'delete': {
        const user = await getCurrentUser(req, false);
        if (!user) {
          return jsonResponse(res, { success: false, message: 'Authentication required' }, 401);
        }

        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const commentId = Number(req.body?.commentId || 0);

        const [commentRows] = await promisePool.execute(
          `
            SELECT c.*, u.player_id AS profile_player_id
            FROM profile_comments c
            JOIN users u ON c.profile_user_id = u.id
            WHERE c.id = ?
            LIMIT 1
          `,
          [commentId]
        );

        if (!commentRows.length) {
          return jsonResponse(res, { success: false, message: 'Comment not found' }, 404);
        }

        const comment = commentRows[0];
        const canDelete = comment.commenter_id === user.id || comment.profile_user_id === user.id || Boolean(user.is_admin);

        if (!canDelete) {
          return jsonResponse(res, { success: false, message: 'Not authorized' }, 403);
        }

        await promisePool.execute('DELETE FROM profile_comments WHERE id = ?', [commentId]);
        return jsonResponse(res, { success: true });
      }

      default:
        return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
    }
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

module.exports = router;
