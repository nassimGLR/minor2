CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id INTEGER UNIQUE,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT DEFAULT NULL,
  email TEXT UNIQUE DEFAULT NULL,
  password_hash TEXT NOT NULL,
  profile_picture TEXT DEFAULT NULL,
  profile_banner TEXT DEFAULT NULL,
  primary_color TEXT DEFAULT '#1a1a2e',
  accent_color TEXT DEFAULT '#1a1a1a',
  status_message TEXT DEFAULT NULL,
  bio TEXT DEFAULT NULL,
  pronouns TEXT DEFAULT NULL,
  timezone TEXT DEFAULT NULL,
  country TEXT DEFAULT NULL,
  is_admin INTEGER DEFAULT 0,
  show_admin_badge INTEGER DEFAULT 1,
  is_banned INTEGER DEFAULT 0,
  ban_reason TEXT DEFAULT NULL,
  is_online INTEGER DEFAULT 0,
  last_active TEXT DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_player_id ON users(player_id);
CREATE INDEX IF NOT EXISTS idx_users_online ON users(is_online);

CREATE TABLE IF NOT EXISTS user_stats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER UNIQUE,
  total_races INTEGER DEFAULT 0,
  wins INTEGER DEFAULT 0,
  avg_wpm REAL DEFAULT 0,
  best_wpm INTEGER DEFAULT 0,
  total_characters_typed INTEGER DEFAULT 0,
  games_played_classic INTEGER DEFAULT 0,
  games_played_squidgame INTEGER DEFAULT 0,
  squidgame_eliminations INTEGER DEFAULT 0,
  current_streak INTEGER DEFAULT 0,
  best_streak INTEGER DEFAULT 0,
  last_played_date TEXT DEFAULT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_badges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  badge_id TEXT NOT NULL,
  awarded_by INTEGER DEFAULT NULL,
  awarded_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, badge_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_user_badges_user ON user_badges(user_id);

CREATE TABLE IF NOT EXISTS custom_badges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  badge_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  icon_url TEXT NOT NULL,
  color TEXT DEFAULT '#ffffff',
  created_by INTEGER DEFAULT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_custom_badges_badge_id ON custom_badges(badge_id);

CREATE TABLE IF NOT EXISTS friends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  friend_id INTEGER NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, friend_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_friends_status ON friends(status);

CREATE TABLE IF NOT EXISTS profile_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_user_id INTEGER NOT NULL,
  commenter_id INTEGER NOT NULL,
  reply_to_id INTEGER DEFAULT NULL,
  content TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (profile_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (commenter_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_profile_comments_profile ON profile_comments(profile_user_id);

CREATE TABLE IF NOT EXISTS texts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  difficulty TEXT DEFAULT 'medium',
  word_count INTEGER NOT NULL,
  category TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_texts_difficulty ON texts(difficulty);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT UNIQUE NOT NULL,
  game_mode TEXT DEFAULT 'classic',
  text_content TEXT,
  status TEXT DEFAULT 'waiting' CHECK (status IN ('waiting', 'countdown', 'racing', 'finished')),
  max_players INTEGER DEFAULT 4,
  is_private INTEGER DEFAULT 0,
  lobby_name TEXT DEFAULT NULL,
  created_by INTEGER DEFAULT NULL,
  invite_code TEXT DEFAULT NULL,
  squid_game_state TEXT DEFAULT 'green',
  squid_game_next_change TEXT DEFAULT NULL,
  wait_until TEXT DEFAULT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  started_at TEXT DEFAULT NULL,
  finished_at TEXT DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_matches_match_id ON matches(match_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_matches_private ON matches(is_private, status);
CREATE INDEX IF NOT EXISTS idx_matches_invite_code ON matches(invite_code);

CREATE TABLE IF NOT EXISTS match_players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL,
  user_id INTEGER DEFAULT NULL,
  session_id TEXT DEFAULT NULL,
  username TEXT NOT NULL,
  is_ai INTEGER DEFAULT 0,
  ai_difficulty TEXT DEFAULT NULL,
  ai_target_wpm INTEGER DEFAULT 60,
  ai_next_char_time INTEGER DEFAULT 0,
  progress REAL DEFAULT 0,
  current_index INTEGER DEFAULT 0,
  wpm INTEGER DEFAULT 0,
  accuracy REAL DEFAULT 100,
  errors INTEGER DEFAULT 0,
  finished INTEGER DEFAULT 0,
  eliminated INTEGER DEFAULT 0,
  left_match INTEGER DEFAULT 0,
  last_ping TEXT DEFAULT CURRENT_TIMESTAMP,
  placement INTEGER DEFAULT NULL,
  finish_time INTEGER DEFAULT NULL,
  last_update TEXT DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_match_players_match_id ON match_players(match_id);
CREATE INDEX IF NOT EXISTS idx_match_players_session_id ON match_players(session_id);
CREATE INDEX IF NOT EXISTS idx_match_players_user_id ON match_players(user_id);

CREATE TABLE IF NOT EXISTS match_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL,
  user_id INTEGER DEFAULT NULL,
  wpm INTEGER NOT NULL,
  accuracy REAL NOT NULL,
  placement INTEGER NOT NULL,
  game_mode TEXT DEFAULT 'classic',
  text_length INTEGER DEFAULT NULL,
  time_taken_ms INTEGER DEFAULT NULL,
  was_eliminated INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_match_history_user_id ON match_history(user_id);

CREATE TABLE IF NOT EXISTS active_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT UNIQUE NOT NULL,
  user_id INTEGER DEFAULT NULL,
  last_ping TEXT DEFAULT CURRENT_TIMESTAMP,
  ip_address TEXT DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_active_sessions_ping ON active_sessions(last_ping);

CREATE TABLE IF NOT EXISTS user_achievements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  achievement_id TEXT NOT NULL,
  earned_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, achievement_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON user_achievements(user_id);

CREATE TABLE IF NOT EXISTS challenges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  challenger_id INTEGER NOT NULL,
  challenged_id INTEGER NOT NULL,
  match_id TEXT DEFAULT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'completed', 'expired', 'finished')),
  game_mode TEXT DEFAULT 'classic',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT DEFAULT NULL,
  FOREIGN KEY (challenger_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (challenged_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_challenges_challenged ON challenges(challenged_id, status);
CREATE INDEX IF NOT EXISTS idx_challenges_challenger ON challenges(challenger_id);
