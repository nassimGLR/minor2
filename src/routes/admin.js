const express = require('express');
const bcrypt = require('bcryptjs');

const { promisePool } = require('../db/pool');
const { sanitize } = require('../utils/helpers');
const { jsonResponse } = require('../utils/response');
const { getCurrentUser, getOnlineCount } = require('../services/sessionService');

const router = express.Router();

async function requireAdmin(req, res) {
  const user = await getCurrentUser(req, false);
  if (!user) {
    jsonResponse(res, { success: false, message: 'Authentication required' }, 401);
    return null;
  }

  if (!user.is_admin) {
    jsonResponse(res, { success: false, message: 'Admin access required' }, 403);
    return null;
  }

  return user;
}

router.get('/stats', async (req, res) => {
  const currentUser = await requireAdmin(req, res);
  if (!currentUser) return;

  try {
    const [totalUsersRows] = await promisePool.query('SELECT COUNT(*) AS count FROM users');
    const [usersTodayRows] = await promisePool.query('SELECT COUNT(*) AS count FROM users WHERE DATE(created_at) = CURDATE()');
    const [totalMatchesRows] = await promisePool.query('SELECT COUNT(*) AS count FROM matches');
    const [activeMatchesRows] = await promisePool.query(
      "SELECT COUNT(*) AS count FROM matches WHERE status IN ('waiting', 'countdown', 'racing')"
    );
    const [matchesTodayRows] = await promisePool.query('SELECT COUNT(*) AS count FROM matches WHERE DATE(created_at) = CURDATE()');
    const [bannedRows] = await promisePool.query('SELECT COUNT(*) AS count FROM users WHERE is_banned = 1');
    const [adminRows] = await promisePool.query('SELECT COUNT(*) AS count FROM users WHERE is_admin = 1');

    const [recentUsers] = await promisePool.query(
      'SELECT id, player_id, username, email, is_admin, is_banned, created_at FROM users ORDER BY created_at DESC LIMIT 10'
    );

    const [recentMatches] = await promisePool.query(
      `
        SELECT m.match_id, m.game_mode, m.status, m.created_at,
               (SELECT COUNT(*) FROM match_players WHERE match_id = m.match_id AND is_ai = 0) AS human_players
        FROM matches m
        ORDER BY m.created_at DESC
        LIMIT 10
      `
    );

    return jsonResponse(res, {
      success: true,
      stats: {
        totalUsers: Number(totalUsersRows[0]?.count || 0),
        usersToday: Number(usersTodayRows[0]?.count || 0),
        totalMatches: Number(totalMatchesRows[0]?.count || 0),
        activeMatches: Number(activeMatchesRows[0]?.count || 0),
        matchesToday: Number(matchesTodayRows[0]?.count || 0),
        bannedUsers: Number(bannedRows[0]?.count || 0),
        adminCount: Number(adminRows[0]?.count || 0),
        onlineUsers: await getOnlineCount()
      },
      recentUsers,
      recentMatches
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.all('/users', async (req, res) => {
  const currentUser = await requireAdmin(req, res);
  if (!currentUser) return;

  const action = req.query?.action || 'list';

  try {
    switch (action) {
      case 'list': {
        const page = Math.max(1, Number(req.query?.page || 1));
        const limit = 20;
        const offset = (page - 1) * limit;
        const search = req.query?.search ? sanitize(req.query.search) : '';

        let where = '';
        let params = [];

        if (search) {
          where = 'WHERE username LIKE ? OR player_id = ?';
          params = [`%${search}%`, Number(search) || 0];
        }

        const [users] = await promisePool.query(
          `
            SELECT u.id, u.player_id, u.username, u.is_admin, u.is_banned,
                   u.ban_reason, u.is_online, u.created_at, u.last_active,
                   s.total_races, s.wins, s.best_wpm
            FROM users u
            LEFT JOIN user_stats s ON u.id = s.user_id
            ${where}
            ORDER BY u.created_at DESC
            LIMIT ${limit} OFFSET ${offset}
          `,
          params
        );

        const [countRows] = await promisePool.query(`SELECT COUNT(*) AS count FROM users ${where}`, params);
        const total = Number(countRows[0]?.count || 0);

        return jsonResponse(res, {
          success: true,
          users,
          pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit)
          }
        });
      }

      case 'ban': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const userId = Number(req.body?.userId || 0);
        const reason = req.body?.reason ? sanitize(req.body.reason) : 'No reason provided';

        if (userId === currentUser.id) {
          return jsonResponse(res, { success: false, message: 'Cannot ban yourself' }, 400);
        }

        const [targetRows] = await promisePool.execute('SELECT is_admin FROM users WHERE id = ? LIMIT 1', [userId]);
        if (targetRows.length && targetRows[0].is_admin) {
          return jsonResponse(res, { success: false, message: 'Cannot ban another admin' }, 400);
        }

        await promisePool.execute('UPDATE users SET is_banned = 1, ban_reason = ? WHERE id = ?', [reason, userId]);
        return jsonResponse(res, { success: true, message: 'User banned' });
      }

      case 'unban': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const userId = Number(req.body?.userId || 0);
        await promisePool.execute('UPDATE users SET is_banned = 0, ban_reason = NULL WHERE id = ?', [userId]);
        return jsonResponse(res, { success: true, message: 'User unbanned' });
      }

      case 'promote': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const userId = Number(req.body?.userId || 0);
        await promisePool.execute('UPDATE users SET is_admin = 1 WHERE id = ?', [userId]);
        return jsonResponse(res, { success: true, message: 'User promoted to admin' });
      }

      case 'demote': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const userId = Number(req.body?.userId || 0);
        if (userId === currentUser.id) {
          return jsonResponse(res, { success: false, message: 'Cannot demote yourself' }, 400);
        }

        await promisePool.execute('UPDATE users SET is_admin = 0 WHERE id = ?', [userId]);
        return jsonResponse(res, { success: true, message: 'Admin demoted' });
      }

      case 'delete': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const userId = Number(req.body?.userId || 0);

        if (userId === currentUser.id) {
          return jsonResponse(res, { success: false, message: 'Cannot delete yourself' }, 400);
        }

        const [targetRows] = await promisePool.execute('SELECT is_admin FROM users WHERE id = ? LIMIT 1', [userId]);
        if (targetRows.length && targetRows[0].is_admin) {
          return jsonResponse(res, { success: false, message: 'Cannot delete another admin' }, 400);
        }

        await promisePool.execute('DELETE FROM users WHERE id = ?', [userId]);
        return jsonResponse(res, { success: true, message: 'User deleted' });
      }

      case 'reset-stats': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const userId = Number(req.body?.userId || 0);

        await promisePool.execute(
          `
            UPDATE user_stats
            SET total_races = 0, wins = 0, avg_wpm = 0, best_wpm = 0,
                total_characters_typed = 0, games_played_classic = 0,
                games_played_squidgame = 0, squidgame_eliminations = 0,
                current_streak = 0, best_streak = 0, last_played_date = NULL
            WHERE user_id = ?
          `,
          [userId]
        );

        await promisePool.execute('DELETE FROM match_history WHERE user_id = ?', [userId]);
        await promisePool.execute('DELETE FROM user_achievements WHERE user_id = ?', [userId]);

        return jsonResponse(res, { success: true, message: 'User stats, history, and achievements reset' });
      }

      case 'reset-password': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const userId = Number(req.body?.userId || 0);
        const newPassword = req.body?.newPassword || '';

        if (newPassword.length < 6) {
          return jsonResponse(res, { success: false, message: 'Password must be at least 6 characters' }, 400);
        }

        const passwordHash = await bcrypt.hash(newPassword, 10);
        await promisePool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);

        return jsonResponse(res, { success: true, message: 'Password reset successfully' });
      }

      case 'update-data': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const userId = Number(req.body?.userId || 0);
        const username = req.body?.username ? sanitize(req.body.username) : '';
        const totalRaces = Number(req.body?.totalRaces || 0);
        const wins = Number(req.body?.wins || 0);
        const bestWpm = Number(req.body?.bestWpm || 0);

        if (username && !/^[a-z0-9_]{3,20}$/.test(username)) {
          return jsonResponse(
            res,
            { success: false, message: 'Username must be 3-20 lowercase letters, numbers, or underscores' },
            400
          );
        }

        if (username) {
          const [duplicateRows] = await promisePool.execute('SELECT id FROM users WHERE username = ? AND id != ? LIMIT 1', [
            username,
            userId
          ]);

          if (duplicateRows.length) {
            return jsonResponse(res, { success: false, message: 'Username already taken' }, 400);
          }

          await promisePool.execute('UPDATE users SET username = ? WHERE id = ?', [username, userId]);
        }

        await promisePool.execute('UPDATE user_stats SET total_races = ?, wins = ?, best_wpm = ? WHERE user_id = ?', [
          totalRaces,
          wins,
          bestWpm,
          userId
        ]);

        return jsonResponse(res, { success: true, message: 'User data updated' });
      }

      default:
        return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
    }
  } catch (error) {
    return jsonResponse(res, { success: false, message: `Server error: ${error.message}` }, 500);
  }
});

router.all('/matches', async (req, res) => {
  const currentUser = await requireAdmin(req, res);
  if (!currentUser) return;

  const action = req.query?.action || 'list';

  try {
    switch (action) {
      case 'list': {
        const page = Math.max(1, Number(req.query?.page || 1));
        const limit = 20;
        const offset = (page - 1) * limit;
        const status = req.query?.status ? sanitize(req.query.status) : '';

        let where = '';
        const params = [];

        if (status) {
          where = 'WHERE m.status = ?';
          params.push(status);
        }

        const [matches] = await promisePool.query(
          `
            SELECT m.*,
                   (SELECT COUNT(*) FROM match_players WHERE match_id = m.match_id) AS player_count,
                   (SELECT COUNT(*) FROM match_players WHERE match_id = m.match_id AND is_ai = 0) AS human_count
            FROM matches m
            ${where}
            ORDER BY m.created_at DESC
            LIMIT ${limit} OFFSET ${offset}
          `,
          params
        );

        return jsonResponse(res, { success: true, matches });
      }

      case 'cleanup': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const [countRows] = await promisePool.query(
          "SELECT COUNT(*) AS count FROM matches WHERE status IN ('waiting', 'countdown', 'racing')"
        );
        const activeCount = Number(countRows[0]?.count || 0);

        await promisePool.query(
          "UPDATE matches SET status = 'finished', finished_at = NOW() WHERE status IN ('waiting', 'countdown', 'racing')"
        );

        await promisePool.query(
          "DELETE FROM match_players WHERE match_id IN (SELECT match_id FROM matches WHERE status = 'finished' AND created_at < DATE_SUB(NOW(), INTERVAL 1 DAY))"
        );
        await promisePool.query(
          "DELETE FROM matches WHERE status = 'finished' AND created_at < DATE_SUB(NOW(), INTERVAL 1 DAY)"
        );

        return jsonResponse(res, { success: true, message: `Cleanup complete. Finished ${activeCount} active matches.` });
      }

      case 'force-finish': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const matchId = req.body?.matchId ? sanitize(req.body.matchId) : '';
        await promisePool.execute("UPDATE matches SET status = 'finished', finished_at = NOW() WHERE match_id = ?", [matchId]);

        return jsonResponse(res, { success: true, message: 'Match finished' });
      }

      case 'cleanup-old': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        await promisePool.query(
          "DELETE FROM match_players WHERE match_id IN (SELECT match_id FROM matches WHERE created_at < DATE_SUB(NOW(), INTERVAL 7 DAY))"
        );
        await promisePool.query("DELETE FROM matches WHERE created_at < DATE_SUB(NOW(), INTERVAL 7 DAY)");

        return jsonResponse(res, { success: true, message: 'Deleted old match data' });
      }

      default:
        return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
    }
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.all('/system', async (req, res) => {
  const currentUser = await requireAdmin(req, res);
  if (!currentUser) return;

  const action = req.query?.action || 'info';

  try {
    if (action === 'reset-sessions') {
      if (req.method !== 'POST') {
        return jsonResponse(res, { success: false, message: 'POST required' }, 405);
      }

      await promisePool.query('UPDATE users SET is_online = 0');
      await promisePool.execute('DELETE FROM active_sessions WHERE session_id != ?', [req.sessionID]);

      return jsonResponse(res, { success: true, message: 'All sessions reset' });
    }

    if (action === 'cleanup-matches') {
      if (req.method !== 'POST') {
        return jsonResponse(res, { success: false, message: 'POST required' }, 405);
      }

      const [countRows] = await promisePool.query("SELECT COUNT(*) AS count FROM matches WHERE status != 'finished'");
      const activeCount = Number(countRows[0]?.count || 0);

      await promisePool.query("UPDATE matches SET status = 'finished', finished_at = NOW() WHERE status != 'finished'");
      await promisePool.query('DELETE mp FROM match_players mp LEFT JOIN matches m ON mp.match_id = m.match_id WHERE m.match_id IS NULL');

      return jsonResponse(res, { success: true, message: `Cleaned up ${activeCount} active matches` });
    }

    const [dbVersionRows] = await promisePool.query('SELECT VERSION() AS version');
    const dbVersion = dbVersionRows[0]?.version || 'N/A';

    let dbSize = '0';
    try {
      const [sizeRows] = await promisePool.query(
        `
          SELECT ROUND(SUM(data_length + index_length) / 1024 / 1024, 2) AS size
          FROM information_schema.tables
          WHERE table_schema = DATABASE()
        `
      );
      dbSize = String(sizeRows[0]?.size || '0');
    } catch (_) {
      dbSize = 'N/A';
    }

    let totalRaces = 0;
    let avgWpm = 0;
    let highestWpm = 0;
    let activeSessions = 0;

    try {
      const [rows] = await promisePool.query('SELECT COUNT(*) AS count FROM match_history');
      totalRaces = Number(rows[0]?.count || 0);
    } catch (_) {
      totalRaces = 0;
    }

    try {
      const [rows] = await promisePool.query('SELECT ROUND(AVG(wpm), 1) AS avg FROM match_history WHERE wpm > 0');
      avgWpm = Number(rows[0]?.avg || 0);
    } catch (_) {
      avgWpm = 0;
    }

    try {
      const [rows] = await promisePool.query('SELECT MAX(wpm) AS max_wpm FROM match_history');
      highestWpm = Number(rows[0]?.max_wpm || 0);
    } catch (_) {
      highestWpm = 0;
    }

    try {
      const [rows] = await promisePool.query(
        'SELECT COUNT(*) AS count FROM active_sessions WHERE last_ping > DATE_SUB(NOW(), INTERVAL 30 MINUTE)'
      );
      activeSessions = Number(rows[0]?.count || 0);
    } catch (_) {
      activeSessions = 0;
    }

    const [totalUsersRows] = await promisePool.query('SELECT COUNT(*) AS count FROM users');
    const [totalMatchesRows] = await promisePool.query('SELECT COUNT(*) AS count FROM matches');

    let topPlayers = [];
    try {
      const [rows] = await promisePool.query(
        `
          SELECT u.username, s.best_wpm
          FROM users u
          JOIN user_stats s ON u.id = s.user_id
          WHERE s.best_wpm > 0
          ORDER BY s.best_wpm DESC
          LIMIT 5
        `
      );
      topPlayers = rows;
    } catch (_) {
      topPlayers = [];
    }

    return jsonResponse(res, {
      success: true,
      system: {
        runtimeVersion: `Node.js ${process.version}`,
        serverTime: new Date().toISOString().slice(0, 19).replace('T', ' '),
        dbVersion,
        dbSize: `${dbSize} MB`,
        totalUsers: Number(totalUsersRows[0]?.count || 0).toLocaleString(),
        totalMatches: Number(totalMatchesRows[0]?.count || 0).toLocaleString(),
        totalRaces: Number(totalRaces).toLocaleString(),
        avgWpm,
        highestWpm,
        activeSessions,
        topPlayers
      }
    });
  } catch (error) {
    return jsonResponse(res, { success: false, message: `Server error: ${error.message}` }, 500);
  }
});

module.exports = router;
