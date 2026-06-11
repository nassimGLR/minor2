

const Admin = {
  currentTab: 'users',
  usersPage: 1,
  
  async load() {
    if (!App.user?.isAdmin) {
      App.toast('Admin access required', 'error');
      App.navigate('home');
      return;
    }
    
    await this.loadStats();
    this.showTab('users');
  },

  async loadStats() {
    try {
      const res = await fetch(App.api('admin/stats.php'));
      const data = await res.json();
      
      if (data.success) {
        const stats = data.stats;
        document.getElementById('adminStats').innerHTML = `
          <div class="admin-stat">
            <span class="admin-stat-value">${stats.totalUsers}</span>
            <span class="admin-stat-label">Total Users</span>
          </div>
          <div class="admin-stat">
            <span class="admin-stat-value">${stats.usersToday}</span>
            <span class="admin-stat-label">New Today</span>
          </div>
          <div class="admin-stat">
            <span class="admin-stat-value">${stats.onlineUsers}</span>
            <span class="admin-stat-label">Online</span>
          </div>
          <div class="admin-stat">
            <span class="admin-stat-value">${stats.activeMatches}</span>
            <span class="admin-stat-label">Active Races</span>
          </div>
          <div class="admin-stat">
            <span class="admin-stat-value">${stats.totalMatches}</span>
            <span class="admin-stat-label">Total Matches</span>
          </div>
          <div class="admin-stat">
            <span class="admin-stat-value">${stats.bannedUsers}</span>
            <span class="admin-stat-label">Banned</span>
          </div>
        `;
      }
    } catch (e) {
      console.error('Failed to load admin stats:', e);
    }
  },

  showTab(tab, tabEl) {
    this.currentTab = tab;

    if (tabEl) {
      document.querySelectorAll('.admin-tabs .tab').forEach(t => t.classList.remove('active'));
      tabEl.classList.add('active');
    } else {

      const tabs = document.querySelectorAll('.admin-tabs .tab');
      tabs.forEach(t => t.classList.remove('active'));
      const tabIndex = { users: 0, matches: 1, badges: 2, system: 3, actions: 4 };
      if (tabs[tabIndex[tab]]) tabs[tabIndex[tab]].classList.add('active');
    }
    
    switch (tab) {
      case 'users':
        this.loadUsers();
        break;
      case 'matches':
        this.loadMatches();
        break;
      case 'badges':
        this.showBadges();
        break;
      case 'system':
        this.showSystem();
        break;
      case 'actions':
        this.showActions();
        break;
    }
  },

  async showBadges() {
    const content = document.getElementById('adminContent');

    let customBadges = [];
    try {
      const res = await fetch(App.api('badges.php?action=list'));
      const data = await res.json();
      if (data.success && data.badges) {

        customBadges = Object.entries(data.badges)
          .filter(([id, b]) => b.type === 'image')
          .map(([id, b]) => ({ id, ...b }));
      }
    } catch (e) {
      console.error('Failed to load badges:', e);
    }

    const defaultBadges = [
      { id: 'verified', name: 'Verified', color: '#3b82f6', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>' },
      { id: 'og', name: 'OG', color: '#f59e0b', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' },
      { id: 'supporter', name: 'Supporter', color: '#ef4444', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>' },
      { id: 'champion', name: 'Champion', color: '#eab308', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>' },
      { id: 'speedster', name: 'Speedster', color: '#f97316', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>' },
      { id: 'vip', name: 'VIP', color: '#a855f7', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>' },
      { id: 'developer', name: 'Developer', color: '#10b981', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>' },
      { id: 'moderator', name: 'Moderator', color: '#6366f1', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>' },
      { id: 'bug_hunter', name: 'Bug Hunter', color: '#22c55e', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="8" height="14" x="8" y="6" rx="4"/><path d="m19 7-3 2"/><path d="m5 7 3 2"/></svg>' },
      { id: 'early_bird', name: 'Early Bird', color: '#06b6d4', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/></svg>' },
      { id: 'legend', name: 'Legend', color: '#f59e0b', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>' },
      { id: 'streamer', name: 'Streamer', color: '#8b5cf6', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m23 7-7 5 7 5V7z"/><rect width="15" height="14" x="1" y="5" rx="2" ry="2"/></svg>' }
    ];
    
    content.innerHTML = `
      <div class="admin-badges-section">
        <h3>Default Badges</h3>
        <p class="text-muted" style="margin-bottom: var(--space-md)">These are built-in badges. Click on a user in the Users tab to award badges.</p>
        <div class="badge-preview-grid">
          ${defaultBadges.map(b => `
            <div class="badge-preview-item">
              <span class="badge-preview-icon" style="color: ${b.color}">${b.icon}</span>
              <span class="badge-preview-name">${b.name}</span>
            </div>
          `).join('')}
        </div>
      </div>
      
      <div class="admin-badges-section">
        <h3>Custom Badges</h3>
        <p class="text-muted" style="margin-bottom: var(--space-md)">Upload custom image badges (PNG, JPG, GIF, WebP - max 500KB)</p>
        
        <div class="custom-badge-form">
          <div class="form-row">
            <div class="form-group">
              <label>Badge ID</label>
              <input type="text" id="newBadgeId" placeholder="e.g. custom_star" pattern="[a-z0-9_]+" title="Lowercase letters, numbers, underscores only">
            </div>
            <div class="form-group">
              <label>Name</label>
              <input type="text" id="newBadgeName" placeholder="e.g. Custom Star">
            </div>
            <div class="form-group">
              <label>Color</label>
              <input type="color" id="newBadgeColor" value="#6366f1">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Icon Image</label>
              <input type="file" id="newBadgeIcon" accept="image/*">
            </div>
            <button class="btn btn-primary" onclick="Admin.createCustomBadge()">Create Badge</button>
          </div>
        </div>
        
        ${customBadges.length > 0 ? `
          <div class="custom-badges-list">
            ${customBadges.map(b => `
              <div class="custom-badge-item">
                <img src="${App.baseUrl}/${b.icon}" alt="${b.name}" class="custom-badge-icon">
                <div class="custom-badge-info">
                  <strong>${b.name}</strong>
                  <span class="text-muted">${b.id}</span>
                </div>
                <button class="btn btn-sm btn-danger" onclick="Admin.deleteCustomBadge('${b.id}')">Delete</button>
              </div>
            `).join('')}
          </div>
        ` : '<p class="text-muted">No custom badges created yet</p>'}
      </div>
    `;
  },

  async createCustomBadge() {
    const badgeId = document.getElementById('newBadgeId').value.trim();
    const name = document.getElementById('newBadgeName').value.trim();
    const color = document.getElementById('newBadgeColor').value;
    const iconFile = document.getElementById('newBadgeIcon').files[0];
    
    if (!badgeId || !name || !iconFile) {
      App.toast('Please fill in all fields', 'error');
      return;
    }
    
    if (!/^[a-z0-9_]+$/.test(badgeId)) {
      App.toast('Badge ID must be lowercase letters, numbers, and underscores only', 'error');
      return;
    }
    
    const formData = new FormData();
    formData.append('badgeId', badgeId);
    formData.append('name', name);
    formData.append('color', color);
    formData.append('icon', iconFile);
    
    try {
      const res = await fetch(App.api('badges.php?action=create'), {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      
      if (data.success) {
        App.toast('Badge created!', 'success');
        this.showBadges();
      } else {
        App.toast(data.message || 'Failed to create badge', 'error');
      }
    } catch (e) {
      console.error('Badge creation error:', e);
      App.toast('Failed to create badge', 'error');
    }
  },

  async deleteCustomBadge(badgeId) {
    if (!confirm(`Delete badge "${badgeId}"? This will remove it from all users.`)) return;
    
    try {
      const res = await fetch(App.api(`badges.php?action=delete`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ badgeId })
      });
      const data = await res.json();
      
      if (data.success) {
        App.toast('Badge deleted', 'success');
        this.showBadges();
      } else {
        App.toast(data.message || 'Failed to delete badge', 'error');
      }
    } catch (e) {
      App.toast('Failed to delete badge', 'error');
    }
  },

  async loadUsers(page = 1, search = '') {
    this.usersPage = page;
    const content = document.getElementById('adminContent');
    
    try {
      const res = await fetch(App.api(`admin/users.php?action=list&page=${page}&search=${encodeURIComponent(search)}`));
      const data = await res.json();
      
      if (data.success) {
        content.innerHTML = `
          <div class="admin-search">
            <input type="text" id="userSearch" placeholder="Search by username or player ID..." value="${search}" 
                   onkeyup="if(event.key==='Enter') Admin.loadUsers(1, this.value)">
            <button class="btn btn-secondary" onclick="Admin.loadUsers(1, document.getElementById('userSearch').value)">Search</button>
          </div>
          <table class="admin-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Username</th>
                <th>Stats</th>
                <th>Joined</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${data.users.map(u => `
                <tr class="${u.is_banned ? 'banned' : ''} ${u.is_admin ? 'admin' : ''}">
                  <td>#${u.player_id}</td>
                  <td>
                    <a href="javascript:void(0)" onclick="App.navigate('profile/${u.username}')">${u.username}</a>
                    ${u.is_admin ? '<span class="admin-badge-label small">ADMIN</span>' : ''}
                  </td>
                  <td>${u.total_races || 0} races / ${u.best_wpm || 0} WPM</td>
                  <td>${App.formatDate(u.created_at)}</td>
                  <td>
                    ${u.is_banned ? `<span style="color:var(--error)">Banned</span>` : 
                      (u.is_online ? '<span style="color:var(--success)">Online</span>' : '<span style="color:var(--text-tertiary)">Offline</span>')}
                  </td>
                  <td>
                    <div class="admin-actions">
                      ${this.getUserActions(u)}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          <div class="admin-pagination">
            ${page > 1 ? `<button class="btn btn-ghost btn-sm" onclick="Admin.loadUsers(${page - 1}, '${search}')">Previous</button>` : ''}
            <span style="color:var(--text-secondary)">Page ${page} of ${data.pagination.pages}</span>
            ${page < data.pagination.pages ? `<button class="btn btn-ghost btn-sm" onclick="Admin.loadUsers(${page + 1}, '${search}')">Next</button>` : ''}
          </div>
        `;
      }
    } catch (e) {
      content.innerHTML = '<p class="text-muted">Failed to load users</p>';
    }
  },

  getUserActions(user) {
    const isSelf = user.id == App.user.id;
    
    if (isSelf) {
      return `<button class="btn btn-sm btn-ghost" onclick="Admin.openUserOptions(${JSON.stringify(user).replace(/"/g, '&quot;')})">Options</button> <span class="text-muted">(You)</span>`;
    }
    
    return `<button class="btn btn-sm btn-primary" onclick="Admin.openUserOptions(${JSON.stringify(user).replace(/"/g, '&quot;')})">Options</button>`;
  },

  async openUserOptions(user) {
    this.selectedUser = user;
    
    const modal = document.getElementById('adminUserOptionsModal');
    const content = document.getElementById('adminUserOptionsContent');
    
    const isSelf = user.id == App.user.id;
    const joinDate = new Date(user.created_at).toLocaleDateString('en-US', { 
      month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' 
    });
    
    content.innerHTML = `
      <div class="user-options-header">
        <h3>${user.username} <span class="text-muted">#${user.player_id}</span></h3>
        <p class="text-muted">Joined: ${joinDate}</p>
      </div>
      
      <div class="user-options-section">
        <h4>Edit User Data</h4>
        <div class="form-group">
          <label>Username</label>
          <input type="text" id="editUserUsername" value="${user.username}" ${isSelf ? 'disabled' : ''}>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Total Races</label>
            <input type="number" id="editUserRaces" value="${user.total_races || 0}" min="0">
          </div>
          <div class="form-group">
            <label>Wins</label>
            <input type="number" id="editUserWins" value="${user.wins || 0}" min="0">
          </div>
          <div class="form-group">
            <label>Best WPM</label>
            <input type="number" id="editUserBestWpm" value="${user.best_wpm || 0}" min="0">
          </div>
        </div>
        <button class="btn btn-primary" onclick="Admin.saveUserData()">Save Changes</button>
      </div>
      
      <div class="user-options-section">
        <h4>Quick Actions</h4>
        <div class="user-options-grid">
          <button class="btn btn-ghost" onclick="Admin.manageBadges(${user.player_id}, '${user.username}'); Admin.closeUserOptions();">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>
            Manage Badges
          </button>
          ${!isSelf ? `
            <button class="btn btn-ghost" onclick="Admin.resetPassword(${user.id}, '${user.username}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              Reset Password
            </button>
            <button class="btn btn-ghost" onclick="Admin.resetStats(${user.id})">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
              Reset Stats
            </button>
            ${user.is_admin ? `
              <button class="btn btn-ghost" onclick="Admin.demoteUser(${user.id}); Admin.closeUserOptions();">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="M11 4h10"/><path d="M11 8h7"/><path d="M11 12h4"/></svg>
                Demote Admin
              </button>
            ` : `
              <button class="btn btn-ghost" onclick="Admin.promoteUser(${user.id}); Admin.closeUserOptions();">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/><path d="M11 12h10"/><path d="M11 16h7"/><path d="M11 20h4"/></svg>
                Promote to Admin
              </button>
            `}
            ${user.is_banned ? `
              <button class="btn btn-success" onclick="Admin.unbanUser(${user.id}); Admin.closeUserOptions();">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                Unban User
              </button>
            ` : `
              <button class="btn btn-danger" onclick="Admin.banUser(${user.id}, '${user.username}')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
                Ban User
              </button>
            `}
            <button class="btn btn-danger" onclick="Admin.deleteUser(${user.id}, '${user.username}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
              Delete User
            </button>
          ` : ''}
        </div>
      </div>
    `;
    
    modal.classList.remove('hidden');
  },

  closeUserOptions() {
    document.getElementById('adminUserOptionsModal').classList.add('hidden');
    this.selectedUser = null;
  },

  async saveUserData() {
    if (!this.selectedUser) return;
    
    const username = document.getElementById('editUserUsername').value.trim();
    const totalRaces = parseInt(document.getElementById('editUserRaces').value) || 0;
    const wins = parseInt(document.getElementById('editUserWins').value) || 0;
    const bestWpm = parseInt(document.getElementById('editUserBestWpm').value) || 0;
    
    try {
      const res = await fetch(App.api('admin/users.php?action=update-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: this.selectedUser.id,
          username,
          totalRaces,
          wins,
          bestWpm
        })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      if (data.success) {
        this.closeUserOptions();
        this.loadUsers(this.usersPage);
      }
    } catch (e) {
      App.toast('Failed to update user data', 'error');
    }
  },

  async deleteUser(userId, username) {
    if (!confirm(`Are you sure you want to DELETE ${username}? This cannot be undone!`)) return;
    if (!confirm(`FINAL WARNING: This will permanently delete ${username} and all their data!`)) return;
    
    try {
      const res = await fetch(App.api('admin/users.php?action=delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      if (data.success) {
        this.closeUserOptions();
        this.loadUsers(this.usersPage);
      }
    } catch (e) {
      App.toast('Failed to delete user', 'error');
    }
  },

  async manageBadges(playerId, username) {

    try {
      const [userRes, badgesRes] = await Promise.all([
        fetch(App.api(`profile/get.php?id=${playerId}`)),
        fetch(App.api('badges.php?action=list'))
      ]);
      
      const userData = await userRes.json();
      const badgesData = await badgesRes.json();
      
      if (!userData.success) {
        App.toast('Failed to load user', 'error');
        return;
      }
      
      const existingBadges = (userData.profile.badges || []).map(b => b.id);

      const defaultBadgeIds = ['verified', 'og', 'supporter', 'champion', 'speedster', 'vip', 
                               'developer', 'moderator', 'bug_hunter', 'early_bird', 'legend', 'streamer'];

      const defaultBadges = [];
      const customBadges = [];
      
      if (badgesData.success && badgesData.badges) {
        for (const [id, badge] of Object.entries(badgesData.badges)) {
          const badgeObj = { id, ...badge };
          if (defaultBadgeIds.includes(id)) {
            defaultBadges.push(badgeObj);
          } else {
            customBadges.push(badgeObj);
          }
        }
      }

      defaultBadges.sort((a, b) => defaultBadgeIds.indexOf(a.id) - defaultBadgeIds.indexOf(b.id));
      
      const modal = document.getElementById('adminBadgesModal');
      const content = document.getElementById('adminBadgesContent');
      
      const renderBadge = (b) => {
        const has = existingBadges.includes(b.id);
        const iconHtml = b.type === 'image' 
          ? `<img src="${App.baseUrl}/${b.icon}" alt="${b.name}" style="width: 20px; height: 20px; object-fit: contain;">`
          : b.icon;
        return `
          <button class="badge-select-btn ${has ? 'active' : ''}" 
                  style="--badge-color: ${b.color}"
                  onclick="Admin.toggleBadge(${playerId}, '${b.id}', ${!has}, this)"
                  title="${has ? 'Remove' : 'Award'} ${b.name}">
            <span class="badge-select-icon" style="color: ${b.color}">${iconHtml}</span>
            <span class="badge-select-name">${b.name}</span>
            ${has ? '<span class="badge-select-check">✓</span>' : ''}
          </button>
        `;
      };
      
      content.innerHTML = `
        <p style="margin-bottom: var(--space-md); color: var(--text-secondary)">
          Managing badges for <strong>${username}</strong> (#${playerId})
        </p>
        
        <h4 style="margin-bottom: var(--space-sm); color: var(--text-secondary); font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.5px;">Default Badges</h4>
        <div class="badge-select-grid">
          ${defaultBadges.map(renderBadge).join('')}
        </div>
        
        ${customBadges.length > 0 ? `
          <h4 style="margin: var(--space-lg) 0 var(--space-sm); color: var(--text-secondary); font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.5px;">Custom Badges</h4>
          <div class="badge-select-grid">
            ${customBadges.map(renderBadge).join('')}
          </div>
        ` : `
          <p style="margin-top: var(--space-lg); color: var(--text-tertiary); font-size: 0.85rem;">
            No custom badges created yet. Go to Badges tab to create one.
          </p>
        `}
      `;
      
      this.badgePlayerId = playerId;
      modal.classList.remove('hidden');
      
    } catch (e) {
      console.error('Badge loading error:', e);
      App.toast('Failed to load badges', 'error');
    }
  },

  async toggleBadge(playerId, badgeId, award, btn) {
    try {
      const action = award ? 'award' : 'revoke';
      const res = await fetch(App.api(`badges.php?action=${action}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId,
          badgeId
        })
      });
      
      const data = await res.json();
      
      if (data.success) {
        btn.classList.toggle('active', award);
        if (award) {
          if (!btn.querySelector('.badge-select-check')) {
            btn.insertAdjacentHTML('beforeend', '<span class="badge-select-check">✓</span>');
          }
          btn.onclick = () => Admin.toggleBadge(playerId, badgeId, false, btn);
        } else {
          const check = btn.querySelector('.badge-select-check');
          if (check) check.remove();
          btn.onclick = () => Admin.toggleBadge(playerId, badgeId, true, btn);
        }

        const message = data.message || (award ? 'Badge awarded!' : 'Badge revoked!');
        App.toast(message, 'success');
      } else {
        App.toast(data.message || 'Failed to update badge', 'error');
      }
    } catch (e) {
      console.error('Badge toggle error:', e);
      App.toast('Failed to update badge', 'error');
    }
  },

  closeBadgesModal() {
    document.getElementById('adminBadgesModal').classList.add('hidden');
  },

  async banUser(userId, username) {
    const reason = prompt(`Ban reason for ${username}:`);
    if (reason === null) return;
    
    try {
      const res = await fetch(App.api('admin/users.php?action=ban'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, reason })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      if (data.success) {
        this.loadUsers(this.usersPage);
        this.loadStats();
      }
    } catch (e) {
      App.toast('Failed to ban user', 'error');
    }
  },

  async unbanUser(userId) {
    if (!confirm('Unban this user?')) return;
    
    try {
      const res = await fetch(App.api('admin/users.php?action=unban'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      if (data.success) {
        this.loadUsers(this.usersPage);
        this.loadStats();
      }
    } catch (e) {
      App.toast('Failed to unban user', 'error');
    }
  },

  async promoteUser(userId) {
    if (!confirm('Promote this user to admin? They will have full admin access.')) return;
    
    try {
      const res = await fetch(App.api('admin/users.php?action=promote'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      if (data.success) this.loadUsers(this.usersPage);
    } catch (e) {
      App.toast('Failed to promote user', 'error');
    }
  },

  async demoteUser(userId) {
    if (!confirm('Remove admin privileges from this user?')) return;
    
    try {
      const res = await fetch(App.api('admin/users.php?action=demote'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      if (data.success) this.loadUsers(this.usersPage);
    } catch (e) {
      App.toast('Failed to demote user', 'error');
    }
  },

  async resetStats(userId) {
    if (!confirm('Reset ALL stats, match history, and achievements for this user? This action cannot be undone!')) return;
    
    try {
      const res = await fetch(App.api('admin/users.php?action=reset-stats'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      if (data.success) this.loadUsers(this.usersPage);
    } catch (e) {
      App.toast('Failed to reset stats', 'error');
    }
  },

  async resetPassword(userId, username) {
    const newPassword = prompt(`Enter new password for ${username} (min 6 characters):`);
    if (!newPassword) return;
    
    if (newPassword.length < 6) {
      App.toast('Password must be at least 6 characters', 'error');
      return;
    }
    
    try {
      const res = await fetch(App.api('admin/users.php?action=reset-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, newPassword })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
    } catch (e) {
      App.toast('Failed to reset password', 'error');
    }
  },

  async loadMatches() {
    const content = document.getElementById('adminContent');
    
    try {
      const res = await fetch(App.api('admin/matches.php?action=list'));
      const data = await res.json();
      
      if (data.success) {
        if (data.matches.length === 0) {
          content.innerHTML = '<p class="text-muted text-center">No active matches</p>';
          return;
        }
        
        content.innerHTML = `
          <table class="admin-table">
            <thead>
              <tr>
                <th>Match ID</th>
                <th>Mode</th>
                <th>Players</th>
                <th>Status</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${data.matches.map(m => `
                <tr>
                  <td><code style="font-size:0.75rem">${m.match_id.substring(0, 8)}...</code></td>
                  <td>${m.game_mode === 'squidgame' ? 'Squid Game' : 'Classic'}</td>
                  <td>${m.human_count} / ${m.player_count}</td>
                  <td><span class="status-${m.status}">${m.status}</span></td>
                  <td>${App.formatDate(m.created_at)}</td>
                  <td>
                    ${m.status !== 'finished' ? 
                      `<button class="btn btn-sm btn-danger" onclick="Admin.forceFinishMatch('${m.match_id}')">End</button>
                       <button class="btn btn-sm btn-ghost" onclick="App.navigate('game/${m.match_id}')">Watch</button>` 
                      : '<span class="text-muted">-</span>'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      }
    } catch (e) {
      content.innerHTML = '<p class="text-muted">Failed to load matches</p>';
    }
  },

  async forceFinishMatch(matchId) {
    if (!confirm('Force finish this match?')) return;
    
    try {
      const res = await fetch(App.api('admin/matches.php?action=force-finish'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId })
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      if (data.success) {
        this.loadMatches();
        this.loadStats();
      }
    } catch (e) {
      App.toast('Failed to finish match', 'error');
    }
  },

  async showSystem() {
    const content = document.getElementById('adminContent');
    content.innerHTML = '<p class="text-muted text-center">Loading system info...</p>';
    
    try {
      const res = await fetch(App.api('admin/system.php'));
      const data = await res.json();
      
      if (data.success) {
        const sys = data.system;
        content.innerHTML = `
          <h3 style="margin-bottom: var(--space-md)">Server Information</h3>
          <div class="system-info">
            <div class="system-row">
              <span class="system-label">Runtime Version</span>
              <span class="system-value">${sys.runtimeVersion}</span>
            </div>
            <div class="system-row">
              <span class="system-label">SQLite Version</span>
              <span class="system-value">${sys.dbVersion || 'N/A'}</span>
            </div>
            <div class="system-row">
              <span class="system-label">Server Time</span>
              <span class="system-value">${sys.serverTime}</span>
            </div>
            <div class="system-row">
              <span class="system-label">Database Size</span>
              <span class="system-value">${sys.dbSize}</span>
            </div>
            <div class="system-row">
              <span class="system-label">Active Sessions</span>
              <span class="system-value">${sys.activeSessions}</span>
            </div>
          </div>
          
          <h3 style="margin: var(--space-lg) 0 var(--space-md)">Game Statistics</h3>
          <div class="system-info">
            <div class="system-row">
              <span class="system-label">Total Users</span>
              <span class="system-value">${sys.totalUsers}</span>
            </div>
            <div class="system-row">
              <span class="system-label">Total Matches</span>
              <span class="system-value">${sys.totalMatches}</span>
            </div>
            <div class="system-row">
              <span class="system-label">Total Races Completed</span>
              <span class="system-value">${sys.totalRaces}</span>
            </div>
            <div class="system-row">
              <span class="system-label">Average WPM</span>
              <span class="system-value">${sys.avgWpm || 0}</span>
            </div>
            <div class="system-row">
              <span class="system-label">Highest WPM Record</span>
              <span class="system-value">${sys.highestWpm || 0}</span>
            </div>
          </div>
          
          ${sys.topPlayers && sys.topPlayers.length > 0 ? `
            <h3 style="margin: var(--space-lg) 0 var(--space-md)">Top Players</h3>
            <div class="system-info">
              ${sys.topPlayers.map((p, i) => `
                <div class="system-row" style="cursor:pointer" onclick="App.navigate('profile/${p.username}')">
                  <span class="system-label">#${i + 1} ${p.username}</span>
                  <span class="system-value">${p.best_wpm} WPM</span>
                </div>
              `).join('')}
            </div>
          ` : ''}
        `;
      } else {
        content.innerHTML = `<p class="text-muted text-center">Error: ${data.message}</p>`;
      }
    } catch (e) {
      content.innerHTML = '<p class="text-muted text-center">Failed to load system info</p>';
      console.error(e);
    }
  },

  showActions() {
    const content = document.getElementById('adminContent');
    content.innerHTML = `
      <div class="admin-action-grid">
        <div class="admin-action-card">
          <h4>Cleanup Stale Matches</h4>
          <p>Force finish matches older than 5 minutes and clean up orphaned data.</p>
          <button class="btn btn-secondary" onclick="Admin.cleanupMatches()">Run Cleanup</button>
        </div>
        <div class="admin-action-card">
          <h4>Cleanup Old Data</h4>
          <p>Delete finished matches and player data older than 7 days.</p>
          <button class="btn btn-secondary" onclick="Admin.cleanupOldData()">Delete Old Data</button>
        </div>
        <div class="admin-action-card">
          <h4>Reset All Sessions</h4>
          <p>Force logout all users and clear session data.</p>
          <button class="btn btn-danger" onclick="Admin.resetSessions()">Reset Sessions</button>
        </div>
        <div class="admin-action-card">
          <h4>Refresh Stats</h4>
          <p>Reload admin panel statistics.</p>
          <button class="btn btn-secondary" onclick="Admin.load()">Refresh</button>
        </div>
      </div>
    `;
  },

  async cleanupMatches() {
    if (!confirm('Run match cleanup? This will force-finish all stale matches.')) return;
    
    try {
      const res = await fetch(App.api('admin/matches.php?action=cleanup'), {
        method: 'POST'
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      this.loadStats();
    } catch (e) {
      App.toast('Cleanup failed', 'error');
    }
  },

  async cleanupOldData() {
    if (!confirm('Delete all match data older than 7 days? This cannot be undone.')) return;
    
    try {
      const res = await fetch(App.api('admin/matches.php?action=cleanup-old'), {
        method: 'POST'
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
      this.loadStats();
    } catch (e) {
      App.toast('Cleanup failed', 'error');
    }
  },

  async resetSessions() {
    if (!confirm('Reset ALL user sessions? Everyone will be logged out.')) return;
    if (!confirm('Are you absolutely sure? This affects all users.')) return;
    
    try {
      const res = await fetch(App.api('admin/system.php?action=reset-sessions'), {
        method: 'POST'
      });
      
      const data = await res.json();
      App.toast(data.message, data.success ? 'success' : 'error');
    } catch (e) {
      App.toast('Failed to reset sessions', 'error');
    }
  }
};
