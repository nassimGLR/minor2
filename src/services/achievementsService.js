const ACHIEVEMENTS = {
  first_race: { name: 'First Steps', description: 'Complete your first race', icon: '🎯', category: 'milestone' },
  first_win: { name: 'Winner', description: 'Win your first race', icon: '🏆', category: 'milestone' },

  speed_50: { name: 'Getting Faster', description: 'Reach 50 WPM in a race', icon: '⚡', category: 'speed' },
  speed_75: { name: 'Quick Fingers', description: 'Reach 75 WPM in a race', icon: '💨', category: 'speed' },
  speed_100: { name: 'Speed Demon', description: 'Reach 100 WPM in a race', icon: '🔥', category: 'speed' },
  speed_125: { name: 'Lightning Fast', description: 'Reach 125 WPM in a race', icon: '⚡', category: 'speed' },
  speed_150: { name: 'Legendary', description: 'Reach 150 WPM in a race', icon: '👑', category: 'speed' },

  perfectionist: { name: 'Perfectionist', description: 'Complete a race with 100% accuracy', icon: '✨', category: 'accuracy' },
  accurate_10: { name: 'Precision', description: '10 races with 95%+ accuracy', icon: '🎯', category: 'accuracy' },

  races_10: { name: 'Warming Up', description: 'Complete 10 races', icon: '🏃', category: 'dedication' },
  races_50: { name: 'Regular', description: 'Complete 50 races', icon: '💪', category: 'dedication' },
  races_100: { name: 'Dedicated', description: 'Complete 100 races', icon: '🌟', category: 'dedication' },
  races_500: { name: 'Veteran', description: 'Complete 500 races', icon: '🎖️', category: 'dedication' },
  races_1000: { name: 'Legend', description: 'Complete 1000 races', icon: '🏅', category: 'dedication' },

  wins_5: { name: 'Champion', description: 'Win 5 races', icon: '🥇', category: 'competitive' },
  wins_25: { name: 'Dominator', description: 'Win 25 races', icon: '🏆', category: 'competitive' },
  wins_100: { name: 'Unstoppable', description: 'Win 100 races', icon: '👑', category: 'competitive' },

  streak_3: { name: 'On Fire', description: '3 day streak', icon: '🔥', category: 'streak' },
  streak_7: { name: 'Week Warrior', description: '7 day streak', icon: '📅', category: 'streak' },
  streak_30: { name: 'Monthly Master', description: '30 day streak', icon: '🗓️', category: 'streak' },

  squid_survivor: { name: 'Survivor', description: 'Win a Squid Game race', icon: '🦑', category: 'squidgame' },
  squid_master: { name: 'Squid Master', description: 'Win 10 Squid Game races', icon: '🎭', category: 'squidgame' },

  social_5: { name: 'Social', description: 'Add 5 friends', icon: '👥', category: 'social' },
  social_20: { name: 'Popular', description: 'Add 20 friends', icon: '🌟', category: 'social' }
};

function withId(achievementId) {
  return {
    ...ACHIEVEMENTS[achievementId],
    id: achievementId
  };
}

async function checkAchievements(userId, db) {
  const [statsRows] = await db.execute('SELECT * FROM user_stats WHERE user_id = ?', [userId]);
  if (!statsRows.length) {
    return [];
  }

  const stats = statsRows[0];
  const [existingRows] = await db.execute('SELECT achievement_id FROM user_achievements WHERE user_id = ?', [userId]);
  const existing = new Set(existingRows.map((row) => row.achievement_id));

  const toAward = [];

  if (stats.total_races >= 1) toAward.push('first_race');
  if (stats.total_races >= 10) toAward.push('races_10');
  if (stats.total_races >= 50) toAward.push('races_50');
  if (stats.total_races >= 100) toAward.push('races_100');
  if (stats.total_races >= 500) toAward.push('races_500');
  if (stats.total_races >= 1000) toAward.push('races_1000');

  if (stats.wins >= 1) toAward.push('first_win');
  if (stats.wins >= 5) toAward.push('wins_5');
  if (stats.wins >= 25) toAward.push('wins_25');
  if (stats.wins >= 100) toAward.push('wins_100');

  if (stats.best_wpm >= 50) toAward.push('speed_50');
  if (stats.best_wpm >= 75) toAward.push('speed_75');
  if (stats.best_wpm >= 100) toAward.push('speed_100');
  if (stats.best_wpm >= 125) toAward.push('speed_125');
  if (stats.best_wpm >= 150) toAward.push('speed_150');

  if (stats.best_streak >= 3) toAward.push('streak_3');
  if (stats.best_streak >= 7) toAward.push('streak_7');
  if (stats.best_streak >= 30) toAward.push('streak_30');

  const [squidRows] = await db.execute(
    "SELECT COUNT(*) AS count FROM match_history WHERE user_id = ? AND game_mode = 'squidgame' AND placement = 1",
    [userId]
  );
  const squidWins = Number(squidRows[0]?.count || 0);
  if (squidWins >= 1) toAward.push('squid_survivor');
  if (squidWins >= 10) toAward.push('squid_master');

  const [friendRows] = await db.execute(
    "SELECT COUNT(*) AS count FROM friends WHERE (user_id = ? OR friend_id = ?) AND status = 'accepted'",
    [userId, userId]
  );
  const friendCount = Number(friendRows[0]?.count || 0);
  if (friendCount >= 5) toAward.push('social_5');
  if (friendCount >= 20) toAward.push('social_20');

  const awarded = [];
  for (const achievementId of toAward) {
    if (existing.has(achievementId)) {
      continue;
    }

    try {
      await db.execute('INSERT INTO user_achievements (user_id, achievement_id) VALUES (?, ?)', [userId, achievementId]);
      awarded.push(withId(achievementId));
      existing.add(achievementId);
    } catch (_) {
      // ignore duplicate races in concurrent finish events
    }
  }

  return awarded;
}

async function awardAchievement(userId, achievementId, db) {
  if (!ACHIEVEMENTS[achievementId]) {
    return null;
  }

  try {
    const [result] = await db.execute('INSERT IGNORE INTO user_achievements (user_id, achievement_id) VALUES (?, ?)', [
      userId,
      achievementId
    ]);

    if (result.affectedRows > 0) {
      return withId(achievementId);
    }
  } catch (_) {
    // no-op
  }

  return null;
}

async function getUserAchievements(userId, db) {
  const [rows] = await db.execute(
    'SELECT achievement_id, earned_at FROM user_achievements WHERE user_id = ? ORDER BY earned_at DESC',
    [userId]
  );

  return rows
    .filter((row) => ACHIEVEMENTS[row.achievement_id])
    .map((row) => ({
      ...withId(row.achievement_id),
      earnedAt: row.earned_at
    }));
}

async function updateStreak(userId, db) {
  const [rows] = await db.execute(
    'SELECT current_streak, best_streak, last_played_date FROM user_stats WHERE user_id = ? LIMIT 1',
    [userId]
  );

  if (!rows.length) {
    return;
  }

  const stats = rows[0];
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);

  const lastPlayed = stats.last_played_date ? new Date(stats.last_played_date).toISOString().slice(0, 10) : null;

  if (lastPlayed === todayStr) {
    return;
  }

  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  let currentStreak = Number(stats.current_streak || 0);
  let bestStreak = Number(stats.best_streak || 0);

  if (lastPlayed === yesterday) {
    currentStreak += 1;
  } else {
    currentStreak = 1;
  }

  if (currentStreak > bestStreak) {
    bestStreak = currentStreak;
  }

  await db.execute(
    'UPDATE user_stats SET current_streak = ?, best_streak = ?, last_played_date = ? WHERE user_id = ?',
    [currentStreak, bestStreak, todayStr, userId]
  );
}

module.exports = {
  ACHIEVEMENTS,
  checkAchievements,
  awardAchievement,
  getUserAchievements,
  updateStreak
};
