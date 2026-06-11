

const Game = {
  matchId: null,
  mode: null,
  text: '',
  currentIndex: 0,
  errors: 0,
  totalTyped: 0,
  startTime: null,
  pollInterval: null,
  socket: null,
  reconnectTimer: null,
  reconnectAttempts: 0,
  usingPollingFallback: false,
  timerInterval: null,
  isRacing: false,
  isFinished: false,
  isEliminated: false,
  isSpectator: false,
  squidGameState: 'green',
  lastSentIndex: 0,
  lastPingTime: 0,

  getModeName(mode) {
    const modes = {
      'classic': '🏁 Classic Mode',
      'squidgame': '🎭 Squid Game',
      'suddendeath': '⚡ Sudden Death',
      'marathon': '🏃 Marathon'
    };
    return modes[mode] || '🏁 Classic Mode';
  },

  async findMatch(mode) {
    this.mode = mode;
    this.reset();
    this.isSpectator = false;

    App.showView('matchmaking');
    document.getElementById('matchmakingMode').textContent = this.getModeName(mode);

    const startBtn = document.querySelector('#matchmakingView .btn-secondary');
    if (startBtn) startBtn.disabled = true;
    
    try {
      const res = await fetch(App.api('game/find-match.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode })
      });
      
      const data = await res.json();
      
      if (data.success) {
        this.matchId = data.matchId;

        if (startBtn) startBtn.disabled = false;
        this.startPolling();
      } else {
        App.toast(data.message || 'Failed to find match', 'error');
        App.navigate('home');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
      App.navigate('home');
    }
  },

  async spectateMatch(matchId) {
    this.reset();
    this.matchId = matchId;
    this.isSpectator = true;

    document.getElementById('typingArea').classList.add('spectator-mode');
    document.getElementById('typingHint').textContent = '👁️ Spectating...';
    
    this.startPolling();
  },

  async joinChallengeMatch(matchId, gameMode) {
    this.mode = gameMode;
    this.reset();
    this.isSpectator = false;
    this.matchId = matchId;
    
    App.showView('matchmaking');
    document.getElementById('matchmakingMode').textContent = 
      gameMode === 'squidgame' ? '🎭 Squid Game Challenge' : '🏁 Classic Challenge';

    const startBtn = document.querySelector('#matchmakingView .btn-secondary');
    if (startBtn) startBtn.style.display = 'none';
    
    try {

      const res = await fetch(App.api('game/join-challenge.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        this.startPolling();
      } else {
        App.toast(data.message || 'Failed to join match', 'error');
        App.navigate('home');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
      App.navigate('home');
    }
  },

  async startPractice() {
    this.mode = 'practice';
    this.reset();
    this.isSpectator = false;

    const progressBars = document.getElementById('progressBars');
    if (progressBars) progressBars.innerHTML = '';

    document.getElementById('squidGameIndicator').classList.add('hidden');
    
    try {
      const res = await fetch(App.api('game/practice.php?mode=sentences'));
      const data = await res.json();
      
      if (data.success) {
        this.text = data.text;
        App.showView('game');
        this.setupTypingArea();
        this.startRace();
      } else {
        App.toast('Failed to load practice text', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  
  lobbyPollInterval: null,
  
  async refreshLobbies() {
    const container = document.getElementById('lobbiesList');
    if (!container) return;
    
    try {
      const res = await fetch(App.api('game/lobbies.php?action=list'));
      const data = await res.json();
      
      if (data.success) {
        if (data.lobbies && data.lobbies.length > 0) {
          container.innerHTML = data.lobbies.map(lobby => `
            <div class="lobby-item" onclick="Game.joinLobby('${lobby.matchId}', '${lobby.mode}')">
              <div class="lobby-mode-icon ${lobby.mode}">
                ${lobby.mode === 'squidgame' 
                  ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/></svg>'
                  : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>'
                }
              </div>
              <div class="lobby-info">
                <span class="lobby-name">${lobby.name}</span>
                <span class="lobby-meta">by ${lobby.creator}</span>
              </div>
              <div class="lobby-players">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                  <circle cx="9" cy="7" r="4"/>
                </svg>
                ${lobby.playerCount}/${lobby.maxPlayers}
              </div>
            </div>
          `).join('');
        } else {
          container.innerHTML = `
            <div class="lobbies-empty">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <line x1="23" y1="11" x2="17" y2="11"/>
              </svg>
              <p>No open lobbies</p>
              <p style="font-size: 0.8rem;">Start a Classic Race or create your own lobby!</p>
            </div>
          `;
        }
      }
    } catch (e) {
      console.error('Failed to load lobbies:', e);
    }
  },
  
  startLobbyPolling() {

    this.refreshLobbies();

    this.lobbyPollInterval = setInterval(() => {
      if (App.currentView === 'home') {
        this.refreshLobbies();
      }
    }, 3000);
  },
  
  stopLobbyPolling() {
    if (this.lobbyPollInterval) {
      clearInterval(this.lobbyPollInterval);
      this.lobbyPollInterval = null;
    }
  },
  
  async joinLobby(matchId, mode) {
    this.mode = mode;
    this.reset();
    this.isSpectator = false;
    this.matchId = matchId;
    
    App.showView('matchmaking');
    document.getElementById('matchmakingMode').textContent = 
      mode === 'squidgame' ? '🎭 Squid Game Mode' : '🏁 Classic Mode';
    
    try {
      const res = await fetch(App.api('game/join-challenge.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        this.startPolling();
      } else {
        App.toast(data.message || 'Failed to join lobby', 'error');
        App.navigate('home');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
      App.navigate('home');
    }
  },

  joinInviteMatch(matchId, mode) {
    this.mode = mode;
    this.reset();
    this.isSpectator = false;
    this.matchId = matchId;
    
    App.showView('matchmaking');
    document.getElementById('matchmakingMode').textContent = 
      mode === 'squidgame' ? '🎭 Squid Game Mode' : 
      mode === 'suddendeath' ? '⚡ Sudden Death Mode' :
      mode === 'marathon' ? '🏃 Marathon Mode' : '🏁 Classic Mode';
    
    this.startPolling();
  },
  
  showCreateLobby() {
    if (!App.user) {
      App.toast('Please login to create a lobby', 'error');
      App.openModal('login');
      return;
    }
    App.openModal('createLobby');
    document.getElementById('lobbyName').value = `${App.user.username}'s Lobby`;
  },
  
  closeCreateLobby() {
    App.closeModal('createLobby');
  },
  
  async createLobby(e) {
    e.preventDefault();
    
    const name = document.getElementById('lobbyName').value.trim();
    const mode = document.getElementById('lobbyMode').value;
    const maxPlayers = parseInt(document.getElementById('lobbyMaxPlayers').value);
    const isPrivate = document.getElementById('lobbyPrivate').checked;
    
    try {
      const res = await fetch(App.api('game/lobbies.php?action=create'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, mode, maxPlayers, private: isPrivate })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.closeModal('createLobby');
        App.toast('Lobby created!', 'success');
        
        this.mode = mode;
        this.reset();
        this.matchId = data.matchId;
        this.inviteCode = isPrivate ? data.inviteCode : null;
        
        App.showView('matchmaking');
        document.getElementById('matchmakingMode').textContent = 
          mode === 'squidgame' ? '🎭 Squid Game Mode' : '🏁 Classic Mode';
        
        if (isPrivate && data.inviteCode) {
          const inviteUrl = `${window.location.origin}${App.baseUrl}/invite/${data.inviteCode}`;
          document.getElementById('inviteLinkText').textContent = inviteUrl;
          document.getElementById('inviteLinkSection').classList.remove('hidden');
          this.currentInviteUrl = inviteUrl;
        } else {
          document.getElementById('inviteLinkSection').classList.add('hidden');
        }
        
        this.startPolling();
      } else {
        document.getElementById('createLobbyError').textContent = data.message || 'Failed to create lobby';
      }
    } catch (e) {
      document.getElementById('createLobbyError').textContent = 'Connection error';
    }
  },
  
  copyInviteLink() {
    if (this.currentInviteUrl) {
      navigator.clipboard.writeText(this.currentInviteUrl);
      App.toast('Link copied!', 'success');
    }
  },

  startPolling() {
    this.startRealtime();
  },

  stopPolling() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    this.stopRealtime();
  },

  startRealtime() {
    this.stopRealtime();
    this.usingPollingFallback = false;

    if (!('WebSocket' in window)) {
      this.startPollingFallback();
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socketPath = `${App.baseUrl}/ws/game`.replace(/\/+/g, '/');
    this.socket = new WebSocket(`${protocol}//${window.location.host}${socketPath}`);

    this.socket.onopen = () => {
      this.reconnectAttempts = 0;
      this.sendSocket({
        type: 'subscribe',
        matchId: this.matchId,
        spectator: this.isSpectator
      });
    };

    this.socket.onmessage = (event) => this.handleSocketMessage(event);
    this.socket.onerror = () => {
      if (this.socket) this.socket.close();
    };
    this.socket.onclose = () => {
      this.socket = null;
      if (this.matchId && !this.isFinished) {
        this.scheduleReconnect();
      }
    };
  },

  stopRealtime() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
  },

  scheduleReconnect() {
    if (this.reconnectTimer || this.usingPollingFallback) return;

    this.reconnectAttempts += 1;
    if (this.reconnectAttempts > 3) {
      this.startPollingFallback();
      return;
    }

    const delay = Math.min(5000, 750 * this.reconnectAttempts);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.matchId && !this.isFinished) {
        this.startRealtime();
      }
    }, delay);
  },

  startPollingFallback() {
    if (this.pollInterval) return;
    this.usingPollingFallback = true;
    this.pollInterval = setInterval(() => this.pollMatchState(), 500);
  },

  sendSocket(payload) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.socket.send(JSON.stringify(payload));
    return true;
  },

  handleSocketMessage(event) {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch (e) {
      return;
    }

    if (data.type === 'state') {
      this.handleMatchStateResult(data);
    } else if (data.type === 'progress' && data.eliminated) {
      this.handleElimination();
    } else if (data.type === 'error') {
      console.error('WebSocket error:', data.message);
    }
  },

  async leaveMatch() {
    if (!this.matchId) return;
    
    const matchId = this.matchId;
    this.matchId = null;
    this.stopPolling();

    try {
      await fetch(App.api('game/leave.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId })
      });
    } catch (e) {

    }
  },

  async pollMatchState() {
    if (!this.matchId) return;
    
    try {
      const res = await fetch(App.api(`game/match-state.php?matchId=${this.matchId}`));
      const data = await res.json();
      this.handleMatchStateResult(data);
    } catch (e) {
      console.error('Poll error:', e);
    }
  },

  handleMatchStateResult(data) {
    if (!data.success) {
      this.stopPolling();

      if (this.isSpectator) {
        App.show404('Match not found');
      } else {
        App.toast(data.message || 'Match error', 'error');
        App.navigate('home');
      }
      return;
    }

    const match = data.match;

    switch (match.status) {
      case 'waiting':
        this.handleWaiting(match);
        break;
      case 'countdown':
        this.handleCountdown(match);
        break;
      case 'racing':
        this.handleRacing(match);
        break;
      case 'finished':
        this.handleFinished(match);
        break;
    }
  },

  handleWaiting(match) {
    const timerEl = document.getElementById('waitingTimer');
    const playersEl = document.getElementById('playersInQueue');
    const maxPlayersEl = document.getElementById('maxPlayersInQueue');
    const queuePlayersEl = document.getElementById('queuePlayers');
    const startBtnSection = document.getElementById('startMatchSection');
    const waitingText = document.getElementById('waitingText');

    // Show/hide start button based on creator status
    if (startBtnSection) {
      if (match.isCreator && match.humanCount >= 1) {
        startBtnSection.classList.remove('hidden');
      } else {
        startBtnSection.classList.add('hidden');
      }
    }
    
    // Update waiting text based on creator status
    if (waitingText) {
      if (match.isCreator) {
        waitingText.textContent = 'Press Start when ready';
      } else {
        waitingText.textContent = 'Waiting for host to start...';
      }
    }
    
    if (playersEl) {
      playersEl.textContent = match.humanCount || 1;
    }
    if (maxPlayersEl) {
      maxPlayersEl.textContent = match.maxPlayers || 4;
    }

    if (queuePlayersEl && match.players) {
      const humanPlayers = match.players.filter(p => !p.isAI);
      const playerIds = humanPlayers.map(p => p.id).sort().join(',');

      if (queuePlayersEl.dataset.playerIds !== playerIds) {
        queuePlayersEl.dataset.playerIds = playerIds;
        queuePlayersEl.innerHTML = humanPlayers.map(p => {
          const avatar = p.avatar 
            ? `<img src="${p.avatar}" alt="${p.username}">`
            : `<span class="avatar-letter-sm">${p.username.charAt(0).toUpperCase()}</span>`;
          return `
            <div class="queue-player ${p.isSelf ? 'is-self' : ''}">
              <div class="queue-player-avatar">${avatar}</div>
              <span class="queue-player-name">${p.username}${p.isSelf ? ' (you)' : ''}</span>
            </div>
          `;
        }).join('');
      }
    }
  },

  handleCountdown(match) {

    if (this.isRacing) return;
    
    if (App.currentView !== 'game') {
      App.showView('game');

      if (!this.isSpectator) {
        history.replaceState({}, '', App.url(`game/${this.matchId}`));
      }
    }

    if (match.text && !this.text) {
      this.text = match.text;
      if (!this.isSpectator) {
        this.setupTypingArea();
      } else {
        this.setupSpectatorDisplay();
      }
    }
    
    if (match.players) {
      this.updateProgressBars(match.players);
    }

    if (match.mode === 'squidgame') {
      const indicator = document.getElementById('squidGameIndicator');
      indicator.classList.remove('hidden');
      indicator.classList.add('green');
      indicator.classList.remove('red');
      document.querySelector('.squid-text').textContent = 'GET READY...';
    }
    
    const overlay = document.getElementById('countdownOverlay');
    const countdownNum = document.getElementById('countdownNumber');
    
    const countdown = Math.ceil(match.countdown);
    
    if (countdown > 0) {
      overlay.classList.remove('hidden');
      countdownNum.textContent = countdown;
    } else {

      countdownNum.textContent = 'GO!';
      setTimeout(() => {
        overlay.classList.add('hidden');
      }, 400);
    }
  },

  handleRacing(match) {

    if (match.text && !this.text) {
      this.text = match.text;
      if (!this.isSpectator) {
        this.setupTypingArea();
      } else {
        this.setupSpectatorDisplay();
      }
    }
    
    if (!this.isRacing && !this.isFinished && !this.isEliminated && !this.isSpectator) {
      this.startRace();
    }

    if (match.mode === 'squidgame' && match.squidGameState) {
      this.updateSquidGameState(match.squidGameState);
    }

    this.updateProgressBars(match.players);

    if (this.isSpectator) {
      this.updateSpectatorDisplay(match.players);
    }

    if (!this.isSpectator) {
      const self = match.players.find(p => p.isSelf);
      if (self && self.eliminated && !this.isEliminated) {
        this.handleElimination();
      }
    }

    this.pingServer();
  },

  handleFinished(match) {
    if (!this.isFinished) {
      this.isFinished = true;
      this.stopPolling();
      this.stopTimer();
      this.showResults(match.players);
    }
  },

  startRace() {
    this.isRacing = true;
    this.startTime = Date.now();
    this.startTimer();
    this.focusInput();
    
    document.getElementById('countdownOverlay').classList.add('hidden');
    document.getElementById('typingHint').style.display = 'none';

    const squidIndicator = document.getElementById('squidGameIndicator');
    const suddenIndicator = document.getElementById('suddenDeathIndicator');
    const marathonIndicator = document.getElementById('marathonIndicator');

    squidIndicator.classList.add('hidden');
    suddenIndicator.classList.add('hidden');
    marathonIndicator.classList.add('hidden');

    if (this.mode === 'squidgame') {
      squidIndicator.classList.remove('hidden');
    } else if (this.mode === 'suddendeath') {
      suddenIndicator.classList.remove('hidden');
    } else if (this.mode === 'marathon') {
      marathonIndicator.classList.remove('hidden');
    }
  },

  setupSpectatorDisplay() {
    const display = document.getElementById('textDisplay');
    display.innerHTML = '';
    
    for (let i = 0; i < this.text.length; i++) {
      const span = document.createElement('span');
      span.className = 'char';
      span.textContent = this.text[i];
      display.appendChild(span);
    }
  },

  updateSpectatorDisplay(players) {

    const leader = players.filter(p => !p.eliminated && !p.left).sort((a, b) => b.progress - a.progress)[0];
    if (leader) {
      const chars = document.querySelectorAll('#textDisplay .char');
      chars.forEach((char, i) => {
        char.classList.remove('correct', 'current');
        if (i < leader.currentIndex) {
          char.classList.add('correct');
        } else if (i === leader.currentIndex) {
          char.classList.add('current');
        }
      });
    }
  },

  updateSquidGameState(state) {
    if (this.squidGameState === state) return;
    
    const previousState = this.squidGameState;
    this.squidGameState = state;
    const indicator = document.getElementById('squidGameIndicator');
    const textEl = document.querySelector('.squid-text');

    if (state === 'red') {
      this.squidGracePeriod = true;
      setTimeout(() => {
        this.squidGracePeriod = false;
      }, 500);
    }
    
    if (state === 'green') {
      indicator.classList.remove('red');
      indicator.classList.add('green');
      textEl.textContent = 'GREEN LIGHT - TYPE!';

      this.playSquidSound('green');
    } else {
      indicator.classList.remove('green');
      indicator.classList.add('red');
      textEl.textContent = 'RED LIGHT - STOP!';

      this.playSquidSound('red');
    }
  },

  squidAudioContext: null,
  squidGracePeriod: false,
  
  playSquidSound(type) {
    try {

      if (!this.squidAudioContext) {
        this.squidAudioContext = new (window.AudioContext || window.webkitAudioContext)();
      }
      
      const ctx = this.squidAudioContext;
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      if (type === 'green') {

        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(440, ctx.currentTime); // A4
        oscillator.frequency.linearRampToValueAtTime(880, ctx.currentTime + 0.15); // A5
        gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.3);
      } else {

        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(600, ctx.currentTime);
        oscillator.frequency.linearRampToValueAtTime(200, ctx.currentTime + 0.2);
        gainNode.gain.setValueAtTime(0.2, ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.4);
      }
    } catch (e) {

      console.log('Audio not available:', e);
    }
  },

  handleElimination() {
    if (this.isEliminated) return;

    this.isEliminated = true;
    this.isRacing = false;
    this.stopTimer();
    
    const input = document.getElementById('typingInput');
    input.disabled = true;
    
    document.getElementById('typingArea').classList.add('error');
    App.toast('ELIMINATED! You typed during red light!', 'error');
  },
  
  handleSuddenDeathElimination() {
    this.isEliminated = true;
    this.isRacing = false;
    this.stopTimer();
    
    const input = document.getElementById('typingInput');
    input.disabled = true;
    
    document.getElementById('typingArea').classList.add('error');
    App.toast('💀 ELIMINATED! No mistakes allowed in Sudden Death!', 'error');

    this.sendProgress();
  },

  setupTypingArea() {
    if (!this.text) return;
    
    const display = document.getElementById('textDisplay');
    display.innerHTML = '';

    for (let i = 0; i < this.text.length; i++) {
      const span = document.createElement('span');
      span.className = 'char';
      span.textContent = this.text[i];
      if (i === 0) span.classList.add('current');
      display.appendChild(span);
    }

    const input = document.getElementById('typingInput');
    input.value = '';
    input.disabled = false;
    
    input.oninput = (e) => this.handleInput(e);
    input.onkeydown = (e) => this.handleKeydown(e);
  },

  handleInput(e) {
    if (!this.isRacing || this.isFinished || this.isEliminated) return;
    
    const input = e.target;
    const typed = input.value;

    if (this.mode === 'squidgame' && this.squidGameState === 'red' && !this.squidGracePeriod && typed.length > 0) {
      input.value = '';
      this.sendProgress();
      return;
    }

    if (typed.length === 0) return;
    
    const lastChar = typed[typed.length - 1];
    const expectedChar = this.text[this.currentIndex];
    
    this.totalTyped++;
    
    const chars = document.querySelectorAll('#textDisplay .char');

    chars[this.currentIndex].classList.remove('current');
    
    if (lastChar === expectedChar) {

      chars[this.currentIndex].classList.remove('incorrect');
      chars[this.currentIndex].classList.add('correct');
      this.correctChars++;
    } else {

      this.errors++;
      chars[this.currentIndex].classList.add('incorrect');

      if (this.mode === 'suddendeath') {
        this.handleSuddenDeathElimination();
        return;
      }
    }

    this.currentIndex++;
    
    if (this.currentIndex < this.text.length) {
      chars[this.currentIndex].classList.add('current');
    }

    input.value = '';
    
    if (this.currentIndex >= this.text.length) {
      this.finishRace();
      return;
    }
    
    this.updateStats();

    if (this.currentIndex - this.lastSentIndex >= 3 || this.currentIndex >= this.text.length - 5) {
      this.sendProgress();
      this.lastSentIndex = this.currentIndex;
    }
  },

  handleKeydown(e) {
    if (!this.isRacing || this.isFinished || this.isEliminated) return;

    if (e.key === 'Backspace') {
      e.preventDefault();

      if (this.mode === 'squidgame' && this.squidGameState === 'red') {
        this.sendProgress();
        return;
      }
      
      if (this.currentIndex > 0) {
        const chars = document.querySelectorAll('#textDisplay .char');

        if (this.currentIndex < this.text.length) {
          chars[this.currentIndex].classList.remove('current');
        }

        this.currentIndex--;

        const charEl = chars[this.currentIndex];
        if (charEl.classList.contains('correct')) {
          this.correctChars--;
        }

        charEl.classList.remove('correct', 'incorrect');
        charEl.classList.add('current');

        this.updateStats();
      }
    }
  },

  updateStats() {
    const elapsed = (Date.now() - this.startTime) / 1000 / 60; // minutes

    const wpm = elapsed > 0 ? Math.round((this.correctChars / 5) / elapsed) : 0;

    const accuracy = this.totalTyped > 0 ? Math.round((this.correctChars / this.totalTyped) * 100) : 100;
    
    document.getElementById('currentWpm').textContent = wpm;
    document.getElementById('currentAccuracy').textContent = accuracy + '%';
  },

  startTimer() {
    this.timerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - this.startTime) / 1000);
      const mins = Math.floor(elapsed / 60);
      const secs = elapsed % 60;
      document.getElementById('currentTime').textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
    }, 100);
  },

  stopTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  },

  async sendProgress() {
    if (!this.matchId || this.isSpectator) return;
    
    const elapsed = (Date.now() - this.startTime) / 1000 / 60;

    const wpm = elapsed > 0 ? Math.round((this.correctChars / 5) / elapsed) : 0;

    const accuracy = this.totalTyped > 0 ? Math.round((this.correctChars / this.totalTyped) * 100) : 100;
    
    if (this.sendSocket({
      type: 'progress',
      currentIndex: this.currentIndex,
      correctChars: this.correctChars,
      wpm,
      accuracy,
      errors: this.errors
    })) {
      return;
    }

    try {
      const res = await fetch(App.api('game/update-progress.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: this.matchId,
          currentIndex: this.currentIndex,
          correctChars: this.correctChars,
          wpm,
          accuracy,
          errors: this.errors
        })
      });
      
      const data = await res.json();
      
      if (data.eliminated) {
        this.handleElimination();
      }
    } catch (e) {
      console.error('Failed to send progress:', e);
    }
  },

  async pingServer() {

    if (Date.now() - this.lastPingTime < 2000) return;
    this.lastPingTime = Date.now();
    
    if (!this.matchId || this.isSpectator || this.isFinished || this.isEliminated) return;

    if (this.sendSocket({ type: 'ping' })) return;
    
    try {
      await fetch(App.api('game/ping.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: this.matchId })
      });
    } catch (e) {}
  },

  async finishRace() {
    if (this.isFinished) return;
    
    this.isRacing = false;
    this.stopTimer();
    
    const finishTime = Date.now() - this.startTime;

    const wpm = Math.round((this.correctChars / 5) / (finishTime / 1000 / 60));

    const accuracy = this.totalTyped > 0 ? Math.round((this.correctChars / this.totalTyped) * 100) : 100;
    
    document.getElementById('typingInput').disabled = true;
    
    if (this.mode === 'practice') {
      this.isFinished = true;
      this.showPracticeResults(wpm, accuracy, finishTime);
      return;
    }
    
    try {
      const res = await fetch(App.api('game/finish.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: this.matchId,
          wpm,
          accuracy,
          finishTime,
          correctChars: this.correctChars,
          totalTyped: this.totalTyped,
          errors: this.errors,
          currentIndex: this.currentIndex
        })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.toast(`Finished ${this.getPlacementText(data.placement)}!`, 'success');

        if (data.newAchievements && data.newAchievements.length > 0) {
          setTimeout(() => {
            data.newAchievements.forEach((achievement, idx) => {
              setTimeout(() => {
                App.toast(`${achievement.icon} Achievement Unlocked: ${achievement.name}!`, 'achievement');
              }, idx * 800);
            });
          }, 1000);
        }
      } else if (data.message) {
        App.toast(data.message, 'error');
      }
    } catch (e) {
      console.error('Failed to finish race:', e);
    }
  },

  updateProgressBars(players) {
    if (!players || !players.length) return;
    
    const container = document.getElementById('progressBars');
    if (!container) return;

    const sorted = [...players].sort((a, b) => {
      if (a.finished && !b.finished) return -1;
      if (!a.finished && b.finished) return 1;
      if (a.eliminated && !b.eliminated) return 1;
      if (!a.eliminated && b.eliminated) return -1;
      if (a.left && !b.left) return 1;
      if (!a.left && b.left) return -1;
      return b.progress - a.progress;
    });
    
    container.innerHTML = sorted.map((player, idx) => {
      const rank = idx + 1;
      const nameClass = player.isSelf ? 'self' : (player.isAI ? 'ai' : '');
      const statusClass = player.eliminated ? 'eliminated' : (player.left ? 'left' : '');
      const fillClass = player.isSelf ? 'self' : (player.eliminated || player.left ? 'eliminated' : '');
      
      let statusText = `${player.wpm} WPM`;
      if (player.finished) statusText = `🏁 ${player.wpm} WPM`;
      if (player.eliminated) statusText = '💀 ELIMINATED';
      if (player.left) statusText = '🚪 LEFT';

      let avatarHtml = '';
      if (player.isAI) {
        avatarHtml = `<span class="progress-avatar ai">🤖</span>`;
      } else if (player.avatar) {
        avatarHtml = `<img class="progress-avatar" src="${App.baseUrl}/${player.avatar}" alt="">`;
      } else {
        avatarHtml = `<span class="progress-avatar">${player.username.charAt(0).toUpperCase()}</span>`;
      }
      
      return `
        <div class="progress-row">
          <span class="progress-rank">#${rank}</span>
          ${avatarHtml}
          <span class="progress-name ${nameClass} ${statusClass}">
            ${player.username}
          </span>
          <div class="progress-bar">
            <div class="progress-fill ${fillClass}" style="width: ${player.progress}%"></div>
          </div>
          <span class="progress-wpm">${statusText}</span>
        </div>
      `;
    }).join('');
  },

  showResults(players) {
    this.stopPolling();
    App.showView('results');

    const sorted = [...players].sort((a, b) => {
      if (a.placement && b.placement) return a.placement - b.placement;
      if (a.placement) return -1;
      if (b.placement) return 1;
      return b.progress - a.progress;
    });

    const podiumEl = document.getElementById('resultsPodium');
    const top3 = sorted.filter(p => p.placement && p.placement <= 3 && !p.eliminated && !p.left);
    
    if (top3.length > 0) {
      const medals = ['🥇', '🥈', '🥉'];
      const classes = ['first', 'second', 'third'];
      
      podiumEl.innerHTML = top3.map(p => `
        <div class="podium-place ${classes[p.placement - 1]}">
          <span class="podium-medal">${medals[p.placement - 1]}</span>
          <span class="podium-name">${p.username}${p.isAI ? ' 🤖' : ''}</span>
          <span class="podium-wpm">${p.wpm}</span>
          <span class="podium-label">WPM</span>
        </div>
      `).join('');
    } else {
      podiumEl.innerHTML = '';
    }

    const listEl = document.getElementById('resultsList');
    listEl.innerHTML = sorted.map(p => {
      const selfClass = p.isSelf ? 'self' : '';
      const statusClass = p.eliminated ? 'eliminated' : (p.left ? 'left' : '');
      
      let placementText = p.placement ? this.getPlacementText(p.placement) : 'DNF';
      if (p.eliminated) placementText = '💀 Eliminated';
      if (p.left) placementText = '🚪 Left';
      
      return `
        <div class="results-player ${selfClass} ${statusClass}">
          <span class="results-rank">${placementText}</span>
          <div class="results-info">
            <span class="results-name ${p.isAI ? 'ai' : ''}">${p.username}${p.isAI ? ' 🤖' : ''}</span>
            <span class="results-stats-row">${p.wpm} WPM · ${p.accuracy}% accuracy</span>
          </div>
        </div>
      `;
    }).join('');

    const self = players.find(p => p.isSelf);
    const titleEl = document.getElementById('resultsTitle');
    
    if (this.isSpectator) {
      titleEl.textContent = 'Race Complete!';
    } else if (self) {
      if (self.eliminated) {
        titleEl.textContent = '💀 Eliminated!';
      } else if (self.left) {
        titleEl.textContent = '🚪 You Left';
      } else if (self.placement === 1) {
        titleEl.textContent = '🏆 Victory!';
      } else if (self.placement === 2) {
        titleEl.textContent = '🥈 So Close!';
      } else if (self.placement === 3) {
        titleEl.textContent = '🥉 Great Job!';
      } else {
        titleEl.textContent = 'Race Complete!';
      }
    }
  },

  showPracticeResults(wpm, accuracy, time) {
    App.showView('results');
    
    document.getElementById('resultsTitle').textContent = 'Practice Complete!';
    document.getElementById('resultsPodium').innerHTML = `
      <div class="podium-place first">
        <span class="podium-medal">📝</span>
        <span class="podium-name">Your Score</span>
        <span class="podium-wpm">${wpm}</span>
        <span class="podium-label">WPM</span>
      </div>
    `;
    
    document.getElementById('resultsList').innerHTML = `
      <div class="results-player self">
        <div class="results-info" style="text-align: center; width: 100%;">
          <span class="results-stats-row">
            ${wpm} WPM · ${accuracy}% accuracy · ${(time / 1000).toFixed(1)}s
          </span>
        </div>
      </div>
    `;
  },

  getPlacementText(placement) {
    const suffix = ['st', 'nd', 'rd'][placement - 1] || 'th';
    return placement + suffix;
  },

  focusInput() {
    document.getElementById('typingInput').focus();
  },

  async cancelMatch() {
    const matchId = this.matchId;
    this.matchId = null; // Clear first to prevent navigate from leaving again
    this.stopPolling();
    
    if (matchId && !this.isSpectator) {
      try {
        await fetch(App.api('game/leave.php'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ matchId })
        });
      } catch (e) {}
    }
    
    this.reset();
    App.navigate('home');
  },

  async startWithAI() {
    if (!this.matchId) {
      App.toast('Please wait, connecting...', 'error');
      return;
    }

    const btn = document.querySelector('#matchmakingView .btn-secondary');
    if (btn) btn.disabled = true;
    
    try {
      const res = await fetch(App.api('game/start-now.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: this.matchId })
      });
      
      const data = await res.json();
      
      if (!data.success) {
        App.toast(data.message || 'Failed to start', 'error');
        if (btn) btn.disabled = false;
      }

    } catch (e) {
      App.toast('Connection error', 'error');
      if (btn) btn.disabled = false;
    }
  },

  async startLobby() {
    if (!this.matchId) {
      App.toast('Please wait, connecting...', 'error');
      return;
    }

    const btn = document.getElementById('startMatchBtn');
    if (btn) btn.disabled = true;
    
    try {
      const res = await fetch(App.api('game/lobbies.php?action=start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: this.matchId })
      });
      
      const data = await res.json();
      
      if (!data.success) {
        App.toast(data.message || 'Failed to start', 'error');
        if (btn) btn.disabled = false;
      }

    } catch (e) {
      App.toast('Connection error', 'error');
      if (btn) btn.disabled = false;
    }
  },

  playAgain() {
    const mode = this.mode;
    this.reset();
    
    if (mode === 'practice') {
      this.startPractice();
    } else {
      this.findMatch(mode);
    }
  },

  reset() {
    this.stopPolling();
    this.stopTimer();
    
    this.matchId = null;
    this.text = '';
    this.currentIndex = 0;
    this.errors = 0;
    this.totalTyped = 0;
    this.correctChars = 0;
    this.startTime = null;
    this.isRacing = false;
    this.isFinished = false;
    this.isEliminated = false;
    this.isSpectator = false;
    this.squidGameState = 'green';
    this.lastSentIndex = 0;
    this.lastSentCorrect = 0;
    this.lastPingTime = 0;
    this.currentInviteUrl = null;

    const inviteLinkSection = document.getElementById('inviteLinkSection');
    if (inviteLinkSection) inviteLinkSection.classList.add('hidden');

    const progressBars = document.getElementById('progressBars');
    if (progressBars) progressBars.innerHTML = '';
    
    const queuePlayers = document.getElementById('queuePlayers');
    if (queuePlayers) {
      queuePlayers.innerHTML = '';
      queuePlayers.dataset.playerIds = '';
    }
    
    const typingArea = document.getElementById('typingArea');
    if (typingArea) {
      typingArea.classList.remove('spectator-mode', 'error');
    }

    const startBtn = document.querySelector('#matchmakingView .btn-secondary');
    if (startBtn) {
      startBtn.style.display = '';
      startBtn.disabled = true;
    }

    document.getElementById('squidGameIndicator').classList.add('hidden');
    document.getElementById('suddenDeathIndicator').classList.add('hidden');
    document.getElementById('marathonIndicator').classList.add('hidden');
    
    document.getElementById('countdownOverlay').classList.add('hidden');
    document.getElementById('typingHint').style.display = '';
    document.getElementById('typingHint').textContent = 'Click here and start typing...';
    document.getElementById('currentWpm').textContent = '0';
    document.getElementById('currentAccuracy').textContent = '100%';
    document.getElementById('currentTime').textContent = '0:00';
    
    const textDisplay = document.getElementById('textDisplay');
    if (textDisplay) textDisplay.innerHTML = '';
  }
};
