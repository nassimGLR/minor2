const crypto = require('crypto');

const { promisePool } = require('../db/pool');

const ONLINE_WINDOW_SECONDS = 45;
const SESSION_PRUNE_SECONDS = 120;

function ensureGuestSession(req) {
  if (!req.session) {
    return null;
  }

  if (!req.session.guest_id) {
    req.session.guest_id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  }

  return req.session.guest_id;
}

function getGuestUsername(req) {
  const guestId = ensureGuestSession(req) || String(req.sessionID || '').replace(/[^a-z0-9]/gi, '').slice(0, 12);
  return `Guest_${guestId.slice(0, 5)}`;
}

async function updateSession(req, userId = null) {
  if (!userId) {
    ensureGuestSession(req);
  }

  const sessionId = req.sessionID;
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';

  await promisePool.execute(
    `
      INSERT INTO active_sessions (session_id, user_id, last_ping, ip_address)
      VALUES (?, ?, NOW(), ?)
      ON DUPLICATE KEY UPDATE last_ping = NOW(), user_id = VALUES(user_id)
    `,
    [sessionId, userId, ipAddress]
  );
}

async function getCurrentUser(req, touch = true) {
  const userId = req.session?.user_id;
  if (!userId) {
    return null;
  }

  const [rows] = await promisePool.execute(
    `
      SELECT u.*, s.total_races, s.wins, s.avg_wpm, s.best_wpm,
             s.games_played_classic, s.games_played_squidgame, s.squidgame_eliminations
      FROM users u
      LEFT JOIN user_stats s ON u.id = s.user_id
      WHERE u.id = ?
      LIMIT 1
    `,
    [userId]
  );

  if (!rows.length) {
    return null;
  }

  const user = rows[0];

  if (touch) {
    await promisePool.execute('UPDATE users SET last_active = NOW(), is_online = 1 WHERE id = ?', [user.id]);
    await updateSession(req, user.id);
  }

  return user;
}

async function getOnlineCount() {
  const [rows] = await promisePool.query(
    `
      SELECT
        (
          SELECT COUNT(DISTINCT user_id)
          FROM active_sessions
          WHERE user_id IS NOT NULL
            AND last_ping > DATE_SUB(NOW(), INTERVAL ${ONLINE_WINDOW_SECONDS} SECOND)
        ) +
        (
          SELECT COUNT(DISTINCT session_id)
          FROM active_sessions
          WHERE user_id IS NULL
            AND last_ping > DATE_SUB(NOW(), INTERVAL ${ONLINE_WINDOW_SECONDS} SECOND)
        ) AS count
    `
  );

  return Number(rows[0]?.count || 0);
}

async function getActiveMatchCount() {
  const [rows] = await promisePool.query(
    "SELECT COUNT(*) AS count FROM matches WHERE status IN ('waiting', 'countdown', 'racing')"
  );

  return Number(rows[0]?.count || 0);
}

async function isUserOnline(userId) {
  const [rows] = await promisePool.execute(
    `
      SELECT COUNT(*) AS count
      FROM active_sessions
      WHERE user_id = ?
        AND last_ping > DATE_SUB(NOW(), INTERVAL ${ONLINE_WINDOW_SECONDS} SECOND)
    `,
    [userId]
  );

  return Number(rows[0]?.count || 0) > 0;
}

async function resetPresenceOnStartup() {
  await promisePool.query('DELETE FROM active_sessions');
  await promisePool.query('UPDATE users SET is_online = 0');
}

async function cleanupSessions() {
  await promisePool.query(`DELETE FROM active_sessions WHERE last_ping < DATE_SUB(NOW(), INTERVAL ${SESSION_PRUNE_SECONDS} SECOND)`);
  await promisePool.query(
    `
      UPDATE users
      SET is_online = 0
      WHERE id NOT IN (
        SELECT DISTINCT user_id
        FROM active_sessions
        WHERE user_id IS NOT NULL
          AND last_ping > DATE_SUB(NOW(), INTERVAL ${ONLINE_WINDOW_SECONDS} SECOND)
      )
    `
  );
  await promisePool.query(
    `
      UPDATE matches
      SET status = 'finished'
      WHERE status IN ('waiting', 'countdown', 'racing')
        AND created_at < DATE_SUB(NOW(), INTERVAL 10 MINUTE)
    `
  );
}

module.exports = {
  ensureGuestSession,
  getGuestUsername,
  updateSession,
  getCurrentUser,
  getOnlineCount,
  getActiveMatchCount,
  isUserOnline,
  resetPresenceOnStartup,
  cleanupSessions
};
