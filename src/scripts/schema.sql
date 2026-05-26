CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  player_id INT UNIQUE,
  username VARCHAR(50) UNIQUE NOT NULL,
  display_name VARCHAR(50) DEFAULT NULL,
  email VARCHAR(255) UNIQUE NULL,
  password_hash VARCHAR(255) NOT NULL,
  profile_picture VARCHAR(255) DEFAULT NULL,
  profile_banner VARCHAR(255) DEFAULT NULL,
  primary_color VARCHAR(7) DEFAULT '#1a1a2e',
  accent_color VARCHAR(7) DEFAULT '#1a1a1a',
  status_message VARCHAR(100) DEFAULT NULL,
  bio TEXT DEFAULT NULL,
  pronouns VARCHAR(50) DEFAULT NULL,
  timezone VARCHAR(50) DEFAULT NULL,
  country VARCHAR(2) DEFAULT NULL,
  is_admin TINYINT(1) DEFAULT 0,
  show_admin_badge TINYINT(1) DEFAULT 1,
  is_banned TINYINT(1) DEFAULT 0,
  ban_reason TEXT DEFAULT NULL,
  is_online TINYINT(1) DEFAULT 0,
  last_active DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_username (username),
  INDEX idx_player_id (player_id),
  INDEX idx_online (is_online)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_stats (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNIQUE,
  total_races INT DEFAULT 0,
  wins INT DEFAULT 0,
  avg_wpm DECIMAL(5,2) DEFAULT 0,
  best_wpm INT DEFAULT 0,
  total_characters_typed BIGINT DEFAULT 0,
  games_played_classic INT DEFAULT 0,
  games_played_squidgame INT DEFAULT 0,
  squidgame_eliminations INT DEFAULT 0,
  current_streak INT DEFAULT 0,
  best_streak INT DEFAULT 0,
  last_played_date DATE DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_badges (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  badge_id VARCHAR(50) NOT NULL,
  awarded_by INT DEFAULT NULL,
  awarded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_badge (user_id, badge_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS custom_badges (
  id INT AUTO_INCREMENT PRIMARY KEY,
  badge_id VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  icon_url VARCHAR(255) NOT NULL,
  color VARCHAR(7) DEFAULT '#ffffff',
  created_by INT DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_badge_id (badge_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS friends (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  friend_id INT NOT NULL,
  status ENUM('pending', 'accepted', 'blocked') DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_friendship (user_id, friend_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS profile_comments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  profile_user_id INT NOT NULL,
  commenter_id INT NOT NULL,
  reply_to_id INT DEFAULT NULL,
  content TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (profile_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (commenter_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_profile (profile_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS texts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  content TEXT NOT NULL,
  difficulty VARCHAR(20) DEFAULT 'medium',
  word_count INT NOT NULL,
  category VARCHAR(50),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_difficulty (difficulty)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS matches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  match_id VARCHAR(36) UNIQUE NOT NULL,
  game_mode VARCHAR(20) DEFAULT 'classic',
  text_content TEXT,
  status ENUM('waiting', 'countdown', 'racing', 'finished') DEFAULT 'waiting',
  max_players INT DEFAULT 4,
  is_private TINYINT(1) DEFAULT 0,
  lobby_name VARCHAR(50) DEFAULT NULL,
  created_by INT DEFAULT NULL,
  invite_code VARCHAR(16) DEFAULT NULL,
  squid_game_state VARCHAR(10) DEFAULT 'green',
  squid_game_next_change DATETIME DEFAULT NULL,
  wait_until DATETIME DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  started_at DATETIME DEFAULT NULL,
  finished_at DATETIME DEFAULT NULL,
  INDEX idx_match_id (match_id),
  INDEX idx_status (status),
  INDEX idx_private (is_private, status),
  INDEX idx_invite_code (invite_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS match_players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  match_id VARCHAR(36) NOT NULL,
  user_id INT DEFAULT NULL,
  session_id VARCHAR(64) DEFAULT NULL,
  username VARCHAR(50) NOT NULL,
  is_ai TINYINT(1) DEFAULT 0,
  ai_difficulty VARCHAR(20) DEFAULT NULL,
  ai_target_wpm INT DEFAULT 60,
  ai_next_char_time BIGINT DEFAULT 0,
  progress DECIMAL(5,2) DEFAULT 0,
  current_index INT DEFAULT 0,
  wpm INT DEFAULT 0,
  accuracy DECIMAL(5,2) DEFAULT 100,
  errors INT DEFAULT 0,
  finished TINYINT(1) DEFAULT 0,
  eliminated TINYINT(1) DEFAULT 0,
  left_match TINYINT(1) DEFAULT 0,
  last_ping DATETIME DEFAULT CURRENT_TIMESTAMP,
  placement INT DEFAULT NULL,
  finish_time INT DEFAULT NULL,
  last_update DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_match_id (match_id),
  INDEX idx_session_id (session_id),
  INDEX idx_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS match_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  match_id VARCHAR(36) NOT NULL,
  user_id INT DEFAULT NULL,
  wpm INT NOT NULL,
  accuracy DECIMAL(5,2) NOT NULL,
  placement INT NOT NULL,
  game_mode VARCHAR(20) DEFAULT 'classic',
  text_length INT DEFAULT NULL,
  time_taken_ms INT DEFAULT NULL,
  was_eliminated TINYINT(1) DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_id (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS active_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  session_id VARCHAR(128) UNIQUE NOT NULL,
  user_id INT DEFAULT NULL,
  last_ping DATETIME DEFAULT CURRENT_TIMESTAMP,
  ip_address VARCHAR(45) DEFAULT NULL,
  INDEX idx_ping (last_ping)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_achievements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  achievement_id VARCHAR(50) NOT NULL,
  earned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_achievement (user_id, achievement_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS challenges (
  id INT AUTO_INCREMENT PRIMARY KEY,
  challenger_id INT NOT NULL,
  challenged_id INT NOT NULL,
  match_id VARCHAR(36) DEFAULT NULL,
  status ENUM('pending', 'accepted', 'declined', 'completed', 'expired') DEFAULT 'pending',
  game_mode VARCHAR(20) DEFAULT 'classic',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME DEFAULT NULL,
  FOREIGN KEY (challenger_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (challenged_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_challenged (challenged_id, status),
  INDEX idx_challenger (challenger_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

