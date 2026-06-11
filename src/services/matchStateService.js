const { promisePool } = require('../db/pool');
const { env } = require('../config/env');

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

async function markPlayerActive(matchId, sessionId) {
  if (!matchId || !sessionId) return;
  await promisePool.execute('UPDATE match_players SET last_ping = NOW() WHERE match_id = ? AND session_id = ?', [matchId, sessionId]);
}

async function finishMatchIfAllDone(matchId, connection = promisePool) {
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
  const total = Number(counts.total || 0);
  const done = Number(counts.done || 0);
  const humans = Number(counts.humans || 0);
  const humansDone = Number(counts.humans_done || 0);

  if ((total > 0 && total === done) || (humans > 0 && humans === humansDone)) {
    await connection.execute("UPDATE matches SET status = 'finished', finished_at = NOW() WHERE match_id = ?", [matchId]);
    return true;
  }

  return false;
}

async function getMatchSnapshot(matchId) {
  const nowMs = Date.now();

  let match = await getMatch(matchId);
  if (!match) {
    return { success: false, status: 404, message: 'Match not found' };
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
      if (!player.is_ai || player.finished || player.eliminated) continue;

      let targetWpm = Number(player.ai_target_wpm || 0);
      if (targetWpm < 50) targetWpm = 70;

      const elapsedMinutes = elapsedMs / 60000;
      let expectedChars = Math.floor(targetWpm * 5 * elapsedMinutes);
      expectedChars = Math.max(0, Math.min(expectedChars, textLength));

      const currentIndex = Number(player.current_index || 0);
      const canType = !(match.game_mode === 'squidgame' && match.squid_game_state === 'red');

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

  const formattedPlayers = players
    .map((player) => ({
      id: player.id,
      sessionId: player.session_id,
      username: player.username,
      avatar: player.user_id && !player.is_ai ? avatars.get(player.user_id) || null : null,
      isAI: Boolean(player.is_ai),
      progress: Math.round(Number(player.progress || 0) * 100) / 100,
      currentIndex: Number(player.current_index || 0),
      wpm: Number(player.wpm || 0),
      accuracy: Math.round(Number(player.accuracy || 0) * 10) / 10,
      finished: Boolean(player.finished),
      eliminated: Boolean(player.eliminated),
      left: Boolean(player.left_match || false),
      placement: player.placement ? Number(player.placement) : null,
      finishTime: player.finish_time ? Number(player.finish_time) : null
    }))
    .sort((a, b) => b.progress - a.progress);

  const firstHuman = players.find((player) => !player.is_ai);
  const sendText = ['countdown', 'racing', 'finished'].includes(match.status);

  return {
    success: true,
    snapshot: {
      match,
      countdown,
      waitingTime,
      humanCount,
      maxPlayers: Number(match.max_players || env.MAX_PLAYERS),
      firstHumanSessionId: firstHuman?.session_id || null,
      sendText,
      players: formattedPlayers
    }
  };
}

function formatMatchSnapshot(snapshot, req) {
  const sessionId = req.sessionID;
  const userId = req.session?.user_id;
  const { match } = snapshot;
  const isCreator =
    Boolean(userId && Number(match.created_by) === Number(userId)) ||
    Boolean(snapshot.firstHumanSessionId && snapshot.firstHumanSessionId === sessionId);

  return {
    matchId: match.match_id,
    status: match.status,
    mode: match.game_mode,
    text: snapshot.sendText ? match.text_content : null,
    countdown: snapshot.countdown,
    waitingTime: snapshot.waitingTime,
    squidGameState: match.game_mode === 'squidgame' ? match.squid_game_state : null,
    players: snapshot.players.map((player) => {
      const { sessionId: playerSessionId, ...publicPlayer } = player;
      return {
        ...publicPlayer,
        isSelf: playerSessionId === sessionId
      };
    }),
    humanCount: snapshot.humanCount,
    maxPlayers: snapshot.maxPlayers,
    isCreator,
    lobbyName: match.lobby_name
  };
}

async function getMatchStateForRequest(req, matchId) {
  await markPlayerActive(matchId, req.sessionID);
  const result = await getMatchSnapshot(matchId);
  if (!result.success) return result;
  return {
    success: true,
    match: formatMatchSnapshot(result.snapshot, req)
  };
}

async function updatePlayerProgress(req, payload) {
  const matchId = payload?.matchId;
  const currentIndex = Number(payload?.currentIndex || 0);
  const wpm = Number(payload?.wpm || 0);
  const accuracy = Number(payload?.accuracy || 100);
  const errors = Number(payload?.errors || 0);

  if (!matchId) {
    return { success: false, status: 400, message: 'Match ID required' };
  }

  const sessionId = req.sessionID;

  const match = await getMatch(matchId);
  if (!match || match.status !== 'racing') {
    return { success: false, status: 400, message: 'Race not in progress' };
  }

  const [playerRows] = await promisePool.execute('SELECT * FROM match_players WHERE match_id = ? AND session_id = ? LIMIT 1', [
    matchId,
    sessionId
  ]);

  if (!playerRows.length) {
    return { success: false, status: 404, message: 'Player not found' };
  }

  const player = playerRows[0];
  if (player.eliminated) {
    return { success: false, eliminated: true, message: 'You are eliminated' };
  }

  if (player.finished) {
    return { success: true, finished: true };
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

    return {
      success: true,
      eliminated: true,
      message: 'ELIMINATED! No mistakes allowed in Sudden Death!'
    };
  }

  if (match.game_mode === 'squidgame' && match.squid_game_state === 'red' && currentIndex > Number(player.current_index || 0)) {
    const [finishedRows] = await promisePool.execute(
      'SELECT COUNT(*) AS count FROM match_players WHERE match_id = ? AND (finished = 1 OR eliminated = 1)',
      [matchId]
    );
    const [totalRows] = await promisePool.execute('SELECT COUNT(*) AS count FROM match_players WHERE match_id = ?', [matchId]);
    const finishedCount = Number(finishedRows[0]?.count || 0);
    const totalPlayers = Number(totalRows[0]?.count || 0);
    const placement = totalPlayers - finishedCount;

    await promisePool.execute('UPDATE match_players SET eliminated = 1, placement = ?, wpm = ?, accuracy = ? WHERE id = ?', [
      placement,
      wpm,
      accuracy,
      player.id
    ]);

    if (player.user_id) {
      await promisePool.execute('UPDATE user_stats SET squidgame_eliminations = squidgame_eliminations + 1 WHERE user_id = ?', [
        player.user_id
      ]);
    }

    await finishMatchIfAllDone(matchId);

    return {
      success: true,
      eliminated: true,
      message: 'ELIMINATED! You typed during red light!'
    };
  }

  const textLength = String(match.text_content || '').length;
  const progress = textLength > 0 ? (currentIndex / textLength) * 100 : 0;

  await promisePool.execute(
    `
      UPDATE match_players
      SET current_index = ?, progress = ?, wpm = ?, accuracy = ?, errors = ?, last_update = NOW(), last_ping = NOW()
      WHERE id = ?
    `,
    [currentIndex, progress, wpm, accuracy, errors, player.id]
  );

  return {
    success: true,
    eliminated: false,
    progress
  };
}

module.exports = {
  formatMatchSnapshot,
  getMatchSnapshot,
  getMatchStateForRequest,
  markPlayerActive,
  finishMatchIfAllDone,
  updatePlayerProgress
};
