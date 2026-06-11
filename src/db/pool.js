const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const { env } = require('../config/env');

fs.mkdirSync(env.DATA_DIR, { recursive: true });

const db = new DatabaseSync(env.SQLITE_PATH);
db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA busy_timeout = 5000');

function normalizeParams(params) {
  if (params === undefined || params === null) {
    return [];
  }
  return Array.isArray(params) ? params : [params];
}

function translateDateSub(_match, amount, unit) {
  return `datetime('now', '-${amount} ${unit.toLowerCase()}s')`;
}

function translateDateAdd(_match, amount, unit) {
  return `datetime('now', '+${amount} ${unit.toLowerCase()}s')`;
}

function translateSql(sql) {
  let translated = String(sql).trim();

  translated = translated.replace(/`/g, '');
  translated = translated.replace(/\bFOR UPDATE\b/gi, '');
  translated = translated.replace(/\bINSERT\s+IGNORE\b/gi, 'INSERT OR IGNORE');
  translated = translated.replace(/\bNOW\(\)/gi, 'CURRENT_TIMESTAMP');
  translated = translated.replace(/\bCURDATE\(\)/gi, "DATE('now')");
  translated = translated.replace(/\bVERSION\(\)\s+AS\s+version/gi, "'SQLite ' || sqlite_version() AS version");

  translated = translated.replace(/DATE_SUB\(CURRENT_TIMESTAMP,\s*INTERVAL\s+(\d+)\s+(\w+)\)/gi, translateDateSub);
  translated = translated.replace(/DATE_ADD\(CURRENT_TIMESTAMP,\s*INTERVAL\s+(\d+)\s+(\w+)\)/gi, translateDateAdd);
  translated = translated.replace(/DATE_ADD\(CURRENT_TIMESTAMP,\s*INTERVAL\s+\?\s+SECOND\)/gi, "datetime('now', '+' || ? || ' seconds')");

  translated = translated.replace(
    /TIMESTAMPDIFF\(SECOND,\s*CURRENT_TIMESTAMP,\s*([^)]+)\)/gi,
    "CAST((julianday($1) - julianday('now')) * 86400 AS INTEGER)"
  );
  translated = translated.replace(
    /TIMESTAMPDIFF\(SECOND,\s*([^,]+),\s*CURRENT_TIMESTAMP\)/gi,
    "CAST((julianday('now') - julianday($1)) * 86400 AS INTEGER)"
  );

  translated = translated.replace(
    /INSERT INTO active_sessions \(session_id, user_id, last_ping, ip_address\)\s+VALUES \(\?, \?, CURRENT_TIMESTAMP, \?\)\s+ON DUPLICATE KEY UPDATE last_ping = CURRENT_TIMESTAMP, user_id = VALUES\(user_id\)/gis,
    `INSERT INTO active_sessions (session_id, user_id, last_ping, ip_address)
      VALUES (?, ?, CURRENT_TIMESTAMP, ?)
      ON CONFLICT(session_id) DO UPDATE SET last_ping = CURRENT_TIMESTAMP, user_id = excluded.user_id`
  );

  translated = translated.replace(/DELETE mp FROM match_players mp LEFT JOIN matches m ON mp\.match_id = m\.match_id WHERE m\.match_id IS NULL/gi,
    'DELETE FROM match_players WHERE match_id NOT IN (SELECT match_id FROM matches)'
  );

  return translated;
}

function isSelect(sql) {
  return /^(SELECT|WITH)\b/i.test(sql.trim()) || /^PRAGMA\b/i.test(sql.trim()) && !/=/.test(sql);
}

function executeStatement(sql, params) {
  const translated = translateSql(sql);
  const values = normalizeParams(params);
  if (/^PRAGMA\b/i.test(translated) && /=/.test(translated)) {
    db.exec(translated);
    return [{ affectedRows: 0, changes: 0, insertId: 0 }];
  }
  const statement = db.prepare(translated);

  if (isSelect(translated)) {
    return [statement.all(...values)];
  }

  const result = statement.run(...values);
  return [
    {
      affectedRows: Number(result.changes || 0),
      changes: Number(result.changes || 0),
      insertId: result.lastInsertRowid ? Number(result.lastInsertRowid) : 0
    }
  ];
}

const promisePool = {
  async execute(sql, params = []) {
    return executeStatement(sql, params);
  },

  async query(sql, params = []) {
    return executeStatement(sql, params);
  },

  async getConnection() {
    return connection;
  }
};

const connection = {
  async execute(sql, params = []) {
    return executeStatement(sql, params);
  },

  async query(sql, params = []) {
    return executeStatement(sql, params);
  },

  async beginTransaction() {
    db.exec('BEGIN IMMEDIATE');
  },

  async commit() {
    db.exec('COMMIT');
  },

  async rollback() {
    db.exec('ROLLBACK');
  },

  release() {}
};

async function withTransaction(fn) {
  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  db,
  pool: db,
  promisePool,
  translateSql,
  withTransaction
};
