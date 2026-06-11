const path = require('path');

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  HOST: process.env.HOST || '0.0.0.0',
  PORT: Number(process.env.PORT || 3000),
  PUBLIC_URL: process.env.PUBLIC_URL || '',

  DATA_DIR: process.env.DATA_DIR || path.resolve(__dirname, '..', '..', 'data'),
  SQLITE_PATH: process.env.SQLITE_PATH || path.resolve(__dirname, '..', '..', 'data', 'typerace.sqlite'),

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
