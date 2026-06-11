

const Leaderboard = {
  currentSort: 'best_wpm',

  async load(sortBy = 'best_wpm', tabEl = null) {
    this.currentSort = sortBy;

    if (tabEl) {
      document.querySelectorAll('.leaderboard-tabs .tab').forEach(t => t.classList.remove('active'));
      tabEl.classList.add('active');
    }
    
    try {
      const res = await fetch(App.api(`game/leaderboard.php?sortBy=${sortBy}&limit=20`));
      const data = await res.json();
      
      if (data.success) {
        this.render(data.leaderboard);
      }
    } catch (e) {
      console.error('Failed to load leaderboard:', e);
    }
  },

  render(players) {
    const container = document.getElementById('leaderboardTable');
    
    if (players.length === 0) {
      container.innerHTML = '<p class="text-center text-muted">No players yet. Be the first!</p>';
      return;
    }

    const top3 = players.slice(0, 3);
    const rest = players.slice(3);

    const getStatValue = (player) => {
      const stats = {
        'best_wpm': { value: player.bestWpm, label: 'WPM' },
        'avg_wpm': { value: player.avgWpm, label: 'AVG' },
        'wins': { value: player.wins, label: 'WINS' }
      };
      return stats[this.currentSort];
    };

    const podiumEntries = [
      { player: top3[1], position: 'second', rank: 2 },
      { player: top3[0], position: 'first', rank: 1 },
      { player: top3[2], position: 'third', rank: 3 }
    ].filter(entry => entry.player);
    
    const podiumHtml = `
      <div class="leaderboard-podium">
        ${podiumEntries.map(({ player, position, rank }) => {
          const pos = position;
          const avatar = player.profilePicture
            ? `<img src="${player.profilePicture}" alt="">`
            : App.getInitials(player.username);
          const stat = getStatValue(player);
          const rankNum = player.rank || rank;
          
          return `
            <div class="podium-player podium-${pos}" onclick="App.navigate('profile/${player.username}')">
              <div class="podium-avatar-wrapper">
                <div class="podium-crown">${pos === 'first' ? '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"/></svg>' : ''}</div>
                <div class="podium-avatar">${avatar}</div>
                <div class="podium-rank">${rankNum}</div>
              </div>
              <div class="podium-info">
                <span class="podium-name">${player.username}</span>
                <span class="podium-stat">${stat.value} <small>${stat.label}</small></span>
              </div>
              <div class="podium-stage"></div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    const restHtml = rest.length > 0 ? `
      <div class="leaderboard-list">
        ${rest.map(player => {
          const avatar = player.profilePicture
            ? `<img src="${player.profilePicture}" alt="">`
            : App.getInitials(player.username);
          
          const stat = getStatValue(player);
          
          return `
            <div class="leaderboard-row" onclick="App.navigate('profile/${player.username}')">
              <span class="leaderboard-rank">#${player.rank}</span>
              <div class="leaderboard-avatar">${avatar}</div>
              <span class="leaderboard-name">
                ${player.username}
                ${player.isOnline ? '<span class="leaderboard-online"></span>' : ''}
              </span>
              <span class="leaderboard-stat"><strong>${stat.value}</strong> ${stat.label}</span>
              <span class="leaderboard-races">${player.totalRaces} races</span>
            </div>
          `;
        }).join('')}
      </div>
    ` : '';
    
    container.innerHTML = podiumHtml + restHtml;
  }
};
