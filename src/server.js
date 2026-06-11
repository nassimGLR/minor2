const express = require('express');
const path = require('path');
const fs = require('fs');
const http = require('http');
const session = require('express-session');
const MySQLStoreFactory = require('express-mysql-session');
const cors = require('cors');

const { env } = require('./config/env');
const { pool } = require('./db/pool');

const authRouter = require('./routes/auth');
const profileRouter = require('./routes/profile');
const socialFriendsRouter = require('./routes/social/friends');
const socialCommentsRouter = require('./routes/social/comments');
const challengesRouter = require('./routes/challenges');
const gameRouter = require('./routes/game');
const adminRouter = require('./routes/admin');
const badgesRouter = require('./routes/badges');
const achievementsRouter = require('./routes/achievements');
const { attachGameSockets } = require('./services/gameSocketService');

const app = express();
const server = http.createServer(app);
const MySQLStore = MySQLStoreFactory(session);
let didLogSessionStoreError = false;

for (const directory of [env.UPLOADS_DIR, env.AVATARS_DIR, env.BANNERS_DIR, env.BADGES_DIR]) {
  fs.mkdirSync(directory, { recursive: true });
}

const sessionStore = new MySQLStore(
  {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASS,
    database: env.DB_NAME,
    createDatabaseTable: true,
    schema: {
      tableName: 'node_sessions',
      columnNames: {
        session_id: 'session_id',
        expires: 'expires',
        data: 'data'
      }
    }
  },
  pool
);
sessionStore.on('error', (error) => {
  if (!didLogSessionStoreError) {
    didLogSessionStoreError = true;
    const reason = error?.code || error?.message || 'unknown';
    console.error(`Session store unavailable: ${reason}`);
  }
});

app.disable('x-powered-by');

app.use(
  cors({
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type']
  })
);

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  return next();
});

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

const sessionMiddleware = session({
  name: 'connect.sid',
  secret: env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    maxAge: env.SESSION_LIFETIME * 1000,
    sameSite: 'lax',
    secure: false
  },
  store: sessionStore
});

app.use('/api', sessionMiddleware);

app.use('/api/auth', authRouter);
app.use('/api/profile', profileRouter);
app.use('/api/social/friends', socialFriendsRouter);
app.use('/api/social/comments', socialCommentsRouter);
app.use('/api/challenges', challengesRouter);
app.use('/api/game', gameRouter);
app.use('/api/admin', adminRouter);
app.use('/api/badges', badgesRouter);
app.use('/api/achievements', achievementsRouter);

app.use((req, res, next) => {
  if (req.path.includes('.php')) {
    return res.status(404).json({ success: false, message: 'Not found' });
  }

  return next();
});

app.use('/uploads', express.static(path.join(env.ROOT_DIR, 'uploads')));
app.use(
  express.static(env.ROOT_DIR, {
    index: false,
    dotfiles: 'ignore',
    setHeaders(res, filePath) {
      if (filePath.includes(`${path.sep}api${path.sep}`)) {
        res.statusCode = 404;
      }
    }
  })
);

app.get('/', (_req, res) => {
  res.sendFile(path.join(env.ROOT_DIR, 'index.html'));
});

const spaRoutes = ['profile', 'game', 'leaderboard', 'friends', 'admin', 'home', 'invite'];
for (const route of spaRoutes) {
  app.get(`/${route}/*rest`, (_req, res) => {
    res.sendFile(path.join(env.ROOT_DIR, 'index.html'));
  });
  app.get(`/${route}`, (_req, res) => {
    res.sendFile(path.join(env.ROOT_DIR, 'index.html'));
  });
}

app.use((err, _req, res, next) => {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  res.status(500).json({ success: false, message: 'Server error' });
});

attachGameSockets(server, sessionMiddleware);

server.listen(env.PORT, () => {
  console.log(`Typers Node backend running on http://localhost:${env.PORT}`);
});
