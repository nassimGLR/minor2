const express = require('express');
const bcrypt = require('bcryptjs');

const { promisePool, withTransaction } = require('../db/pool');
const { sanitize } = require('../utils/helpers');
const { jsonResponse, notAllowed } = require('../utils/response');
const { cleanupSessions, getOnlineCount, getActiveMatchCount, getCurrentUser, updateSession } = require('../services/sessionService');
const { isDbUnavailable } = require('../utils/db');

const router = express.Router();

function normalizeBcryptHash(hash) {
  if (typeof hash !== 'string') {
    return hash;
  }
  if (hash.startsWith('$2y$')) {
    return `$2a$${hash.slice(4)}`;
  }
  return hash;
}

router.post('/register', async (req, res) => {
  const username = (req.body?.username ? sanitize(req.body.username) : '').toLowerCase();
  const password = req.body?.password || '';

  const errors = [];
  if (username.length < 3 || username.length > 20) errors.push('Username must be 3-20 characters');
  if (!/^[a-z0-9_]+$/.test(username)) errors.push('Username: lowercase letters, numbers, underscores only');
  if (password.length < 6) errors.push('Password must be 6+ characters');

  if (errors.length > 0) {
    return jsonResponse(res, { success: false, message: errors[0] }, 400);
  }

  try {
    const result = await withTransaction(async (connection) => {
      const [existsRows] = await connection.execute('SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1', [username]);
      if (existsRows.length) {
        return { duplicate: true };
      }

      const [playerIdRows] = await connection.query('SELECT COALESCE(MAX(player_id), 0) + 1 AS next_player_id FROM users');
      const playerId = Number(playerIdRows[0]?.next_player_id || 1);

      const passwordHash = await bcrypt.hash(password, 10);
      const [insertResult] = await connection.execute('INSERT INTO users (player_id, username, password_hash) VALUES (?, ?, ?)', [
        playerId,
        username,
        passwordHash
      ]);

      const userId = insertResult.insertId;
      await connection.execute('INSERT INTO user_stats (user_id) VALUES (?)', [userId]);

      return {
        duplicate: false,
        userId,
        playerId,
        username
      };
    });

    if (result.duplicate) {
      return jsonResponse(res, { success: false, message: 'Username already taken' }, 400);
    }

    req.session.user_id = result.userId;
    await updateSession(req, result.userId);

    return jsonResponse(
      res,
      {
        success: true,
        user: {
          id: result.userId,
          playerId: result.playerId,
          username: result.username
        }
      },
      201
    );
  } catch (error) {
    return jsonResponse(res, { success: false, message: `Registration failed: ${error.message}` }, 500);
  }
});

router.post('/login', async (req, res) => {
  const username = req.body?.username ? sanitize(req.body.username) : '';
  const password = req.body?.password || '';

  if (!username || !password) {
    return jsonResponse(res, { success: false, message: 'Username and password required' }, 400);
  }

  try {
    const [userRows] = await promisePool.execute('SELECT * FROM users WHERE username = ? LIMIT 1', [username]);
    const user = userRows[0];

    if (!user) {
      return jsonResponse(res, { success: false, message: 'Invalid credentials' }, 401);
    }

    let valid = false;
    try {
      valid = await bcrypt.compare(password, normalizeBcryptHash(user.password_hash));
    } catch (_) {
      valid = false;
    }

    if (!valid) {
      return jsonResponse(res, { success: false, message: 'Invalid credentials' }, 401);
    }

    if (user.is_banned) {
      return jsonResponse(
        res,
        {
          success: false,
          banned: true,
          message: 'Your account has been banned',
          banReason: user.ban_reason || 'No reason provided'
        },
        403
      );
    }

    const [statsRows] = await promisePool.execute('SELECT * FROM user_stats WHERE user_id = ? LIMIT 1', [user.id]);
    const stats = statsRows[0] || {};

    req.session.user_id = user.id;

    await promisePool.execute('UPDATE users SET is_online = 1, last_active = NOW() WHERE id = ?', [user.id]);
    await updateSession(req, user.id);

    return jsonResponse(res, {
      success: true,
      user: {
        id: user.id,
        playerId: user.player_id,
        username: user.username,
        profilePicture: user.profile_picture,
        bio: user.bio,
        pronouns: user.pronouns,
        isAdmin: Boolean(user.is_admin),
        stats: {
          totalRaces: Number(stats.total_races || 0),
          wins: Number(stats.wins || 0),
          avgWpm: Number(stats.avg_wpm || 0),
          bestWpm: Number(stats.best_wpm || 0)
        }
      }
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Login failed' }, 500);
  }
});

router.all('/logout', async (req, res) => {
  if (req.session?.user_id) {
    try {
      await promisePool.execute('UPDATE users SET is_online = 0 WHERE id = ?', [req.session.user_id]);
      await promisePool.execute('DELETE FROM active_sessions WHERE session_id = ?', [req.sessionID]);
    } catch (_) {
      // ignore logout cleanup failures
    }
  }

  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    jsonResponse(res, { success: true });
  });
});

router.get('/check', async (req, res) => {
  try {
    await cleanupSessions();
    await updateSession(req, req.session?.user_id || null);

    const user = await getCurrentUser(req, true);

    if (!user) {
      return jsonResponse(res, {
        authenticated: false,
        online: await getOnlineCount(),
        activeMatches: await getActiveMatchCount()
      });
    }

    if (user.is_banned) {
      req.session.destroy(() => {});
      return jsonResponse(res, {
        authenticated: false,
        banned: true,
        banReason: user.ban_reason || 'No reason provided',
        online: await getOnlineCount(),
        activeMatches: await getActiveMatchCount()
      });
    }

    const [pendingRows] = await promisePool.execute('SELECT COUNT(*) AS count FROM friends WHERE friend_id = ? AND status = ?', [
      user.id,
      'pending'
    ]);

    const winRate = Number(user.total_races || 0) > 0 ? Math.round((Number(user.wins || 0) / Number(user.total_races || 0)) * 1000) / 10 : 0;

    return jsonResponse(res, {
      authenticated: true,
      online: await getOnlineCount(),
      activeMatches: await getActiveMatchCount(),
      pendingFriendRequests: Number(pendingRows[0]?.count || 0),
      user: {
        id: user.id,
        playerId: user.player_id,
        username: user.username,
        email: user.email,
        profilePicture: user.profile_picture,
        bio: user.bio,
        pronouns: user.pronouns,
        isAdmin: Boolean(user.is_admin),
        stats: {
          totalRaces: Number(user.total_races || 0),
          wins: Number(user.wins || 0),
          avgWpm: Math.round(Number(user.avg_wpm || 0) * 10) / 10,
          bestWpm: Number(user.best_wpm || 0),
          winRate,
          classicGames: Number(user.games_played_classic || 0),
          squidGames: Number(user.games_played_squidgame || 0),
          eliminations: Number(user.squidgame_eliminations || 0)
        }
      }
    });
  } catch (error) {
    if (isDbUnavailable(error)) {
      return jsonResponse(res, { authenticated: false, online: 0, activeMatches: 0 });
    }
    return jsonResponse(res, { authenticated: false, online: 0, activeMatches: 0 }, 500);
  }
});

router.get('/ping', async (req, res) => {
  try {
    await cleanupSessions();
    await updateSession(req, req.session?.user_id || null);

    if (req.session?.user_id) {
      await getCurrentUser(req, true);
    }

    return jsonResponse(res, {
      success: true,
      authenticated: Boolean(req.session?.user_id),
      online: await getOnlineCount(),
      activeMatches: await getActiveMatchCount()
    });
  } catch (error) {
    if (isDbUnavailable(error)) {
      return jsonResponse(res, { success: true, authenticated: false, online: 0, activeMatches: 0 });
    }
    return jsonResponse(res, { success: false, online: 0, activeMatches: 0 }, 500);
  }
});

router.get('/profile', async (req, res) => {
  try {
    const user = await getCurrentUser(req, true);
    if (!user) {
      return jsonResponse(res, { success: false, message: 'Not authenticated' }, 401);
    }

    const [matches] = await promisePool.execute(
      `
        SELECT match_id, wpm, accuracy, placement, game_mode, time_taken_ms, was_eliminated, created_at
        FROM match_history
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 10
      `,
      [user.id]
    );

    const [friendsCountRows] = await promisePool.execute(
      "SELECT COUNT(*) AS count FROM friends WHERE (user_id = ? OR friend_id = ?) AND status = 'accepted'",
      [user.id, user.id]
    );

    const winRate = Number(user.total_races || 0) > 0 ? Math.round((Number(user.wins || 0) / Number(user.total_races || 0)) * 1000) / 10 : 0;

    return jsonResponse(res, {
      success: true,
      profile: {
        id: user.id,
        playerId: user.player_id,
        username: user.username,
        email: user.email,
        profilePicture: user.profile_picture,
        bio: user.bio,
        pronouns: user.pronouns,
        isOnline: true,
        lastActive: user.last_active,
        createdAt: user.created_at,
        friendCount: Number(friendsCountRows[0]?.count || 0),
        stats: {
          totalRaces: Number(user.total_races || 0),
          wins: Number(user.wins || 0),
          avgWpm: Math.round(Number(user.avg_wpm || 0) * 10) / 10,
          bestWpm: Number(user.best_wpm || 0),
          winRate,
          classicGames: Number(user.games_played_classic || 0),
          squidGames: Number(user.games_played_squidgame || 0),
          eliminations: Number(user.squidgame_eliminations || 0)
        },
        recentMatches: matches
      }
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.all('/register', (req, res, next) => (req.method === 'POST' ? next() : notAllowed(res)));
router.all('/login', (req, res, next) => (req.method === 'POST' ? next() : notAllowed(res)));

module.exports = router;
