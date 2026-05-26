const { promisePool } = require('../db/pool');

async function run() {
  console.log('Type Race - Database Migration (Node)');
  console.log('===================================');

  const drop = process.argv.includes('--drop');

  if (drop) {
    console.log('Dropping existing tables...');
    await promisePool.query('SET FOREIGN_KEY_CHECKS = 0');
    const tables = [
      'custom_badges',
      'user_badges',
      'user_achievements',
      'challenges',
      'profile_comments',
      'friends',
      'match_players',
      'matches',
      'match_history',
      'user_stats',
      'users',
      'texts',
      'active_sessions',
      'node_sessions'
    ];

    for (const table of tables) {
      await promisePool.query(`DROP TABLE IF EXISTS ${table}`);
    }
    await promisePool.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log('Dropped existing tables.');
  }

  const schema = require('fs').readFileSync(require('path').resolve(__dirname, 'schema.sql'), 'utf8');
  const statements = schema
    .split(/;\s*\n/)
    .map((sql) => sql.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await promisePool.query(statement);
  }

  console.log('Migration completed.');
}

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Migration failed:', error.message);
    process.exit(1);
  });
