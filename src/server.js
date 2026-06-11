const express = require('express');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const session = require('express-session');
const cors = require('cors');

const { env } = require('./config/env');
const { promisePool } = require('./db/pool');
const { resetPresenceOnStartup } = require('./services/sessionService');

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

for (const directory of [env.UPLOADS_DIR, env.AVATARS_DIR, env.BANNERS_DIR, env.BADGES_DIR]) {
  fs.mkdirSync(directory, { recursive: true });
}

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
  }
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

function getNetworkUrls(port) {
  const urls = [];
  const interfaces = os.networkInterfaces();

  for (const addresses of Object.values(interfaces)) {
    for (const address of addresses || []) {
      if (address.family === 'IPv4' && !address.internal) {
        urls.push(`http://${address.address}:${port}`);
      }
    }
  }

  return urls;
}

function getPublicIp() {
  return new Promise((resolve) => {
    const req = https.get('https://api.ipify.org', { timeout: 2000 }, (res) => {
      let body = '';

      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        const ip = body.trim();
        resolve(ip || null);
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

async function logPublicUrl(port) {
  if (env.PUBLIC_URL) {
    console.log(`Available from the internet: ${env.PUBLIC_URL}`);
    return;
  }

  const publicIp = await getPublicIp();
  if (publicIp) {
    console.log(`Available from the internet if port forwarding is active: http://${publicIp}:${port}`);
  } else {
    console.log('Public IP lookup unavailable. Check your WAN IP and use http://<public-ip>:' + port);
  }
}

server.listen(env.PORT, env.HOST, () => {
  console.log(`Typers Node backend running on http://localhost:${env.PORT}`);

  const networkUrls = getNetworkUrls(env.PORT);
  if (env.HOST === '0.0.0.0' && networkUrls.length > 0) {
    console.log('Available on your network:');
    for (const url of networkUrls) {
      console.log(`  ${url}`);
    }
  }

  logPublicUrl(env.PORT);

  promisePool
    .query('SELECT 1')
    .then(() => {
      console.log(`SQLite database ready (${env.SQLITE_PATH})`);
      return resetPresenceOnStartup();
    })
    .then(() => {
      console.log('Presence state reset for this server session');
    })
    .catch((error) => {
      const reason = error.code || error.message || 'connection failed';
      console.error(`Database unavailable: ${reason}`);
      console.error('Run: npm run migrate');
    });
});
