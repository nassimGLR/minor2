

const App = {
  currentView: 'home',
  user: null,
  topPlayer: null,
  statsInterval: null,
  presenceInterval: null,
  challengeInterval: null,
  notificationInterval: null,
  hasPendingChallenges: false,
  darkMode: false,
  isBanned: false,
  baseUrl: '', 

  async init() {
    
    this.baseUrl = this.detectBaseUrl();
    
    this.loadDarkMode();
    this.updateAuthUI(null);
    
    
    window.addEventListener('popstate', () => this.handleRoute());
    
    
    this.initMobileTooltips();

    try {
      await this.checkAuth();
    } finally {
      this.handleRoute();
      this.loadGlobalStats();
      this.startStatsPoll();
      this.startPresenceHeartbeat();
      document.documentElement.classList.add('app-ready');
      document.body.classList.remove('app-loading');
    }
  },

  initMobileTooltips() {
    
    if (!('ontouchstart' in window)) return;
    
    document.addEventListener('click', (e) => {
      const tooltipEl = e.target.closest('.custom-tooltip, .achievement-mini');
      
      
      if (tooltipEl) {
        e.preventDefault();
        e.stopPropagation();
        
        
        const wasActive = tooltipEl.classList.contains('tooltip-active');
        
        
        document.querySelectorAll('.tooltip-active').forEach(el => {
          el.classList.remove('tooltip-active');
        });
        
        
        if (!wasActive) {
          tooltipEl.classList.add('tooltip-active');
        }
      } else {
        
        document.querySelectorAll('.tooltip-active').forEach(el => {
          el.classList.remove('tooltip-active');
        });
      }
    });
  },

  detectBaseUrl() {
    
    const baseTag = document.querySelector('base');
    if (baseTag && baseTag.href) {
      
      return new URL(baseTag.href).pathname.replace(/\/$/, '');
    }
    
    
    const scripts = document.getElementsByTagName('script');
    for (let script of scripts) {
      if (script.src.includes('js/app.js')) {
        const url = new URL(script.src);
        return url.pathname.replace('/js/app.js', '');
      }
    }
    
    
    const path = window.location.pathname;
    const match = path.match(/^(.*?)(\/(?:profile|game|leaderboard|friends|admin|home|invite)(?:\/|$))/);
    if (match) {
      return match[1];
    }
    
    return '';
  },

  api(endpoint) {
    const normalizedEndpoint = String(endpoint).replace(/\.php(?=($|[?#]))/g, '');
    return `${this.baseUrl}/api/${normalizedEndpoint}`;
  },

  url(path) {
    return `${this.baseUrl}/${path}`.replace(/\/+/g, '/').replace(':/', '://');
  },

  loadDarkMode() {
    this.darkMode = localStorage.getItem('darkMode') === 'true';
    this.applyDarkMode();
  },

  toggleDarkMode() {
    this.darkMode = !this.darkMode;
    localStorage.setItem('darkMode', this.darkMode);
    this.applyDarkMode();
  },

  applyDarkMode() {
    document.documentElement.classList.toggle('dark-mode', this.darkMode);
    const themeText = document.getElementById('themeToggleText');
    if (themeText) {
      themeText.textContent = this.darkMode ? 'Light Mode' : 'Dark Mode';
    }
  },

  
  navigate(path, replace = false) {
    
    if (this.isBanned) return;
    
    
    if (typeof Game !== 'undefined' && Game.leaveMatch) {
      Game.leaveMatch();
    }
    
    const fullPath = `${this.baseUrl}/${path}`.replace(/\/+/g, '/');
    if (replace) {
      history.replaceState({ path }, '', fullPath);
    } else {
      history.pushState({ path }, '', fullPath);
    }
    this.handleRoute();
  },

  handleRoute() {
    
    if (this.isBanned) {
      this.showView('banned');
      return;
    }
    
    
    let path = window.location.pathname;
    if (this.baseUrl && path.startsWith(this.baseUrl)) {
      path = path.substring(this.baseUrl.length);
    }
    path = path.replace(/^\/+/, ''); 
    
    
    const parts = path.split('/').filter(p => p);
    
    
    if (parts[0] === 'invite' && parts[1]) {
      const inviteCode = parts[1];
      this.handleInvite(inviteCode);
      return;
    }
    
    
    if (parts[0] === 'profile' && parts[1]) {
      const username = parts[1].replace('@', '');
      this.showView('profile');
      Profile.loadByUsername(username);
      return;
    }
    
    
    if (parts[0] === 'game' && parts[1]) {
      const matchId = parts[1];
      this.showView('game');
      Game.spectateMatch(matchId);
      return;
    }
    
    
    const routes = {
      '': 'home',
      'home': 'home',
      'leaderboard': 'leaderboard',
      'friends': 'friends',
      'admin': 'admin'
    };
    
    
    if (parts[0] === 'profile' && !parts[1]) {
      if (this.user) {
        this.navigate(`profile/${this.user.username}`, true);
      } else {
        this.toast('Please login to view your profile', 'error');
        this.showView('home');
      }
      return;
    }
    
    const view = routes[parts[0]] || 'home';
    this.showView(view);
  },
  
  async handleInvite(inviteCode) {
    try {
      const res = await fetch(this.api(`game/join-invite.php?code=${inviteCode}`));
      const data = await res.json();
      
      if (data.success) {
        this.toast('Joined match!', 'success');
        this.navigate(`game/${data.matchId}`, true);
        this.showView('matchmaking');
        Game.joinInviteMatch(data.matchId, data.mode || 'classic');
      } else if (data.requiresLogin) {
        localStorage.setItem('pendingInvite', inviteCode);
        this.toast('Please log in to join this match', 'info');
        this.openModal('login');
      } else {
        this.toast(data.message || 'Failed to join match', 'error');
        this.navigate('home', true);
      }
    } catch (e) {
      console.error('Invite error:', e);
      this.toast('Failed to join match - please try again', 'error');
      this.navigate('home', true);
    }
  },

  async checkAuth() {
    try {
      const res = await fetch(this.api('auth/check.php'));
      const data = await res.json();
      
      this.updateLiveCounters(data.online, data.activeMatches);
      
      
      if (data.banned) {
        this.showBannedPage(data.banReason);
        return data;
      }
      
      if (data.authenticated) {
        this.user = data.user;
        try { localStorage.setItem('authHint', '1'); } catch (e) {}
        this.updateAuthUI(true);
        
        
        if (data.user.isAdmin) {
          document.getElementById('adminNavLink').classList.remove('hidden');
        }
        
        
        this.checkNotifications();
      } else {
        this.user = null;
        try { localStorage.removeItem('authHint'); } catch (e) {}
        this.updateAuthUI(false);
      }
      return data;
    } catch (e) {
      console.error('Auth check failed:', e);
      this.updateAuthUI(false);
      return null;
    }
  },

  showBannedPage(reason) {
    
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    
    document.getElementById('bannedView').classList.remove('hidden');
    
    document.getElementById('banReason').textContent = reason || 'You have been banned from Type Race.';
    
    document.querySelector('.nav').style.display = 'none';
    
    this.isBanned = true;
  },

  async checkNotifications() {
    if (!this.user) return;
    
    try {
      
      const friendsRes = await fetch(this.api('social/friends.php?action=pending-count'));
      const friendsData = await friendsRes.json();
      const friendCount = friendsData.success ? friendsData.count : 0;
      
      
      const challengesRes = await fetch(this.api('challenges.php?action=count'));
      const challengesData = await challengesRes.json();
      const challengeCount = challengesData.success ? challengesData.count : 0;
      
      
      const listRes = await fetch(this.api('challenges.php?action=list'));
      const listData = await listRes.json();
      if (listData.success) {
        this.hasPendingChallenges = listData.challenges.some(c => c.status === 'pending');
      }
      
      const totalCount = friendCount + challengeCount;
      
      const badge = document.getElementById('notificationBadge');
      if (totalCount > 0) {
        badge.textContent = totalCount;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    } catch (e) {
      
    }
  },

  toggleNotifications() {
    const dropdown = document.getElementById('notificationsDropdown');
    const isHidden = dropdown.classList.contains('hidden');
    
    if (isHidden) {
      this.loadNotifications();
      dropdown.classList.remove('hidden');
      
      setTimeout(() => {
        document.addEventListener('click', this.closeNotificationsOnClickOutside);
      }, 10);
    } else {
      dropdown.classList.add('hidden');
      document.removeEventListener('click', this.closeNotificationsOnClickOutside);
    }
  },

  closeNotificationsOnClickOutside(e) {
    const wrapper = document.querySelector('.notification-wrapper');
    if (wrapper && !wrapper.contains(e.target)) {
      document.getElementById('notificationsDropdown').classList.add('hidden');
      document.removeEventListener('click', App.closeNotificationsOnClickOutside);
    }
  },

  closeNotifications() {
    document.getElementById('notificationsDropdown').classList.add('hidden');
    document.removeEventListener('click', this.closeNotificationsOnClickOutside);
  },

  toggleSettings() {
    const dropdown = document.getElementById('settingsDropdown');
    const isHidden = dropdown.classList.contains('hidden');
    
    if (isHidden) {
      dropdown.classList.remove('hidden');
      setTimeout(() => {
        document.addEventListener('click', this.closeSettingsOnClickOutside);
      }, 10);
    } else {
      dropdown.classList.add('hidden');
      document.removeEventListener('click', this.closeSettingsOnClickOutside);
    }
  },

  closeSettingsOnClickOutside(e) {
    const wrapper = document.querySelector('.settings-wrapper');
    if (wrapper && !wrapper.contains(e.target)) {
      document.getElementById('settingsDropdown').classList.add('hidden');
      document.removeEventListener('click', App.closeSettingsOnClickOutside);
    }
  },

  closeSettings() {
    document.getElementById('settingsDropdown').classList.add('hidden');
    document.removeEventListener('click', this.closeSettingsOnClickOutside);
  },

  async loadNotifications() {
    if (!this.user) return;
    
    const container = document.getElementById('notificationsContent');
    container.innerHTML = '<div class="dropdown-loading">Loading...</div>';
    
    try {
      const [friendsRes, challengesRes] = await Promise.all([
        fetch(this.api('social/friends.php?action=pending')),
        fetch(this.api('challenges.php?action=list'))
      ]);
      
      const friendsData = await friendsRes.json();
      const challengesData = await challengesRes.json();
      
      let html = '';
      
      
      const pendingFriends = friendsData.success ? friendsData.requests || [] : [];
      if (pendingFriends.length > 0) {
        html += pendingFriends.map(f => `
          <div class="notif-item">
            <div class="notif-icon">👤</div>
            <div class="notif-body">
              <span class="notif-text"><strong>${f.username}</strong> sent a friend request</span>
              <div class="notif-actions">
                <button class="btn-tiny btn-accept" onclick="App.acceptFriendNotif(${f.player_id})">Accept</button>
                <button class="btn-tiny btn-decline" onclick="App.declineFriendNotif(${f.player_id})">Decline</button>
              </div>
            </div>
          </div>
        `).join('');
      }
      
      
      const challenges = challengesData.success ? challengesData.challenges || [] : [];
      const pendingChallenges = challenges.filter(c => c.status === 'pending' || c.status === 'accepted');
      
      if (pendingChallenges.length > 0) {
        html += pendingChallenges.map(c => {
          const isReceived = c.type === 'received';
          const otherPlayer = isReceived ? c.challenger_username : c.challenged_username;
          
          let actions = '';
          if (c.status === 'pending' && isReceived) {
            actions = `
              <button class="btn-tiny btn-accept" onclick="App.acceptChallenge(${c.id})">Accept</button>
              <button class="btn-tiny btn-decline" onclick="App.declineChallenge(${c.id})">Decline</button>
            `;
          } else if (c.status === 'pending' && !isReceived) {
            actions = `<button class="btn-tiny btn-decline" onclick="App.cancelChallenge(${c.id})">Cancel</button>`;
          } else if (c.status === 'accepted' && c.match_id) {
            
            if (!c.match_status || c.match_status === 'waiting' || c.match_status === 'countdown') {
              actions = `<button class="btn-tiny btn-accept" onclick="App.joinChallengeMatch('${c.match_id}', '${c.game_mode}')">Join</button>`;
            } else {
              
              actions = `<span class="text-muted">In progress</span>`;
            }
          }
          
          return `
            <div class="notif-item">
              <div class="notif-icon">${c.game_mode === 'squidgame' ? '🦑' : '⚔️'}</div>
              <div class="notif-body">
                <span class="notif-text">
                  ${isReceived ? `<strong>${otherPlayer}</strong> challenged you` : `Challenge to <strong>${otherPlayer}</strong>`}
                  ${c.status === 'accepted' && (!c.match_status || c.match_status === 'waiting') ? '<span class="ready-tag">Ready!</span>' : ''}
                </span>
                <div class="notif-actions">${actions}</div>
              </div>
            </div>
          `;
        }).join('');
      }
      
      if (!html) {
        html = '<div class="notif-empty">No notifications</div>';
      }
      
      container.innerHTML = html;
    } catch (e) {
      container.innerHTML = '<div class="notif-empty">Failed to load</div>';
    }
  },

  async showNotifications() {
    
    this.toggleNotifications();
  },

  async acceptFriendNotif(playerId) {
    try {
      const res = await fetch(this.api('social/friends.php?action=accept'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
      });
      const data = await res.json();
      
      if (data.success) {
        this.toast('Friend request accepted!', 'success');
        this.loadNotifications();
        this.checkNotifications();
      } else {
        this.toast(data.message || 'Failed', 'error');
      }
    } catch (e) {
      this.toast('Connection error', 'error');
    }
  },

  async declineFriendNotif(playerId) {
    try {
      const res = await fetch(this.api('social/friends.php?action=remove'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
      });
      const data = await res.json();
      
      if (data.success) {
        this.toast('Request declined', 'success');
        this.loadNotifications();
        this.checkNotifications();
      } else {
        this.toast(data.message || 'Failed', 'error');
      }
    } catch (e) {
      this.toast('Connection error', 'error');
    }
  },

  async acceptChallenge(challengeId) {
    
    const btn = document.querySelector(`[onclick="App.acceptChallenge(${challengeId})"]`);
    if (btn) {
      btn.textContent = 'Joining...';
      btn.disabled = true;
      btn.classList.add('btn-loading');
    }
    
    try {
      const res = await fetch(this.api('challenges.php?action=accept'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        this.closeNotifications();
        this.toast(data.message, 'success');
        Game.joinChallengeMatch(data.matchId, data.gameMode);
      } else {
        if (btn) {
          btn.textContent = 'Accept';
          btn.disabled = false;
          btn.classList.remove('btn-loading');
        }
        this.toast(data.message || 'Failed to accept', 'error');
      }
    } catch (e) {
      if (btn) {
        btn.textContent = 'Accept';
        btn.disabled = false;
        btn.classList.remove('btn-loading');
      }
      this.toast('Connection error', 'error');
    }
  },

  async declineChallenge(challengeId) {
    try {
      const res = await fetch(this.api('challenges.php?action=decline'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        this.toast('Challenge declined', 'success');
        this.loadNotifications();
        this.checkNotifications();
      } else {
        this.toast(data.message || 'Failed', 'error');
      }
    } catch (e) {
      this.toast('Connection error', 'error');
    }
  },

  async cancelChallenge(challengeId) {
    try {
      const res = await fetch(this.api('challenges.php?action=cancel'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        this.toast('Challenge cancelled', 'success');
        this.loadNotifications();
      } else {
        this.toast(data.message || 'Failed', 'error');
      }
    } catch (e) {
      this.toast('Connection error', 'error');
    }
  },

  joinChallengeMatch(matchId, gameMode) {
    this.closeNotifications();
    Game.joinChallengeMatch(matchId, gameMode);
  },

  updateAuthUI(loggedIn) {
    const authNav = document.getElementById('authNav');
    const userNav = document.getElementById('userNav');

    if (loggedIn === null) {
      authNav.classList.add('hidden');
      userNav.classList.add('hidden');
      return;
    }

    authNav.classList.toggle('hidden', loggedIn);
    userNav.classList.toggle('hidden', !loggedIn);
  },

  updateLiveCounters(online, activeMatches) {
    const onlineEl = document.getElementById('onlineCount');
    const matchesEl = document.getElementById('activeMatches');

    if (onlineEl) onlineEl.textContent = online || 0;
    if (matchesEl) matchesEl.textContent = activeMatches || 0;
  },

  async loadGlobalStats() {
    try {
      const res = await fetch(this.api('game/stats.php'));
      const data = await res.json();
      
      if (data.success) {
        const stats = data.stats;
        
        
        const setIfExists = (id, value) => {
          const el = document.getElementById(id);
          if (el) el.textContent = value;
        };
        
        this.updateLiveCounters(stats.onlineUsers, stats.activeMatches);
        
        if (stats.topPlayer) {
          this.topPlayer = stats.topPlayer;
          setIfExists('topPlayerName', stats.topPlayer.username);
          setIfExists('topPlayerWpm', stats.topPlayer.bestWpm);
          
          const topPlayerStat = document.getElementById('topPlayerStat');
          if (topPlayerStat) topPlayerStat.classList.remove('hidden');
        }
        
        
        this.loadRecentActivity();
      }
    } catch (e) {
      console.error('Failed to load stats:', e);
    }
  },

  async loadRecentActivity() {
    try {
      const res = await fetch(this.api('game/recent.php'));
      const data = await res.json();
      
      const container = document.getElementById('recentActivity');
      if (!container) return;
      
      if (data.success && data.races && data.races.length > 0) {
        container.innerHTML = data.races.map(race => {
          const avatar = race.profilePicture 
            ? `<img src="${race.profilePicture}" alt="">` 
            : `<span class="activity-avatar-letter">${race.username.charAt(0).toUpperCase()}</span>`;
          
          return `
            <div class="activity-item">
              <div class="activity-avatar">${avatar}</div>
              <div class="activity-content">
                <span class="activity-text"><strong onclick="App.navigate('profile/${race.username}')">${race.username}</strong> finished a race</span>
                <span class="activity-meta">${this.formatDate(race.finishedAt)}</span>
              </div>
              <span class="activity-wpm">${race.wpm}</span>
            </div>
          `;
        }).join('');
      } else {
        container.innerHTML = '<div class="activity-empty">No recent races yet. Be the first to race!</div>';
      }
    } catch (e) {
      const container = document.getElementById('recentActivity');
      if (container) container.innerHTML = '<div class="activity-empty">No recent races yet. Be the first to race!</div>';
    }
  },

  startStatsPoll() {
    if (this.statsInterval || this.notificationInterval || this.challengeInterval) {
      return;
    }
    
    this.statsInterval = setInterval(() => {
      if (this.currentView === 'home') {
        this.loadGlobalStats();
      }
    }, 30000);
    
    
    this.notificationInterval = setInterval(() => {
      if (this.user) {
        this.checkNotifications();
      }
    }, 5000);
    
    
    this.challengeInterval = setInterval(() => {
      if (this.user && this.hasPendingChallenges) {
        this.checkChallengeUpdates();
      }
    }, 3000);
  },

  startPresenceHeartbeat() {
    if (this.presenceInterval) return;

    this.pingPresence();
    this.presenceInterval = setInterval(() => this.pingPresence(), 20000);
  },

  async pingPresence() {
    try {
      const res = await fetch(this.api('auth/ping.php'), { credentials: 'same-origin' });
      const data = await res.json();
      if (data?.success) {
        this.updateLiveCounters(data.online, data.activeMatches);
      }
    } catch (_) {
      // Silent: heartbeat should not interrupt user flow.
    }
  },

  
  async checkChallengeUpdates() {
    try {
      const res = await fetch(this.api('challenges.php?action=list'));
      const data = await res.json();
      
      if (data.success && data.challenges) {
        
        const accepted = data.challenges.find(c => 
          c.status === 'accepted' && 
          c.type === 'sent' && 
          c.match_id &&
          (!c.match_status || c.match_status === 'waiting' || c.match_status === 'countdown')
        );
        
        if (accepted) {
          
          this.hasPendingChallenges = false;
          this.toast(`${accepted.challenged_username} accepted your challenge!`, 'success');
          Game.joinChallengeMatch(accepted.match_id, accepted.game_mode);
        }
        
        
        this.hasPendingChallenges = data.challenges.some(c => c.status === 'pending');
      }
    } catch (e) {
      
    }
  },

  goToTopPlayer() {
    if (this.topPlayer) {
      this.navigate(`profile/${this.topPlayer.username}`);
    }
  },

  async showOnlineUsers() {
    try {
      const res = await fetch(this.api('game/online.php'));
      const data = await res.json();
      
      if (data.success) {
        const list = document.getElementById('onlineUsersList');
        
        if (data.users.length === 0) {
          list.innerHTML = '<p class="text-muted">No users online</p>';
        } else {
          list.innerHTML = data.users.map(u => {
            const avatar = u.profilePicture
              ? `<img src="${u.profilePicture}" alt="">`
              : this.getInitials(u.username);
            const adminBadge = u.isAdmin ? '<span class="admin-badge">ADMIN</span>' : '';
            
            return `
              <div class="online-user" onclick="App.navigate('profile/${u.username}'); App.closeModal('onlineUsers');">
                <div class="online-user-avatar">${avatar}</div>
                <div class="online-user-info">
                  <span class="online-user-name">${u.username} ${adminBadge}</span>
                  <span class="online-user-stats">${u.bestWpm} best WPM · ${u.totalRaces} races</span>
                </div>
              </div>
            `;
          }).join('');
        }
        
        this.showModal('onlineUsers');
      }
    } catch (e) {
      this.toast('Failed to load online users', 'error');
    }
  },
  
  async showLiveRaces() {
    const list = document.getElementById('liveRacesList');
    list.innerHTML = '<div class="loading-spinner"><div class="loader-small"></div></div>';
    this.showModal('liveRaces');
    
    try {
      const res = await fetch(this.api('game/live.php'));
      const data = await res.json();
      
      if (data.success) {
        if (data.matches.length === 0) {
          list.innerHTML = `
            <div class="empty-state">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48" style="opacity: 0.5; margin-bottom: 12px;">
                <circle cx="12" cy="12" r="10"/>
                <polygon points="10 8 16 12 10 16 10 8"/>
              </svg>
              <p>No live races right now</p>
              <p style="font-size: 0.85rem; color: var(--text-tertiary);">Start a race or wait for others to begin!</p>
            </div>
          `;
        } else {
          list.innerHTML = data.matches.map(match => {
            const modeIcon = match.mode === 'squidgame' 
              ? '<span style="color: var(--error);">🦑</span>'
              : '<span style="color: var(--accent);">🏁</span>';
            
            const playerAvatars = match.players.slice(0, 4).map(p => {
              const avatar = p.avatar 
                ? `<img src="${p.avatar}" alt="${p.username}" title="${p.username}: ${p.progress}%">`
                : `<span title="${p.username}: ${p.progress}%">${p.username.charAt(0).toUpperCase()}</span>`;
              const eliminatedClass = p.eliminated ? 'eliminated' : '';
              return `<div class="live-player-avatar ${eliminatedClass}">${avatar}</div>`;
            }).join('');
            
            const elapsed = match.elapsedSeconds;
            const timeStr = elapsed >= 60 
              ? `${Math.floor(elapsed/60)}:${(elapsed%60).toString().padStart(2,'0')}`
              : `${elapsed}s`;
            
            return `
              <div class="live-race-item" onclick="App.spectateRace('${match.matchId}')">
                <div class="live-race-header">
                  <span class="live-race-mode">${modeIcon} ${match.name}</span>
                  <span class="live-race-time">${timeStr}</span>
                </div>
                <div class="live-race-progress">
                  <div class="live-race-bar" style="width: ${match.leaderProgress}%"></div>
                </div>
                <div class="live-race-info">
                  <div class="live-race-players">${playerAvatars}</div>
                  <div class="live-race-leader">
                    <span class="leader-name">${match.leaderName}</span>
                    <span class="leader-progress">${match.leaderProgress}%</span>
                  </div>
                </div>
                <span class="live-race-watch">Watch →</span>
              </div>
            `;
          }).join('');
        }
      }
    } catch (e) {
      list.innerHTML = '<p class="text-muted">Failed to load live races</p>';
    }
  },
  
  spectateRace(matchId) {
    this.closeModal('liveRaces');
    this.navigate(`game/${matchId}`);
  },

  async showChallenges() {
    try {
      const res = await fetch(this.api('challenges.php?action=list'));
      const data = await res.json();
      
      if (data.success) {
        const list = document.getElementById('challengesList');
        
        const received = data.challenges.filter(c => c.type === 'received' && c.status === 'pending');
        const sent = data.challenges.filter(c => c.type === 'sent' && c.status === 'pending');
        
        if (received.length === 0 && sent.length === 0) {
          list.innerHTML = '<p class="empty-text">No pending challenges</p>';
        } else {
          let html = '';
          
          if (received.length > 0) {
            html += '<h4 style="margin-bottom: var(--space-sm); color: var(--text-secondary);">Incoming Challenges</h4>';
            html += received.map(c => `
              <div class="challenge-item">
                <div class="challenge-info">
                  <strong>${c.challenger_username}</strong> challenged you!
                  <span class="challenge-mode">${c.game_mode === 'squidgame' ? '🦑 Squid Game' : '🏁 Classic'}</span>
                </div>
                <div class="challenge-actions">
                  <button class="btn btn-success btn-sm" onclick="App.acceptChallenge(${c.id})">Accept</button>
                  <button class="btn btn-ghost btn-sm" onclick="App.declineChallenge(${c.id})">Decline</button>
                </div>
              </div>
            `).join('');
          }
          
          if (sent.length > 0) {
            html += '<h4 style="margin: var(--space-md) 0 var(--space-sm); color: var(--text-secondary);">Sent Challenges</h4>';
            html += sent.map(c => `
              <div class="challenge-item sent">
                <div class="challenge-info">
                  Waiting for <strong>${c.challenged_username}</strong>...
                  <span class="challenge-mode">${c.game_mode === 'squidgame' ? '🦑 Squid Game' : '🏁 Classic'}</span>
                </div>
                <button class="btn btn-ghost btn-sm" onclick="App.cancelChallenge(${c.id})">Cancel</button>
              </div>
            `).join('');
          }
          
          list.innerHTML = html;
        }
        
        this.showModal('challenges');
      }
    } catch (e) {
      this.toast('Failed to load challenges', 'error');
    }
  },

  async acceptChallenge(challengeId) {
    try {
      const res = await fetch(this.api('challenges.php?action=accept'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId })
      });
      const data = await res.json();
      
      if (data.success) {
        this.closeModal('challenges');
        this.toast('Challenge accepted! Starting match...', 'success');
        
        if (data.matchId) {
          Game.matchId = data.matchId;
          Game.mode = data.gameMode || 'classic';
          Game.reset();
          this.showView('matchmaking');
          Game.startPolling();
        }
      } else {
        this.toast(data.message || 'Failed to accept', 'error');
      }
    } catch (e) {
      this.toast('Connection error', 'error');
    }
  },

  async declineChallenge(challengeId) {
    try {
      const res = await fetch(this.api('challenges.php?action=decline'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId })
      });
      const data = await res.json();
      
      if (data.success) {
        this.toast('Challenge declined', 'info');
        this.showChallenges(); 
      }
    } catch (e) {
      this.toast('Connection error', 'error');
    }
  },

  async cancelChallenge(challengeId) {
    try {
      const res = await fetch(this.api('challenges.php?action=cancel'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId })
      });
      const data = await res.json();
      
      if (data.success) {
        this.toast('Challenge cancelled', 'info');
        this.showChallenges(); 
      }
    } catch (e) {
      this.toast('Connection error', 'error');
    }
  },

  async checkChallenges() {
    if (!this.user) return;
    
    try {
      const res = await fetch(this.api('challenges.php?action=count'));
      const data = await res.json();
      
      if (data.success) {
        const badge = document.getElementById('challengeBadge');
        if (badge) {
          if (data.count > 0) {
            badge.textContent = data.count;
            badge.classList.remove('hidden');
          } else {
            badge.classList.add('hidden');
          }
        }
      }
    } catch (e) {
      
    }
  },

  showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    
    const view = document.getElementById(viewId + 'View');
    if (view) {
      view.classList.remove('hidden');
      this.currentView = viewId;
      
      
      if (viewId === 'leaderboard') {
        Leaderboard.load();
      } else if (viewId === 'friends') {
        Social.loadFriends();
      } else if (viewId === 'admin') {
        if (typeof Admin !== 'undefined') Admin.load();
      } else if (viewId === 'home') {
        this.loadGlobalStats();
        
        if (typeof Game !== 'undefined') {
          Game.startLobbyPolling();
        }
      }
      
      
      if (viewId !== 'home' && typeof Game !== 'undefined') {
        Game.stopLobbyPolling();
      }
      
      
    }
  },
  
  show404(message = 'Page not found') {
    document.getElementById('notFoundMessage').textContent = message;
    this.showView('notFound');
  },

  showModal(modalId) {
    const modal = document.getElementById(modalId + 'Modal');
    if (modal) {
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    }
  },
  
  
  openModal(modalId) {
    this.showModal(modalId);
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId + 'Modal');
    if (modal) {
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }
  },

  switchModal(from, to) {
    this.closeModal(from);
    setTimeout(() => this.showModal(to), 150);
  },

  toast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const labels = {
      success: 'Success',
      error: 'Heads up',
      warning: 'Warning',
      info: 'Notice',
      achievement: 'Achievement'
    };

    const body = document.createElement('span');
    body.className = 'toast-body';

    const title = document.createElement('span');
    title.className = 'toast-title';
    title.textContent = labels[type] || labels.info;

    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = message;

    body.appendChild(title);
    body.appendChild(text);
    toast.appendChild(body);
    container.appendChild(toast);
    
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px) scale(0.98)';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  },

  formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num?.toString() || '0';
  },

  formatDate(dateStr) {
    if (!dateStr) return 'Unknown';
    const normalizedDate = String(dateStr).includes('T')
      ? dateStr
      : `${String(dateStr).replace(' ', 'T')}Z`;
    const date = new Date(normalizedDate);
    if (Number.isNaN(date.getTime())) return 'Unknown';

    const now = new Date();
    const diff = Math.max(0, now - date);
    
    if (diff < 60000) return 'just now';
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
    if (diff < 604800000) return Math.floor(diff / 86400000) + 'd ago';
    
    return date.toLocaleDateString();
  },

  getInitials(name) {
    return name ? name.charAt(0).toUpperCase() : '?';
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => App.init());
} else {
  App.init();
}
