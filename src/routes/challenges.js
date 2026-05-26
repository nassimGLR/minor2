const express = require('express');

const { promisePool } = require('../db/pool');
const { jsonResponse } = require('../utils/response');
const { sanitize, generateUUID } = require('../utils/helpers');
const { getCurrentUser } = require('../services/sessionService');
const { getRandomText } = require('../services/randomText');

const router = express.Router();

router.all('/', async (req, res) => {
  const user = await getCurrentUser(req, false);
  if (!user) {
    return jsonResponse(res, { success: false, message: 'Authentication required' }, 401);
  }

  const action = req.query?.action || 'list';
  const userId = user.id;

  try {
    await promisePool.query("UPDATE challenges SET status = 'expired' WHERE status = 'pending' AND expires_at < NOW()");

    await promisePool.query(
      `
        UPDATE challenges c
        JOIN users u ON c.challenged_id = u.id
        SET c.status = 'expired'
        WHERE c.status = 'pending'
          AND u.last_active < DATE_SUB(NOW(), INTERVAL 5 MINUTE)
      `
    );

    await promisePool.query(
      `
        UPDATE challenges c
        LEFT JOIN matches m ON c.match_id = m.match_id
        SET c.status = 'finished'
        WHERE c.status = 'accepted'
          AND (m.match_id IS NULL OR m.status = 'finished')
      `
    );

    await promisePool.query(
      `
        UPDATE challenges c
        JOIN matches m ON c.match_id = m.match_id
        SET c.status = 'expired'
        WHERE c.status = 'accepted'
          AND m.status = 'waiting'
          AND NOT EXISTS (
            SELECT 1 FROM match_players mp
            WHERE mp.match_id = m.match_id
              AND mp.is_ai = 0
              AND mp.last_ping > DATE_SUB(NOW(), INTERVAL 30 SECOND)
          )
      `
    );

    switch (action) {
      case 'count': {
        const [rows] = await promisePool.execute(
          "SELECT COUNT(*) AS count FROM challenges WHERE challenged_id = ? AND status = 'pending'",
          [userId]
        );
        return jsonResponse(res, { success: true, count: Number(rows[0]?.count || 0) });
      }

      case 'list': {
        const [rows] = await promisePool.execute(
          `
            SELECT c.*, u1.username AS challenger_username, u1.player_id AS challenger_player_id,
                   u2.username AS challenged_username, u2.player_id AS challenged_player_id,
                   m.status AS match_status
            FROM challenges c
            JOIN users u1 ON c.challenger_id = u1.id
            JOIN users u2 ON c.challenged_id = u2.id
            LEFT JOIN matches m ON c.match_id = m.match_id
            WHERE (c.challenged_id = ? OR c.challenger_id = ?)
              AND c.status IN ('pending', 'accepted')
            ORDER BY c.created_at DESC
          `,
          [userId, userId]
        );

        const formatted = [];
        for (const row of rows) {
          if (row.status === 'accepted' && ['finished', 'racing'].includes(row.match_status)) {
            await promisePool.execute("UPDATE challenges SET status = 'finished' WHERE id = ?", [row.id]);
            continue;
          }

          formatted.push({
            id: row.id,
            challenger_username: row.challenger_username,
            challenger_player_id: row.challenger_player_id,
            challenged_username: row.challenged_username,
            challenged_player_id: row.challenged_player_id,
            game_mode: row.game_mode,
            status: row.status,
            match_id: row.match_id,
            match_status: row.match_status,
            type: row.challenged_id === userId ? 'received' : 'sent',
            created_at: row.created_at
          });
        }

        return jsonResponse(res, { success: true, challenges: formatted });
      }

      case 'send': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const targetPlayerId = Number(req.body?.playerId || 0);
        let gameMode = req.body?.gameMode ? sanitize(req.body.gameMode) : 'classic';
        if (!['classic', 'squidgame'].includes(gameMode)) {
          gameMode = 'classic';
        }

        const [targetRows] = await promisePool.execute(
          'SELECT id, username, is_online, last_active FROM users WHERE player_id = ? LIMIT 1',
          [targetPlayerId]
        );

        if (!targetRows.length) {
          return jsonResponse(res, { success: false, message: 'User not found' }, 404);
        }

        const targetUser = targetRows[0];

        if (targetUser.id === userId) {
          return jsonResponse(res, { success: false, message: 'Cannot challenge yourself' }, 400);
        }

        const lastActive = new Date(targetUser.last_active).getTime();
        const fiveMinutesAgo = Date.now() - 300000;
        if (!lastActive || lastActive < fiveMinutesAgo) {
          return jsonResponse(res, { success: false, message: `${targetUser.username} is offline` }, 400);
        }

        const [friendRows] = await promisePool.execute(
          `
            SELECT id
            FROM friends
            WHERE ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))
              AND status = 'accepted'
            LIMIT 1
          `,
          [userId, targetUser.id, targetUser.id, userId]
        );

        if (!friendRows.length) {
          return jsonResponse(res, { success: false, message: 'You can only challenge friends' }, 400);
        }

        const [existingRows] = await promisePool.execute(
          `
            SELECT id, status, expires_at
            FROM challenges
            WHERE ((challenger_id = ? AND challenged_id = ?) OR (challenger_id = ? AND challenged_id = ?))
              AND (
                status = 'pending'
                OR (status IN ('expired', 'declined') AND created_at > DATE_SUB(NOW(), INTERVAL 2 MINUTE))
              )
            ORDER BY created_at DESC
            LIMIT 1
          `,
          [userId, targetUser.id, targetUser.id, userId]
        );

        if (existingRows.length) {
          const existing = existingRows[0];
          if (existing.status === 'pending') {
            return jsonResponse(res, { success: false, message: 'Challenge already pending with this user' }, 400);
          }
          if (existing.status === 'accepted') {
            return jsonResponse(res, { success: false, message: 'Challenge already accepted - check notifications' }, 400);
          }
          return jsonResponse(res, { success: false, message: 'Please wait a moment before sending another challenge' }, 400);
        }

        await promisePool.execute(
          `
            INSERT INTO challenges (challenger_id, challenged_id, game_mode, expires_at)
            VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))
          `,
          [userId, targetUser.id, gameMode]
        );

        return jsonResponse(res, {
          success: true,
          message: `Challenge sent to ${targetUser.username}!`
        });
      }

      case 'accept': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const challengeId = Number(req.body?.challengeId || 0);

        const [rows] = await promisePool.execute(
          `
            SELECT c.*, u.username AS challenger_username
            FROM challenges c
            JOIN users u ON c.challenger_id = u.id
            WHERE c.id = ? AND c.challenged_id = ? AND c.status = 'pending'
            LIMIT 1
          `,
          [challengeId, userId]
        );

        if (!rows.length) {
          return jsonResponse(res, { success: false, message: 'Challenge not found or expired' }, 404);
        }

        const challenge = rows[0];
        const matchId = generateUUID();
        const text = getRandomText('sentences');

        await promisePool.execute(
          `
            INSERT INTO matches (match_id, game_mode, text_content, status, is_private, max_players, wait_until)
            VALUES (?, ?, ?, 'waiting', 1, 2, DATE_ADD(NOW(), INTERVAL 60 SECOND))
          `,
          [matchId, challenge.game_mode, text]
        );

        await promisePool.execute(
          `
            INSERT INTO match_players (match_id, user_id, session_id, username, is_ai, last_ping)
            VALUES (?, ?, ?, ?, 0, NOW())
          `,
          [matchId, userId, req.sessionID, user.username]
        );

        await promisePool.execute(
          `
            INSERT INTO match_players (match_id, user_id, session_id, username, is_ai, last_ping)
            VALUES (?, ?, ?, ?, 0, NOW())
          `,
          [matchId, challenge.challenger_id, `challenge_${challengeId}`, challenge.challenger_username]
        );

        await promisePool.execute("UPDATE challenges SET status = 'accepted', match_id = ? WHERE id = ?", [matchId, challengeId]);

        return jsonResponse(res, {
          success: true,
          matchId,
          gameMode: challenge.game_mode,
          message: 'Challenge accepted! Starting match...'
        });
      }

      case 'decline': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const challengeId = Number(req.body?.challengeId || 0);

        await promisePool.execute(
          "UPDATE challenges SET status = 'declined' WHERE id = ? AND challenged_id = ? AND status = 'pending'",
          [challengeId, userId]
        );

        return jsonResponse(res, { success: true, message: 'Challenge declined' });
      }

      case 'cancel': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const challengeId = Number(req.body?.challengeId || 0);

        await promisePool.execute(
          "UPDATE challenges SET status = 'expired' WHERE id = ? AND challenger_id = ? AND status = 'pending'",
          [challengeId, userId]
        );

        return jsonResponse(res, { success: true, message: 'Challenge cancelled' });
      }

      default:
        return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
    }
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

module.exports = router;
