const { WebSocketServer, WebSocket } = require('ws');
const { promisePool } = require('../db/pool');
const { updateSession } = require('./sessionService');
const {
  formatMatchSnapshot,
  getMatchSnapshot,
  markPlayerActive,
  updatePlayerProgress
} = require('./matchStateService');

const TICK_MS = 250;
const ACTIVE_PING_MS = 2000;
const LOBBY_DISCONNECT_GRACE_MS = 1500;

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function attachGameSockets(server, sessionMiddleware) {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map();

  function hasSessionInRoom(matchId, sessionId) {
    const room = rooms.get(matchId);
    if (!room) return false;
    return [...room.clients].some((client) => client.request?.sessionID === sessionId && client.readyState === WebSocket.OPEN);
  }

  async function removeWaitingPlayerIfDisconnected(matchId, req, isSpectator) {
    if (!matchId || isSpectator) return;

    setTimeout(async () => {
      if (hasSessionInRoom(matchId, req.sessionID)) return;

      try {
        const [matchRows] = await promisePool.execute('SELECT status FROM matches WHERE match_id = ? LIMIT 1', [matchId]);
        const match = matchRows[0];
        if (!match || match.status !== 'waiting') return;

        const userId = req.session?.user_id || null;
        await promisePool.execute(
          'DELETE FROM match_players WHERE match_id = ? AND (session_id = ? OR user_id = ?)',
          [matchId, req.sessionID, userId]
        );

        const [countRows] = await promisePool.execute('SELECT COUNT(*) AS count FROM match_players WHERE match_id = ? AND is_ai = 0', [
          matchId
        ]);

        if (Number(countRows[0]?.count || 0) === 0) {
          await promisePool.execute('DELETE FROM match_players WHERE match_id = ?', [matchId]);
          await promisePool.execute('DELETE FROM matches WHERE match_id = ?', [matchId]);
        }
      } catch (error) {
        console.error('Failed to clean up disconnected lobby player:', error.message || error);
      }
    }, LOBBY_DISCONNECT_GRACE_MS);
  }

  function getRoom(matchId) {
    let room = rooms.get(matchId);
    if (!room) {
      room = {
        matchId,
        clients: new Set(),
        ticking: false,
        timer: null
      };
      rooms.set(matchId, room);
    }
    return room;
  }

  function removeClient(ws) {
    if (!ws.room) return;

    const matchId = ws.matchId;
    const req = ws.request;
    const isSpectator = ws.isSpectator;

    ws.room.clients.delete(ws);
    if (ws.room.clients.size === 0) {
      clearTimeout(ws.room.timer);
      rooms.delete(ws.room.matchId);
    }
    ws.room = null;

    removeWaitingPlayerIfDisconnected(matchId, req, isSpectator);
  }

  async function tickRoom(room) {
    if (room.ticking || room.clients.size === 0) return;
    room.ticking = true;

    try {
      const now = Date.now();
      const clients = [...room.clients].filter((client) => client.readyState === WebSocket.OPEN);

      await Promise.all(
        clients
          .filter((client) => !client.isSpectator && now - client.lastActiveWrite >= ACTIVE_PING_MS)
          .map(async (client) => {
            client.lastActiveWrite = now;
            await updateSession(client.request, client.request.session?.user_id || null);
            await markPlayerActive(room.matchId, client.request.sessionID);
          })
      );

      const result = await getMatchSnapshot(room.matchId);
      if (!result.success) {
        for (const client of clients) {
          sendJson(client, {
            type: 'state',
            success: false,
            message: result.message
          });
        }
        return;
      }

      for (const client of clients) {
        sendJson(client, {
          type: 'state',
          success: true,
          match: formatMatchSnapshot(result.snapshot, client.request)
        });
      }
    } catch (error) {
      for (const client of room.clients) {
        sendJson(client, {
          type: 'error',
          message: error.message || 'WebSocket update failed'
        });
      }
    } finally {
      room.ticking = false;
      if (room.clients.size > 0) {
        room.timer = setTimeout(() => tickRoom(room), TICK_MS);
      }
    }
  }

  async function subscribe(ws, message) {
    const matchId = typeof message.matchId === 'string' ? message.matchId.trim() : '';
    if (!matchId) {
      sendJson(ws, { type: 'error', message: 'Match ID required' });
      return;
    }

    removeClient(ws);
    const room = getRoom(matchId);
    ws.room = room;
    ws.matchId = matchId;
    ws.isSpectator = Boolean(message.spectator);
    ws.lastActiveWrite = 0;
    room.clients.add(ws);

    if (!ws.isSpectator) {
      await updateSession(ws.request, ws.request.session?.user_id || null);
      await markPlayerActive(matchId, ws.request.sessionID);
    }

    sendJson(ws, { type: 'subscribed', matchId });
    if (!room.timer && !room.ticking) {
      room.timer = setTimeout(() => tickRoom(room), 0);
    }
  }

  wss.on('connection', (ws, req) => {
    ws.request = req;
    ws.room = null;
    ws.matchId = null;
    ws.isSpectator = false;
    ws.lastActiveWrite = 0;

    ws.on('message', async (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch (_) {
        sendJson(ws, { type: 'error', message: 'Invalid WebSocket message' });
        return;
      }

      try {
        if (message.type === 'subscribe') {
          await subscribe(ws, message);
          return;
        }

        if (!ws.matchId) {
          sendJson(ws, { type: 'error', message: 'Subscribe before sending match messages' });
          return;
        }

        if (message.type === 'progress') {
          const result = await updatePlayerProgress(req, { ...message, matchId: ws.matchId });
          sendJson(ws, { type: 'progress', ...result });
          return;
        }

        if (message.type === 'ping') {
          if (!ws.isSpectator) {
            ws.lastActiveWrite = Date.now();
            await updateSession(req, req.session?.user_id || null);
            await markPlayerActive(ws.matchId, req.sessionID);
          }
          sendJson(ws, { type: 'pong' });
          return;
        }

        if (message.type === 'unsubscribe') {
          removeClient(ws);
          sendJson(ws, { type: 'unsubscribed' });
          return;
        }

        sendJson(ws, { type: 'error', message: 'Unknown WebSocket message type' });
      } catch (error) {
        sendJson(ws, { type: 'error', message: error.message || 'WebSocket message failed' });
      }
    });

    ws.on('close', () => removeClient(ws));
    ws.on('error', () => removeClient(ws));
  });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (!pathname.endsWith('/ws/game')) {
      socket.destroy();
      return;
    }

    sessionMiddleware(req, {}, (error) => {
      if (error) {
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    });
  });

  return wss;
}

module.exports = {
  attachGameSockets
};
