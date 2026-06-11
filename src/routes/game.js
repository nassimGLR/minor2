const express = require('express');

const { promisePool, withTransaction } = require('../db/pool');
const { jsonResponse } = require('../utils/response');
const { sanitize, generateUUID } = require('../utils/helpers');
const { getCurrentUser, getGuestUsername, getOnlineCount, getActiveMatchCount, cleanupSessions } = require('../services/sessionService');
const { getRandomText } = require('../services/randomText');
const { finishMatchIfAllDone } = require('../services/matchStateService');
const { checkAchievements, awardAchievement, updateStreak } = require('../services/achievementsService');
const { env } = require('../config/env');
const { isDbUnavailable } = require('../utils/db');

const router = express.Router();

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function getMatch(matchId, connection = promisePool) {
  const [rows] = await connection.execute('SELECT * FROM matches WHERE match_id = ? LIMIT 1', [matchId]);
  return rows[0] || null;
}

async function getMatchPlayers(matchId, connection = promisePool) {
  const [rows] = await connection.execute('SELECT * FROM match_players WHERE match_id = ? ORDER BY created_at ASC', [matchId]);
  return rows;
}

router.post('/find-match', async (req, res) => {
  const requestedMode = req.body?.mode;
  const mode = ['classic', 'squidgame', 'suddendeath', 'marathon'].includes(requestedMode) ? requestedMode : 'classic';

  try {
    const user = await getCurrentUser(req, false);
    const userId = user ? user.id : null;
    const sessionId = req.sessionID;
    const username = user ? user.username : getGuestUsername(req);
    await promisePool.query(
      "UPDATE matches SET status = 'finished' WHERE status IN ('waiting', 'countdown') AND created_at < DATE_SUB(NOW(), INTERVAL 2 MINUTE) AND (is_private = 0 OR is_private IS NULL)"
    );

    await promisePool.query(
      "UPDATE matches SET status = 'finished' WHERE status = 'racing' AND created_at < DATE_SUB(NOW(), INTERVAL 10 MINUTE)"
    );

    let existingMatchId = null;

    if (userId) {
      const [rows] = await promisePool.execute(
        `
          SELECT mp.match_id
          FROM match_players mp
          JOIN matches m ON mp.match_id = m.match_id
          WHERE mp.user_id = ? AND m.status = 'waiting' AND m.game_mode = ? AND m.wait_until > NOW()
          LIMIT 1
        `,
        [userId, mode]
      );
      if (rows.length) {
        existingMatchId = rows[0].match_id;
      }
    }

    if (!existingMatchId) {
      const [rows] = await promisePool.execute(
        `
          SELECT mp.match_id
          FROM match_players mp
          JOIN matches m ON mp.match_id = m.match_id
          WHERE mp.session_id = ? AND m.status = 'waiting' AND m.game_mode = ? AND m.wait_until > NOW()
          LIMIT 1
        `,
        [sessionId, mode]
      );

      if (rows.length) {
        existingMatchId = rows[0].match_id;
      }
    }

    if (existingMatchId) {
      await promisePool.execute('UPDATE match_players SET last_ping = NOW() WHERE match_id = ? AND (session_id = ? OR user_id = ?)', [
        existingMatchId,
        sessionId,
        userId
      ]);

      return jsonResponse(res, {
        success: true,
        matchId: existingMatchId,
        mode,
        rejoined: true
      });
    }

    const [candidateRows] = await promisePool.execute(
      `
        SELECT m.match_id, m.max_players,
               (SELECT COUNT(*) FROM match_players mp WHERE mp.match_id = m.match_id) AS player_count
        FROM matches m
        WHERE m.status = 'waiting'
          AND m.game_mode = ?
          AND (m.is_private = 0 OR m.is_private IS NULL)
          AND m.wait_until > NOW()
        ORDER BY m.created_at ASC
        LIMIT 1
      `,
      [mode]
    );

    const match = candidateRows[0];
    const matchMaxPlayers = match ? Number(match.max_players || env.MAX_PLAYERS) : env.MAX_PLAYERS;

    if (match && Number(match.player_count) < matchMaxPlayers) {
      const matchId = match.match_id;

      const [existingRows] = await promisePool.execute(
        'SELECT id FROM match_players WHERE match_id = ? AND (session_id = ? OR user_id = ?) LIMIT 1',
        [matchId, sessionId, userId]
      );

      if (!existingRows.length) {
        await promisePool.execute(
          `
            INSERT INTO match_players (match_id, user_id, session_id, username, is_ai, last_ping)
            VALUES (?, ?, ?, ?, 0, NOW())
          `,
          [matchId, userId, sessionId, username]
        );
      }

      return jsonResponse(res, {
        success: true,
        matchId,
        mode,
        joined: true
      });
    }

    const matchId = generateUUID();
    const text = getRandomText('sentences', mode);

    await promisePool.execute(
      `
        INSERT INTO matches (match_id, game_mode, text_content, status, is_private, max_players, wait_until)
        VALUES (?, ?, ?, 'waiting', 0, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))
      `,
      [matchId, mode, text, env.MAX_PLAYERS, env.MATCHMAKING_WAIT_TIME]
    );

    await promisePool.execute(
      `
        INSERT INTO match_players (match_id, user_id, session_id, username, is_ai, last_ping)
        VALUES (?, ?, ?, ?, 0, NOW())
      `,
      [matchId, userId, sessionId, username]
    );

    return jsonResponse(res, {
      success: true,
      matchId,
      mode,
      created: true
    });
  } catch (error) {
    if (isDbUnavailable(error)) {
      return jsonResponse(
        res,
        {
          success: false,
          message: 'Database unavailable. Run npm run migrate, then restart the server.'
        },
        503
      );
    }
    const reason = error.message || error.code || 'unknown';
    return jsonResponse(res, { success: false, message: `Server error: ${reason}` }, 500);
  }
});

router.post('/join-challenge', async (req, res) => {
  const matchId = req.body?.matchId ? sanitize(req.body.matchId) : null;

  if (!matchId) {
    return jsonResponse(res, { success: false, message: 'Match ID required' }, 400);
  }

  const user = await getCurrentUser(req, false);
  const userId = user ? user.id : null;
  const sessionId = req.sessionID;
  const username = user ? user.username : getGuestUsername(req);

  try {
    const match = await getMatch(matchId);

    if (!match) {
      const [challengeRows] = await promisePool.execute('SELECT * FROM challenges WHERE match_id = ? LIMIT 1', [matchId]);
      if (challengeRows.length) {
        await promisePool.execute("UPDATE challenges SET status = 'expired' WHERE match_id = ?", [matchId]);
        return jsonResponse(res, { success: false, message: 'Challenge expired. Please try again.' }, 410);
      }

      return jsonResponse(res, { success: false, message: 'Match not found' }, 404);
    }

    if (match.status === 'finished') {
      return jsonResponse(res, { success: false, message: 'Match already finished' }, 400);
    }

    if (match.is_private && userId) {
      const [authorizedRows] = await promisePool.execute(
        `
          SELECT id
          FROM challenges
          WHERE match_id = ? AND (challenger_id = ? OR challenged_id = ?)
          LIMIT 1
        `,
        [matchId, userId, userId]
      );

      if (!authorizedRows.length) {
        const [playerRows] = await promisePool.execute('SELECT id FROM match_players WHERE match_id = ? AND user_id = ? LIMIT 1', [
          matchId,
          userId
        ]);

        if (!playerRows.length) {
          return jsonResponse(res, { success: false, message: 'Not authorized for this match' }, 403);
        }
      }
    }

    const [existingByUserRows] = await promisePool.execute(
      'SELECT id, session_id FROM match_players WHERE match_id = ? AND user_id = ? LIMIT 1',
      [matchId, userId]
    );

    if (existingByUserRows.length) {
      const existingPlayer = existingByUserRows[0];

      if (String(existingPlayer.session_id || '').startsWith('challenge_')) {
        await promisePool.execute('UPDATE match_players SET session_id = ?, last_ping = NOW() WHERE id = ?', [
          sessionId,
          existingPlayer.id
        ]);
      } else {
        await promisePool.execute('UPDATE match_players SET last_ping = NOW() WHERE id = ?', [existingPlayer.id]);
      }

      if (match.is_private && match.status === 'waiting') {
        const [readyRows] = await promisePool.execute(
          `
            SELECT COUNT(*) AS count
            FROM match_players
            WHERE match_id = ? AND is_ai = 0 AND session_id NOT LIKE 'challenge_%'
          `,
          [matchId]
        );

        if (Number(readyRows[0]?.count || 0) >= 2) {
          await promisePool.execute('UPDATE matches SET wait_until = DATE_ADD(NOW(), INTERVAL 3 SECOND) WHERE match_id = ?', [
            matchId
          ]);
        }
      }

      return jsonResponse(res, { success: true, message: 'Rejoined match' });
    }

    const [existingBySessionRows] = await promisePool.execute(
      'SELECT id FROM match_players WHERE match_id = ? AND session_id = ? LIMIT 1',
      [matchId, sessionId]
    );

    if (existingBySessionRows.length) {
      return jsonResponse(res, { success: true, message: 'Already in match' });
    }

    await promisePool.execute(
      `
        INSERT INTO match_players (match_id, user_id, session_id, username, is_ai, last_ping)
        VALUES (?, ?, ?, ?, 0, NOW())
      `,
      [matchId, userId, sessionId, username]
    );

    const [humanCountRows] = await promisePool.execute('SELECT COUNT(*) AS count FROM match_players WHERE match_id = ? AND is_ai = 0', [
      matchId
    ]);

    const humanCount = Number(humanCountRows[0]?.count || 0);
    const matchMaxPlayers = Number(match.max_players || 4);

    if (match.status === 'waiting') {
      if (match.is_private) {
        if (humanCount >= 2) {
          await promisePool.execute('UPDATE matches SET wait_until = DATE_ADD(NOW(), INTERVAL 3 SECOND) WHERE match_id = ?', [
            matchId
          ]);
        }
      } else if (!match.lobby_name) {
        if (humanCount >= 2) {
          await promisePool.execute("UPDATE matches SET status = 'countdown', started_at = NOW() WHERE match_id = ?", [matchId]);
        }
      } else if (humanCount >= matchMaxPlayers) {
        await promisePool.execute('UPDATE matches SET wait_until = NOW() WHERE match_id = ?', [matchId]);
      }
    }

    return jsonResponse(res, { success: true, message: 'Joined match' });
  } catch (error) {
    return jsonResponse(res, { success: false, message: `Server error: ${error.message}` }, 500);
  }
});

router.get('/practice', async (req, res) => {
  const mode = req.query?.mode ? sanitize(req.query.mode) : 'sentences';

  try {
    const text = getRandomText(mode);
    return jsonResponse(res, {
      success: true,
      text,
      wordCount: text.trim().split(/\s+/).length
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Failed to get text' }, 500);
  }
});

router.all('/lobbies', async (req, res) => {
  const action = req.query?.action || 'list';

  try {
    switch (action) {
      case 'list': {
        await promisePool.query(
          `
            DELETE FROM matches
            WHERE status = 'waiting'
              AND is_private = 0
              AND match_id NOT IN (
                SELECT DISTINCT match_id
                FROM match_players
                WHERE is_ai = 0
              )
          `
        );

        const [lobbies] = await promisePool.query(
          `
            SELECT m.match_id, m.game_mode, m.lobby_name, m.max_players, m.created_by, m.created_at,
                   u.username AS creator_username,
                   (SELECT COUNT(*) FROM match_players WHERE match_id = m.match_id AND is_ai = 0) AS player_count
            FROM matches m
            LEFT JOIN users u ON m.created_by = u.id
            WHERE m.status = 'waiting' AND m.is_private = 0
            ORDER BY m.created_at DESC
            LIMIT 20
          `
        );

        const available = lobbies
          .filter((lobby) => Number(lobby.player_count) > 0 && Number(lobby.player_count) < Number(lobby.max_players || 4))
          .map((lobby) => ({
            matchId: lobby.match_id,
            mode: lobby.game_mode,
            name: lobby.lobby_name || (lobby.game_mode === 'squidgame' ? 'Squid Game' : 'Classic Race'),
            maxPlayers: Number(lobby.max_players || 4),
            playerCount: Number(lobby.player_count || 0),
            creator: lobby.creator_username || 'Anonymous'
          }));

        return jsonResponse(res, { success: true, lobbies: available });
      }

      case 'create': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const nameInput = req.body?.name ? sanitize(req.body.name) : '';
        const modeInput = req.body?.mode;
        const mode = ['classic', 'squidgame', 'suddendeath', 'marathon'].includes(modeInput) ? modeInput : 'classic';
        const maxPlayers = Math.min(4, Math.max(2, Number(req.body?.maxPlayers || 4)));
        const isPrivate = Boolean(req.body?.private);

        const user = await getCurrentUser(req, false);
        const userId = user ? user.id : null;
        const sessionId = req.sessionID;
        const username = user ? user.username : getGuestUsername(req);

        const lobbyName = nameInput || (user ? `${username}'s Lobby` : 'Custom Lobby');
        const text = getRandomText('sentences');
        const matchId = generateUUID();
        const inviteCode = isPrivate ? String(require('crypto').createHash('md5').update(`${matchId}${Date.now()}`).digest('hex')).slice(0, 8) : null;

        await promisePool.execute(
          `
            INSERT INTO matches (match_id, game_mode, text_content, status, is_private, wait_until, lobby_name, max_players, created_by, invite_code)
            VALUES (?, ?, ?, 'waiting', ?, DATE_ADD(NOW(), INTERVAL 1 HOUR), ?, ?, ?, ?)
          `,
          [matchId, mode, text, isPrivate ? 1 : 0, lobbyName, maxPlayers, userId, inviteCode]
        );

        await promisePool.execute(
          `
            INSERT INTO match_players (match_id, user_id, session_id, username, is_ai, last_ping)
            VALUES (?, ?, ?, ?, 0, NOW())
          `,
          [matchId, userId, sessionId, username]
        );

        const response = {
          success: true,
          matchId,
          message: 'Lobby created!'
        };

        if (isPrivate && inviteCode) {
          response.inviteCode = inviteCode;
        }

        return jsonResponse(res, response);
      }

      case 'start': {
        if (req.method !== 'POST') {
          return jsonResponse(res, { success: false, message: 'POST required' }, 405);
        }

        const matchId = req.body?.matchId ? sanitize(req.body.matchId) : null;
        if (!matchId) {
          return jsonResponse(res, { success: false, message: 'Match ID required' }, 400);
        }

        const user = await getCurrentUser(req, false);
        const sessionId = req.sessionID;
        const match = await getMatch(matchId);

        if (!match) {
          return jsonResponse(res, { success: false, message: 'Match not found' }, 404);
        }

        if (match.status !== 'waiting') {
          return jsonResponse(res, { success: false, message: 'Match already started' }, 400);
        }

        let isCreator = Boolean(user && Number(match.created_by) === Number(user.id));

        if (!isCreator) {
          const [firstRows] = await promisePool.execute(
            `
              SELECT session_id
              FROM match_players
              WHERE match_id = ? AND is_ai = 0
              ORDER BY created_at ASC
              LIMIT 1
            `,
            [matchId]
          );

          if (firstRows.length && firstRows[0].session_id === sessionId) {
            isCreator = true;
          }
        }

        if (!isCreator) {
          return jsonResponse(res, { success: false, message: 'Only the lobby creator can start the match' }, 403);
        }

        await promisePool.execute('UPDATE matches SET wait_until = NOW() WHERE match_id = ?', [matchId]);
        return jsonResponse(res, { success: true, message: 'Match starting!' });
      }

      default:
        return jsonResponse(res, { success: false, message: 'Invalid action' }, 400);
    }
  } catch (error) {
    if (action === 'list' && isDbUnavailable(error)) {
      return jsonResponse(res, { success: true, lobbies: [] });
    }
    return jsonResponse(res, { success: false, message: `Server error: ${error.message}` }, 500);
  }
});

router.post('/leave', async (req, res) => {
  const matchId = req.body?.matchId ? sanitize(req.body.matchId) : null;
  const sessionId = req.sessionID;

  if (!matchId) {
    return jsonResponse(res, { success: false, message: 'Match ID required' }, 400);
  }

  try {
    const user = await getCurrentUser(req, false);
    const userId = user ? user.id : null;
    const [matchRows] = await promisePool.execute('SELECT status FROM matches WHERE match_id = ? LIMIT 1', [matchId]);
    const match = matchRows[0];

    if (!match) {
      return jsonResponse(res, { success: true, message: 'Match not found' });
    }

    if (match.status === 'waiting') {
      await promisePool.execute('DELETE FROM match_players WHERE match_id = ? AND (session_id = ? OR user_id = ?)', [
        matchId,
        sessionId,
        userId
      ]);

      const [countRows] = await promisePool.execute('SELECT COUNT(*) AS count FROM match_players WHERE match_id = ? AND is_ai = 0', [
        matchId
      ]);
      const humanCount = Number(countRows[0]?.count || 0);

      if (humanCount === 0) {
        await promisePool.execute('DELETE FROM match_players WHERE match_id = ?', [matchId]);
        await promisePool.execute('DELETE FROM matches WHERE match_id = ?', [matchId]);
      }
    } else {
      await promisePool.execute(
        `
          UPDATE match_players
          SET left_match = 1, finished = 1, finish_time = 999999, wpm = 0, accuracy = 0
          WHERE match_id = ? AND (session_id = ? OR user_id = ?) AND finished = 0
        `,
        [matchId, sessionId, userId]
      );

      const [activeRows] = await promisePool.execute(
        `
          SELECT COUNT(*) AS count
          FROM match_players
          WHERE match_id = ?
            AND is_ai = 0
            AND finished = 0
            AND eliminated = 0
            AND left_match = 0
        `,
        [matchId]
      );

      const activeHumans = Number(activeRows[0]?.count || 0);

      if (activeHumans <= 1) {
        if (activeHumans === 1) {
          await promisePool.execute(
            `
              UPDATE match_players
              SET finished = 1, placement = 1
              WHERE match_id = ? AND is_ai = 0 AND finished = 0 AND left_match = 0
            `,
            [matchId]
          );
        }

        await promisePool.execute("UPDATE matches SET status = 'finished', finished_at = NOW() WHERE match_id = ?", [matchId]);
      }
    }

    return jsonResponse(res, { success: true });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.get('/match-state', async (req, res) => {
  const matchId = req.query?.matchId ? sanitize(req.query.matchId) : null;
  if (!matchId) {
    return jsonResponse(res, { success: false, message: 'Match ID required' }, 400);
  }

  const sessionId = req.sessionID;
  const nowMs = Date.now();

  try {
    await promisePool.execute('UPDATE match_players SET last_ping = NOW() WHERE match_id = ? AND session_id = ?', [matchId, sessionId]);

    let match = await getMatch(matchId);
    if (!match) {
      return jsonResponse(res, { success: false, message: 'Match not found' }, 404);
    }

    let players = await getMatchPlayers(matchId);

    const textLength = String(match.text_content || '').length;
    const humanCount = players.filter((player) => !player.is_ai).length;

    if (match.status === 'waiting') {
      const [waitRows] = await promisePool.execute('SELECT NOW() >= ? AS expired', [match.wait_until]);
      const waitExpired = Boolean(waitRows[0]?.expired);

      if (match.is_private) {
        const [readyRows] = await promisePool.execute(
          `
            SELECT COUNT(*) AS count
            FROM match_players
            WHERE match_id = ? AND is_ai = 0 AND session_id NOT LIKE 'challenge_%'
          `,
          [matchId]
        );

        const readyCount = Number(readyRows[0]?.count || 0);

        if (waitExpired && readyCount >= 2) {
          await promisePool.execute("UPDATE matches SET status = 'countdown', started_at = NOW() WHERE match_id = ?", [matchId]);
          match = await getMatch(matchId);
        }
      } else {
        const matchMaxPlayers = Number(match.max_players || env.MAX_PLAYERS);
        const roomFull = humanCount >= matchMaxPlayers;

        if (waitExpired || roomFull) {
          const humanPlayerIds = players.filter((player) => !player.is_ai && player.user_id).map((player) => player.user_id);

          let avgWpm = 70;
          if (humanPlayerIds.length) {
            const [avgRows] = await promisePool.query(
              `
                SELECT AVG(avg_wpm) AS avg
                FROM user_stats
                WHERE user_id IN (${humanPlayerIds.map(() => '?').join(',')})
                  AND avg_wpm > 0
              `,
              humanPlayerIds
            );
            if (avgRows[0]?.avg && Number(avgRows[0].avg) > 0) {
              avgWpm = Math.max(60, Math.round(Number(avgRows[0].avg)));
            }
          }

          const totalPlayers = players.length;
          const aiNames = ['SpeedyBot', 'TypeMaster', 'QuickKeys', 'SwiftType', 'RapidType', 'KeyWizard'];
          aiNames.sort(() => Math.random() - 0.5);

          let slotsToFill = Math.max(env.MIN_PLAYERS_TO_START - totalPlayers, 0);
          if (totalPlayers < matchMaxPlayers && slotsToFill > 0) {
            slotsToFill = Math.min(slotsToFill, matchMaxPlayers - totalPlayers);
          }

          for (let index = 0; index < slotsToFill; index += 1) {
            const variance = index % 2 === 0 ? randomInt(-10, 10) : randomInt(10, 30);
            const aiTargetWpm = Math.max(55, Math.min(180, avgWpm + variance));

            let difficulty;
            if (aiTargetWpm <= 60) difficulty = 'easy';
            else if (aiTargetWpm <= 90) difficulty = 'medium';
            else difficulty = 'hard';

            await promisePool.execute(
              `
                INSERT INTO match_players (match_id, username, is_ai, ai_difficulty, ai_target_wpm, ai_next_char_time)
                VALUES (?, ?, 1, ?, ?, ?)
              `,
              [matchId, aiNames[index % aiNames.length], difficulty, aiTargetWpm, nowMs]
            );
          }

          await promisePool.execute("UPDATE matches SET status = 'countdown', started_at = NOW() WHERE match_id = ?", [matchId]);
          match = await getMatch(matchId);
          players = await getMatchPlayers(matchId);
        }
      }
    }

    if (match.status === 'countdown') {
      const [elapsedRows] = await promisePool.execute('SELECT TIMESTAMPDIFF(SECOND, ?, NOW()) AS elapsed', [match.started_at]);
      const elapsed = Number(elapsedRows[0]?.elapsed || 0);

      if (elapsed >= 5) {
        await promisePool.execute("UPDATE matches SET status = 'racing' WHERE match_id = ?", [matchId]);
        match.status = 'racing';

        await promisePool.execute('UPDATE match_players SET ai_next_char_time = ? WHERE match_id = ? AND is_ai = 1', [nowMs, matchId]);

        if (match.game_mode === 'squidgame') {
          const delay = randomInt(8, 12);
          await promisePool.execute(
            "UPDATE matches SET squid_game_state = 'green', squid_game_next_change = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE match_id = ?",
            [delay, matchId]
          );
          match.squid_game_state = 'green';
        }
      }
    }

    if (match.status === 'racing') {
      const [elapsedRows] = await promisePool.execute('SELECT TIMESTAMPDIFF(SECOND, started_at, NOW()) AS elapsed FROM matches WHERE match_id = ?', [
        matchId
      ]);
      const elapsedSec = Number(elapsedRows[0]?.elapsed || 0);
      const elapsedMs = Math.max(0, (elapsedSec - 5) * 1000);

      if (match.game_mode === 'squidgame' && match.squid_game_next_change) {
        const [changeRows] = await promisePool.execute('SELECT NOW() >= ? AS should_change', [match.squid_game_next_change]);
        if (changeRows[0]?.should_change) {
          const newState = match.squid_game_state === 'green' ? 'red' : 'green';
          const delay = newState === 'green' ? randomInt(6, 12) : randomInt(2, 3);

          await promisePool.execute(
            'UPDATE matches SET squid_game_state = ?, squid_game_next_change = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE match_id = ?',
            [newState, delay, matchId]
          );

          match.squid_game_state = newState;
        }
      }

      for (const player of players) {
        if (!player.is_ai || player.finished || player.eliminated) {
          continue;
        }

        let targetWpm = Number(player.ai_target_wpm || 0);
        if (targetWpm < 50) {
          targetWpm = 70;
        }

        const elapsedMinutes = elapsedMs / 60000;
        let expectedChars = Math.floor(targetWpm * 5 * elapsedMinutes);
        expectedChars = Math.max(0, Math.min(expectedChars, textLength));

        const currentIndex = Number(player.current_index || 0);

        let canType = true;
        if (match.game_mode === 'squidgame' && match.squid_game_state === 'red') {
          canType = false;
        }

        if (canType && expectedChars > currentIndex) {
          const newIndex = expectedChars;
          const progress = textLength > 0 ? (newIndex / textLength) * 100 : 0;
          const wpm = elapsedMs > 0 ? Math.round((newIndex / 5) / (elapsedMs / 60000)) : 0;

          await promisePool.execute(
            'UPDATE match_players SET current_index = ?, progress = ?, wpm = ?, last_update = NOW() WHERE id = ?',
            [newIndex, progress, wpm, player.id]
          );

          if (newIndex >= textLength && !player.finished) {
            const finishedCount = players.filter((entry) => entry.finished).length;
            const placement = finishedCount + 1;

            await promisePool.execute(
              `
                UPDATE match_players
                SET finished = 1, placement = ?, progress = 100, finish_time = ?
                WHERE id = ?
              `,
              [placement, elapsedMs, player.id]
            );

            player.finished = 1;
          }
        }
      }

      players = await getMatchPlayers(matchId);

      const activePlayers = players.filter((player) => !player.eliminated && !player.finished);
      if (!activePlayers.length) {
        await promisePool.execute("UPDATE matches SET status = 'finished', finished_at = NOW() WHERE match_id = ?", [matchId]);
        match.status = 'finished';
      }
    }

    let countdown = null;
    if (match.status === 'countdown' && match.started_at) {
      const [elapsedRows] = await promisePool.execute('SELECT TIMESTAMPDIFF(SECOND, ?, NOW()) AS elapsed', [match.started_at]);
      const elapsed = Number(elapsedRows[0]?.elapsed || 0);
      countdown = Math.max(0, 5 - elapsed);
    }

    let waitingTime = null;
    if (match.status === 'waiting' && match.wait_until) {
      const [waitRows] = await promisePool.execute('SELECT TIMESTAMPDIFF(SECOND, NOW(), ?) AS seconds', [match.wait_until]);
      waitingTime = Math.max(0, Number(waitRows[0]?.seconds || 0));
    }

    if (match.status === 'racing') {
      await promisePool.execute(
        `
          UPDATE match_players
          SET left_match = 1
          WHERE match_id = ?
            AND is_ai = 0
            AND finished = 0
            AND eliminated = 0
            AND left_match = 0
            AND last_ping < DATE_SUB(NOW(), INTERVAL 5 SECOND)
        `,
        [matchId]
      );

      players = await getMatchPlayers(matchId);
      const activeHumans = players.filter((player) => !player.is_ai && !player.finished && !player.eliminated && !player.left_match);
      if (!activeHumans.length) {
        await promisePool.execute("UPDATE matches SET status = 'finished', finished_at = NOW() WHERE match_id = ?", [matchId]);
        match.status = 'finished';
      }
    }

    const userIds = [...new Set(players.filter((player) => player.user_id && !player.is_ai).map((player) => player.user_id))];
    let avatars = new Map();

    if (userIds.length) {
      const [avatarRows] = await promisePool.query(
        `SELECT id, profile_picture FROM users WHERE id IN (${userIds.map(() => '?').join(',')})`,
        userIds
      );
      avatars = new Map(avatarRows.map((row) => [row.id, row.profile_picture]));
    }

    const formattedPlayers = players.map((player) => ({
      id: player.id,
      username: player.username,
      avatar: player.user_id && !player.is_ai ? avatars.get(player.user_id) || null : null,
      isAI: Boolean(player.is_ai),
      isSelf: player.session_id === sessionId,
      progress: Math.round(Number(player.progress || 0) * 100) / 100,
      currentIndex: Number(player.current_index || 0),
      wpm: Number(player.wpm || 0),
      accuracy: Math.round(Number(player.accuracy || 0) * 10) / 10,
      finished: Boolean(player.finished),
      eliminated: Boolean(player.eliminated),
      left: Boolean(player.left_match || false),
      placement: player.placement ? Number(player.placement) : null,
      finishTime: player.finish_time ? Number(player.finish_time) : null
    }));

    formattedPlayers.sort((a, b) => b.progress - a.progress);

    const sendText = ['countdown', 'racing', 'finished'].includes(match.status);

    const currentUser = await getCurrentUser(req, false);
    let isCreator = Boolean(currentUser && Number(match.created_by) === Number(currentUser.id));

    if (!isCreator) {
      const [firstRows] = await promisePool.execute(
        `
          SELECT session_id
          FROM match_players
          WHERE match_id = ? AND is_ai = 0
          ORDER BY created_at ASC
          LIMIT 1
        `,
        [matchId]
      );

      if (firstRows.length && firstRows[0].session_id === sessionId) {
        isCreator = true;
      }
    }

    return jsonResponse(res, {
      success: true,
      match: {
        matchId: match.match_id,
        status: match.status,
        mode: match.game_mode,
        text: sendText ? match.text_content : null,
        countdown,
        waitingTime,
        squidGameState: match.game_mode === 'squidgame' ? match.squid_game_state : null,
        players: formattedPlayers,
        humanCount,
        maxPlayers: Number(match.max_players || env.MAX_PLAYERS),
        isCreator,
        lobbyName: match.lobby_name
      }
    });
  } catch (error) {
    return jsonResponse(res, { success: false, message: `Server error: ${error.message}` }, 500);
  }
});

router.post('/update-progress', async (req, res) => {
  const matchId = req.body?.matchId ? sanitize(req.body.matchId) : null;
  const currentIndex = Number(req.body?.currentIndex || 0);
  const wpm = Number(req.body?.wpm || 0);
  const accuracy = Number(req.body?.accuracy || 100);
  const errors = Number(req.body?.errors || 0);

  if (!matchId) {
    return jsonResponse(res, { success: false, message: 'Match ID required' }, 400);
  }

  const sessionId = req.sessionID;

  try {
    const match = await getMatch(matchId);

    if (!match || match.status !== 'racing') {
      return jsonResponse(res, { success: false, message: 'Race not in progress' }, 400);
    }

    const [playerRows] = await promisePool.execute('SELECT * FROM match_players WHERE match_id = ? AND session_id = ? LIMIT 1', [
      matchId,
      sessionId
    ]);

    if (!playerRows.length) {
      return jsonResponse(res, { success: false, message: 'Player not found' }, 404);
    }

    const player = playerRows[0];

    if (player.eliminated) {
      return jsonResponse(res, { success: false, eliminated: true, message: 'You are eliminated' });
    }

    if (player.finished) {
      return jsonResponse(res, { success: true, finished: true });
    }

    if (match.game_mode === 'suddendeath' && errors > Number(player.errors || 0)) {
      const [finishedRows] = await promisePool.execute(
        'SELECT COUNT(*) AS count FROM match_players WHERE match_id = ? AND (finished = 1 OR eliminated = 1 OR left_match = 1)',
        [matchId]
      );
      const [totalRows] = await promisePool.execute('SELECT COUNT(*) AS count FROM match_players WHERE match_id = ?', [matchId]);
      const finishedCount = Number(finishedRows[0]?.count || 0);
      const totalPlayers = Number(totalRows[0]?.count || 0);
      const placement = Math.max(1, totalPlayers - finishedCount);

      await promisePool.execute(
        `
          UPDATE match_players
          SET eliminated = 1, placement = ?, wpm = ?, accuracy = ?, errors = ?, last_update = NOW(), last_ping = NOW()
          WHERE id = ?
        `,
        [placement, wpm, accuracy, errors, player.id]
      );

      await finishMatchIfAllDone(matchId);

      return jsonResponse(res, {
        success: true,
        eliminated: true,
        message: 'ELIMINATED! No mistakes allowed in Sudden Death!'
      });
    }

    if (match.game_mode === 'squidgame' && match.squid_game_state === 'red') {
      if (currentIndex > Number(player.current_index || 0)) {
        const [finishedRows] = await promisePool.execute(
          'SELECT COUNT(*) AS count FROM match_players WHERE match_id = ? AND (finished = 1 OR eliminated = 1)',
          [matchId]
        );

        const [totalRows] = await promisePool.execute('SELECT COUNT(*) AS count FROM match_players WHERE match_id = ?', [matchId]);

        const finishedCount = Number(finishedRows[0]?.count || 0);
        const totalPlayers = Number(totalRows[0]?.count || 0);
        const placement = totalPlayers - finishedCount;

        await promisePool.execute(
          'UPDATE match_players SET eliminated = 1, placement = ?, wpm = ?, accuracy = ? WHERE id = ?',
          [placement, wpm, accuracy, player.id]
        );

        if (player.user_id) {
          await promisePool.execute(
            'UPDATE user_stats SET squidgame_eliminations = squidgame_eliminations + 1 WHERE user_id = ?',
            [player.user_id]
          );
        }

        await finishMatchIfAllDone(matchId);

        return jsonResponse(res, {
          success: true,
          eliminated: true,
          message: 'ELIMINATED! You typed during red light!'
        });
      }
    }

    const textLength = String(match.text_content || '').length;
    const progress = textLength > 0 ? (currentIndex / textLength) * 100 : 0;

    await promisePool.execute(
      `
        UPDATE match_players
        SET current_index = ?, progress = ?, wpm = ?, accuracy = ?, errors = ?, last_update = NOW()
        WHERE id = ?
      `,
      [currentIndex, progress, wpm, accuracy, errors, player.id]
    );

    return jsonResponse(res, {
      success: true,
      eliminated: false,
      progress
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.post('/ping', async (req, res) => {
  const matchId = req.body?.matchId ? sanitize(req.body.matchId) : null;
  if (!matchId) {
    return jsonResponse(res, { success: false, message: 'Match ID required' }, 400);
  }

  try {
    await promisePool.execute(
      'UPDATE match_players SET last_ping = NOW() WHERE match_id = ? AND session_id = ?',
      [matchId, req.sessionID]
    );

    await promisePool.execute(
      `
        UPDATE match_players
        SET left_match = 1
        WHERE match_id = ?
          AND is_ai = 0
          AND finished = 0
          AND eliminated = 0
          AND left_match = 0
          AND last_ping < DATE_SUB(NOW(), INTERVAL 5 SECOND)
      `,
      [matchId]
    );

    return jsonResponse(res, { success: true });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.post('/finish', async (req, res) => {
  const matchId = req.body?.matchId ? sanitize(req.body.matchId) : null;
  const finishTime = Number(req.body?.finishTime || 0);
  const correctChars = Number(req.body?.correctChars || 0);
  const totalTyped = Number(req.body?.totalTyped || 0);
  const currentIndex = Number(req.body?.currentIndex || 0);

  if (!matchId) {
    return jsonResponse(res, { success: false, message: 'Match ID required' }, 400);
  }
  if (finishTime <= 0) {
    return jsonResponse(res, { success: false, message: 'Invalid finish time' }, 400);
  }

  const sessionId = req.sessionID;
  const currentUser = await getCurrentUser(req, false);
  const userId = currentUser ? currentUser.id : null;

  try {
    const result = await withTransaction(async (connection) => {
      const [matchRows] = await connection.execute('SELECT * FROM matches WHERE match_id = ? FOR UPDATE', [matchId]);
      const match = matchRows[0];

      if (!match || match.status !== 'racing') {
        return { error: { status: 400, message: 'Race not in progress' } };
      }

      const [playerRows] = await connection.execute(
        'SELECT * FROM match_players WHERE match_id = ? AND session_id = ? FOR UPDATE',
        [matchId, sessionId]
      );

      const player = playerRows[0];
      if (!player) {
        return { error: { status: 404, message: 'Player not found' } };
      }

      if (player.finished || player.eliminated) {
        return { error: { status: 400, message: 'Already finished or eliminated' } };
      }

      const textLength = String(match.text_content || '').length;

      if (currentIndex < textLength) {
        return { error: { status: 400, message: 'Text not completed' } };
      }

      const finishTimeMinutes = finishTime / 1000 / 60;
      let serverWpm = finishTimeMinutes > 0 ? Math.round((textLength / 5) / finishTimeMinutes) : 0;
      const maxWpm = 250;
      if (serverWpm > maxWpm) {
        serverWpm = maxWpm;
      }

      let computedAccuracy = totalTyped > 0 ? Math.round((correctChars / totalTyped) * 1000) / 10 : 100;
      if (computedAccuracy > 100) computedAccuracy = 100;
      if (computedAccuracy < 0) computedAccuracy = 0;

      const minTimeMs = ((textLength / 5) / (maxWpm / 60)) * 1000;
      if (finishTime < minTimeMs * 0.8) {
        return { error: { status: 400, message: 'Suspiciously fast completion' } };
      }

      const [finishedRows] = await connection.execute('SELECT COUNT(*) AS count FROM match_players WHERE match_id = ? AND finished = 1', [
        matchId
      ]);
      const placement = Number(finishedRows[0]?.count || 0) + 1;

      await connection.execute(
        `
          UPDATE match_players
          SET finished = 1, placement = ?, progress = 100, wpm = ?, accuracy = ?, finish_time = ?, current_index = ?
          WHERE id = ?
        `,
        [placement, serverWpm, computedAccuracy, finishTime, textLength, player.id]
      );

      const newAchievements = [];

      if (userId) {
        await connection.execute(
          `
            INSERT INTO match_history (match_id, user_id, wpm, accuracy, placement, game_mode, text_length, time_taken_ms)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `,
          [matchId, userId, serverWpm, computedAccuracy, placement, match.game_mode, textLength, finishTime]
        );

        const [statsRows] = await connection.execute('SELECT * FROM user_stats WHERE user_id = ? LIMIT 1', [userId]);
        const stats = statsRows[0];

        if (stats) {
          const newTotalRaces = Number(stats.total_races || 0) + 1;
          const newWins = Number(stats.wins || 0) + (placement === 1 ? 1 : 0);
          const newBestWpm = Math.max(Number(stats.best_wpm || 0), serverWpm);
          const newAvgWpm = ((Number(stats.avg_wpm || 0) * Number(stats.total_races || 0)) + serverWpm) / newTotalRaces;

          const classicInc = match.game_mode === 'classic' ? 1 : 0;
          const squidInc = match.game_mode === 'squidgame' ? 1 : 0;

          await connection.execute(
            `
              UPDATE user_stats
              SET total_races = ?, wins = ?, avg_wpm = ?, best_wpm = ?,
                  total_characters_typed = total_characters_typed + ?,
                  games_played_classic = games_played_classic + ?,
                  games_played_squidgame = games_played_squidgame + ?
              WHERE user_id = ?
            `,
            [newTotalRaces, newWins, newAvgWpm, newBestWpm, textLength, classicInc, squidInc, userId]
          );
        }

        await updateStreak(userId, connection);

        if (computedAccuracy >= 100) {
          const achievement = await awardAchievement(userId, 'perfectionist', connection);
          if (achievement) {
            newAchievements.push(achievement);
          }
        }

        const awarded = await checkAchievements(userId, connection);
        newAchievements.push(...awarded);
      }

      const [countRows] = await connection.execute(
        `
          SELECT COUNT(*) AS total,
                 SUM(finished OR eliminated OR left_match) AS done,
                 SUM(CASE WHEN is_ai = 0 THEN 1 ELSE 0 END) AS humans,
                 SUM(CASE WHEN is_ai = 0 AND (finished OR eliminated OR left_match) THEN 1 ELSE 0 END) AS humans_done
          FROM match_players
          WHERE match_id = ?
        `,
        [matchId]
      );

      const counts = countRows[0] || {};

      if (Number(counts.total || 0) === Number(counts.done || 0) || Number(counts.humans || 0) === Number(counts.humans_done || 0)) {
        await connection.execute("UPDATE matches SET status = 'finished', finished_at = NOW() WHERE match_id = ?", [matchId]);
      }

      return {
        placement,
        wpm: serverWpm,
        accuracy: computedAccuracy,
        newAchievements
      };
    });

    if (result.error) {
      return jsonResponse(res, { success: false, message: result.error.message }, result.error.status);
    }

    return jsonResponse(res, {
      success: true,
      placement: result.placement,
      wpm: result.wpm,
      accuracy: result.accuracy,
      newAchievements: result.newAchievements
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.post('/start-now', async (req, res) => {
  const matchId = req.body?.matchId ? sanitize(req.body.matchId) : null;
  if (!matchId) {
    return jsonResponse(res, { success: false, message: 'Match ID required' }, 400);
  }

  try {
    const match = await getMatch(matchId);
    if (!match) {
      return jsonResponse(res, { success: false, message: 'Match not found' }, 404);
    }

    if (match.status !== 'waiting') {
      return jsonResponse(res, { success: true, message: 'Match already starting' });
    }

    const [playerRows] = await promisePool.execute('SELECT * FROM match_players WHERE match_id = ? AND session_id = ? LIMIT 1', [
      matchId,
      req.sessionID
    ]);

    if (!playerRows.length) {
      return jsonResponse(res, { success: false, message: 'Not in this match' }, 403);
    }

    const [countRows] = await promisePool.execute('SELECT COUNT(*) AS count FROM match_players WHERE match_id = ?', [matchId]);
    const playerCount = Number(countRows[0]?.count || 0);

    const aiNames = ['SpeedyBot', 'TypeMaster', 'QuickKeys', 'SwiftType', 'RapidType', 'KeyWizard'];
    aiNames.sort(() => Math.random() - 0.5);

    let slotsToFill = randomInt(1, 3);
    slotsToFill = Math.min(slotsToFill, env.MAX_PLAYERS - playerCount);

    for (let index = 0; index < slotsToFill; index += 1) {
      const difficulties = ['easy', 'medium', 'hard'];
      const difficulty = difficulties[randomInt(0, difficulties.length - 1)];
      const targetMap = {
        easy: randomInt(35, 50),
        medium: randomInt(55, 75),
        hard: randomInt(80, 100)
      };

      await promisePool.execute(
        `
          INSERT INTO match_players (match_id, username, is_ai, ai_difficulty, ai_target_wpm, ai_next_char_time)
          VALUES (?, ?, 1, ?, ?, ?)
        `,
        [matchId, aiNames[index % aiNames.length], difficulty, targetMap[difficulty], Date.now()]
      );
    }

    await promisePool.execute("UPDATE matches SET status = 'countdown', started_at = NOW() WHERE match_id = ?", [matchId]);
    return jsonResponse(res, { success: true, message: 'Match starting with AI' });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.get('/join-invite', async (req, res) => {
  const inviteCode = req.query?.code ? sanitize(req.query.code) : null;

  if (!inviteCode) {
    return jsonResponse(res, { success: false, message: 'Invite code required' }, 400);
  }

  try {
    const [rows] = await promisePool.execute(
      `
        SELECT m.*,
               (SELECT COUNT(*) FROM match_players WHERE match_id = m.match_id AND is_ai = 0) AS player_count
        FROM matches m
        WHERE m.invite_code = ? AND m.status IN ('waiting', 'countdown')
        LIMIT 1
      `,
      [inviteCode]
    );

    if (!rows.length) {
      return jsonResponse(res, { success: false, message: 'Invalid or expired invite link' }, 404);
    }

    const match = rows[0];
    const maxPlayers = Number(match.max_players || 4);

    if (Number(match.player_count || 0) >= maxPlayers) {
      return jsonResponse(res, { success: false, message: 'Match is full' }, 400);
    }

    const user = await getCurrentUser(req, false);
    if (!user) {
      return jsonResponse(
        res,
        {
          success: false,
          requiresLogin: true,
          message: 'Please log in to join this match',
          matchId: match.match_id
        },
        401
      );
    }

    const [existingRows] = await promisePool.execute(
      'SELECT id FROM match_players WHERE match_id = ? AND (user_id = ? OR session_id = ?) LIMIT 1',
      [match.match_id, user.id, req.sessionID]
    );

    if (existingRows.length) {
      return jsonResponse(res, {
        success: true,
        matchId: match.match_id,
        mode: match.game_mode,
        message: 'Already in match'
      });
    }

    await promisePool.execute(
      `
        INSERT INTO match_players (match_id, user_id, session_id, username, is_ai, last_ping)
        VALUES (?, ?, ?, ?, 0, NOW())
      `,
      [match.match_id, user.id, req.sessionID, user.username]
    );

    return jsonResponse(res, {
      success: true,
      matchId: match.match_id,
      mode: match.game_mode,
      message: 'Joined match!'
    });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.get('/leaderboard', async (req, res) => {
  let sortBy = req.query?.sortBy ? sanitize(req.query.sortBy) : 'best_wpm';
  const limit = Math.min(Number(req.query?.limit || 20), 100);

  const validColumns = ['best_wpm', 'avg_wpm', 'wins', 'total_races'];
  if (!validColumns.includes(sortBy)) {
    sortBy = 'best_wpm';
  }

  try {
    const [rows] = await promisePool.query(
      `
        SELECT u.id, u.player_id, u.username, u.profile_picture, u.is_online,
               s.total_races, s.wins, s.avg_wpm, s.best_wpm,
               CASE WHEN s.total_races > 0 THEN ROUND((s.wins / s.total_races) * 100, 1) ELSE 0 END AS win_rate
        FROM users u
        JOIN user_stats s ON u.id = s.user_id
        WHERE s.total_races > 0
        ORDER BY s.${sortBy} DESC
        LIMIT ${Number.isFinite(limit) ? limit : 20}
      `
    );

    const leaderboard = rows.map((player, index) => ({
      rank: index + 1,
      playerId: player.player_id,
      username: player.username,
      profilePicture: player.profile_picture,
      isOnline: Boolean(player.is_online),
      totalRaces: Number(player.total_races || 0),
      wins: Number(player.wins || 0),
      avgWpm: Math.round(Number(player.avg_wpm || 0) * 10) / 10,
      bestWpm: Number(player.best_wpm || 0),
      winRate: Number(player.win_rate || 0)
    }));

    return jsonResponse(res, { success: true, leaderboard });
  } catch (_) {
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.get('/recent', async (_req, res) => {
  try {
    const [rows] = await promisePool.query(
      `
        SELECT mp.username, mp.wpm, mp.finish_time, mp.created_at AS finishedAt, u.profile_picture AS profilePicture
        FROM match_players mp
        LEFT JOIN users u ON mp.user_id = u.id
        JOIN matches m ON mp.match_id = m.match_id
        WHERE mp.finished = 1 AND mp.is_ai = 0 AND m.status = 'finished'
        ORDER BY mp.created_at DESC
        LIMIT 5
      `
    );

    return jsonResponse(res, { success: true, races: rows });
  } catch (error) {
    if (isDbUnavailable(error)) {
      return jsonResponse(res, { success: true, races: [] });
    }
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.get('/stats', async (_req, res) => {
  try {
    await cleanupSessions();

    await promisePool.query(
      "UPDATE matches SET status = 'finished' WHERE status IN ('waiting', 'countdown', 'racing') AND created_at < DATE_SUB(NOW(), INTERVAL 5 MINUTE) AND (is_private = 0 OR is_private IS NULL)"
    );

    const [matchStatRows] = await promisePool.query(
      `
        SELECT COUNT(DISTINCT match_id) AS total_matches,
               ROUND(AVG(wpm), 1) AS global_avg_wpm,
               MAX(wpm) AS highest_wpm
        FROM match_history
      `
    );

    const [totalUsersRows] = await promisePool.query('SELECT COUNT(*) AS count FROM users');
    const [recentRacesRows] = await promisePool.query(
      "SELECT COUNT(*) AS count FROM match_history WHERE created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)"
    );

    const [topPlayerRows] = await promisePool.query(
      `
        SELECT u.username, u.player_id, s.best_wpm
        FROM users u
        JOIN user_stats s ON u.id = s.user_id
        ORDER BY s.best_wpm DESC
        LIMIT 1
      `
    );

    const matchStats = matchStatRows[0] || {};
    const topPlayer = topPlayerRows[0] || null;

    return jsonResponse(res, {
      success: true,
      stats: {
        totalMatches: Number(matchStats.total_matches || 0),
        globalAvgWpm: Number(matchStats.global_avg_wpm || 0),
        highestWpm: Number(matchStats.highest_wpm || 0),
        onlineUsers: await getOnlineCount(),
        activeMatches: await getActiveMatchCount(),
        totalUsers: Number(totalUsersRows[0]?.count || 0),
        recentRaces: Number(recentRacesRows[0]?.count || 0),
        topPlayer: topPlayer
          ? {
              username: topPlayer.username,
              playerId: topPlayer.player_id,
              bestWpm: Number(topPlayer.best_wpm || 0)
            }
          : null
      }
    });
  } catch (error) {
    if (isDbUnavailable(error)) {
      return jsonResponse(res, {
        success: true,
        stats: {
          totalMatches: 0,
          globalAvgWpm: 0,
          highestWpm: 0,
          onlineUsers: 0,
          activeMatches: 0,
          totalUsers: 0,
          recentRaces: 0,
          topPlayer: null
        }
      });
    }
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.get('/online', async (_req, res) => {
  try {
    const [users] = await promisePool.query(
      `
        SELECT u.player_id, u.username, u.profile_picture, u.is_admin,
               s.best_wpm, s.total_races
        FROM users u
        LEFT JOIN user_stats s ON u.id = s.user_id
        WHERE u.is_online = 1 OR u.last_active > DATE_SUB(NOW(), INTERVAL 5 MINUTE)
        ORDER BY u.last_active DESC
        LIMIT 50
      `
    );

    return jsonResponse(res, {
      success: true,
      count: users.length,
      users: users.map((user) => ({
        playerId: user.player_id,
        username: user.username,
        profilePicture: user.profile_picture,
        isAdmin: Boolean(user.is_admin),
        bestWpm: Number(user.best_wpm || 0),
        totalRaces: Number(user.total_races || 0)
      }))
    });
  } catch (error) {
    if (isDbUnavailable(error)) {
      return jsonResponse(res, { success: true, count: 0, users: [] });
    }
    return jsonResponse(res, { success: false, message: 'Server error' }, 500);
  }
});

router.get('/live', async (_req, res) => {
  try {
    const [matches] = await promisePool.query(
      `
        SELECT m.match_id, m.game_mode, m.lobby_name, m.created_at, m.started_at,
               TIMESTAMPDIFF(SECOND, m.started_at, NOW()) AS elapsed_seconds,
               (SELECT COUNT(*) FROM match_players WHERE match_id = m.match_id AND is_ai = 0) AS human_count,
               (SELECT COUNT(*) FROM match_players WHERE match_id = m.match_id) AS total_players,
               (SELECT MAX(progress) FROM match_players WHERE match_id = m.match_id) AS leader_progress,
               (SELECT mp.username FROM match_players mp WHERE mp.match_id = m.match_id ORDER BY mp.progress DESC LIMIT 1) AS leader_name
        FROM matches m
        WHERE m.status = 'racing'
        ORDER BY m.started_at DESC
        LIMIT 20
      `
    );

    const liveMatches = [];

    for (const match of matches) {
      const [players] = await promisePool.execute(
        `
          SELECT mp.username, mp.progress, mp.is_ai, mp.eliminated, u.profile_picture
          FROM match_players mp
          LEFT JOIN users u ON mp.user_id = u.id
          WHERE mp.match_id = ?
          ORDER BY mp.progress DESC
          LIMIT 4
        `,
        [match.match_id]
      );

      liveMatches.push({
        matchId: match.match_id,
        mode: match.game_mode,
        name: match.lobby_name || (match.game_mode === 'squidgame' ? 'Squid Game' : 'Classic Race'),
        humanCount: Number(match.human_count || 0),
        totalPlayers: Number(match.total_players || 0),
        elapsedSeconds: Math.max(0, Number(match.elapsed_seconds || 0)),
        leaderProgress: Math.round(Number(match.leader_progress || 0) * 10) / 10,
        leaderName: match.leader_name || 'Unknown',
        players: players.map((player) => ({
          username: player.username,
          progress: Math.round(Number(player.progress || 0) * 10) / 10,
          isAI: Boolean(player.is_ai),
          eliminated: Boolean(player.eliminated),
          avatar: player.profile_picture
        }))
      });
    }

    return jsonResponse(res, { success: true, matches: liveMatches, count: liveMatches.length });
  } catch (error) {
    if (isDbUnavailable(error)) {
      return jsonResponse(res, { success: true, matches: [], count: 0 });
    }
    return jsonResponse(res, { success: false, message: `Server error: ${error.message}` }, 500);
  }
});

module.exports = router;
