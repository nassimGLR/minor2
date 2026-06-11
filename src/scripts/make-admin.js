const bcrypt = require('bcryptjs');

const { promisePool, withTransaction } = require('../db/pool');

const username = 'admin';
const defaultPassword = 'admin123';
const password = process.env.ADMIN_PASSWORD || defaultPassword;

async function run() {
  const result = await withTransaction(async (connection) => {
    const [existingRows] = await connection.execute('SELECT id, username, is_admin FROM users WHERE username = ? LIMIT 1 FOR UPDATE', [
      username
    ]);

    if (existingRows.length) {
      const user = existingRows[0];
      await connection.execute('UPDATE users SET is_admin = 1, is_banned = 0, ban_reason = NULL WHERE id = ?', [user.id]);
      await connection.execute('INSERT IGNORE INTO user_stats (user_id) VALUES (?)', [user.id]);
      return { created: false, id: user.id, wasAdmin: Boolean(user.is_admin) };
    }

    const [playerIdRows] = await connection.query('SELECT COALESCE(MAX(player_id), 0) + 1 AS next_player_id FROM users');
    const playerId = Number(playerIdRows[0]?.next_player_id || 1);
    const passwordHash = await bcrypt.hash(password, 10);

    const [insertResult] = await connection.execute(
      'INSERT INTO users (player_id, username, password_hash, is_admin) VALUES (?, ?, ?, 1)',
      [playerId, username, passwordHash]
    );

    await connection.execute('INSERT INTO user_stats (user_id) VALUES (?)', [insertResult.insertId]);
    return { created: true, id: insertResult.insertId, playerId };
  });

  if (result.created) {
    console.log(`Created admin account "${username}" with id ${result.id}.`);
  } else if (result.wasAdmin) {
    console.log(`Admin account "${username}" already exists with id ${result.id}.`);
  } else {
    console.log(`Promoted existing account "${username}" to admin.`);
  }

  if (!process.env.ADMIN_PASSWORD) {
    console.log(`Default password is "${defaultPassword}". Set ADMIN_PASSWORD before running this script to choose a different one.`);
  }
}

run()
  .then(() => process.exit(0))
  .catch((error) => {
    const reason = error?.message || error?.code || error?.errno || String(error);
    console.error('Failed to create admin account:', reason);
    process.exit(1);
  });
