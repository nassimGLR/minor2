const path = require('path');

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 3000),

  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: Number(process.env.DB_PORT || 3306),
  DB_NAME: process.env.DB_NAME || 'typerace',
  DB_USER: process.env.DB_USER || 'database1',
  DB_PASS: process.env.DB_PASS || 'Nasnas12!',

  SESSION_SECRET: process.env.SESSION_SECRET || 'typers-node-session-secret',
  SESSION_LIFETIME: Number(process.env.SESSION_LIFETIME || 86400),

  MATCHMAKING_WAIT_TIME: Number(process.env.MATCHMAKING_WAIT_TIME || 30),
  MIN_PLAYERS_TO_START: Number(process.env.MIN_PLAYERS_TO_START || 2),
  MAX_PLAYERS: Number(process.env.MAX_PLAYERS || 4),

  MAX_AVATAR_SIZE: Number(process.env.MAX_AVATAR_SIZE || 2 * 1024 * 1024),
  MAX_BANNER_SIZE: Number(process.env.MAX_BANNER_SIZE || 5 * 1024 * 1024),
  MAX_BADGE_SIZE: Number(process.env.MAX_BADGE_SIZE || 500000),

  ROOT_DIR: path.resolve(__dirname, '..', '..'),
  UPLOADS_DIR: path.resolve(__dirname, '..', '..', 'uploads'),
  AVATARS_DIR: path.resolve(__dirname, '..', '..', 'uploads', 'avatars'),
  BANNERS_DIR: path.resolve(__dirname, '..', '..', 'uploads', 'banners'),
  BADGES_DIR: path.resolve(__dirname, '..', '..', 'uploads', 'badges')
};

module.exports = { env };
