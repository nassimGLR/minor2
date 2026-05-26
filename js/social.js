

const Social = {
  async loadFriends() {
    if (!App.user) {
      App.toast('Please login to view friends', 'error');
      App.navigate('home');
      return;
    }
    
    try {
      const res = await fetch(App.api('social/friends.php?action=list'));
      const data = await res.json();
      
      if (data.success) {
        this.renderFriends(data);
      }
    } catch (e) {
      App.toast('Failed to load friends', 'error');
    }
  },

  renderFriends(data) {

    const requestsEl = document.getElementById('friendRequests');
    if (requestsEl) {
      if (data.pendingReceived.length > 0) {
        requestsEl.innerHTML = data.pendingReceived.map(r => {
          const avatar = r.profile_picture
            ? `<img src="${r.profile_picture}" alt="">`
            : App.getInitials(r.username);
          
          return `
            <div class="friend-item">
              <div class="friend-avatar" onclick="App.navigate('profile/${r.username}')">${avatar}</div>
              <div class="friend-info">
                <span class="friend-name" onclick="App.navigate('profile/${r.username}')">${r.username}</span>
                <span class="friend-status">#${r.player_id} · ${App.formatDate(r.created_at)}</span>
              </div>
              <div class="friend-actions">
                <button class="btn btn-success btn-sm" onclick="Social.acceptFriend(${r.player_id})">Accept</button>
                <button class="btn btn-ghost btn-sm" onclick="Social.removeFriend(${r.player_id})">Decline</button>
              </div>
            </div>
          `;
        }).join('');
      } else {
        requestsEl.innerHTML = '<p class="text-muted">No pending requests</p>';
      }
    }

    const badge = document.getElementById('friendBadge');
    if (badge) {
      if (data.pendingReceived.length > 0) {
        badge.textContent = data.pendingReceived.length;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }

    const friendsEl = document.getElementById('friendsList');
    if (friendsEl) {
      if (data.friends.length > 0) {
        friendsEl.innerHTML = data.friends.map(f => {
          const avatar = f.profile_picture
            ? `<img src="${f.profile_picture}" alt="">`
            : App.getInitials(f.username);
          
          const status = f.is_online
            ? '<span style="color: var(--success);">● Online</span>'
            : `Last seen ${App.formatDate(f.last_active)}`;
        
          return `
            <div class="friend-item">
              <div class="friend-avatar" onclick="App.navigate('profile/${f.username}')">${avatar}</div>
              <div class="friend-info">
                <span class="friend-name" onclick="App.navigate('profile/${f.username}')">${f.username}</span>
                <span class="friend-status">${status} · ${f.best_wpm || 0} best WPM</span>
              </div>
              <div class="friend-actions">
                <button class="btn btn-ghost btn-sm" onclick="Social.confirmRemoveFriend(${f.player_id}, '${f.username}')">Remove</button>
              </div>
            </div>
          `;
        }).join('');
      } else {
        friendsEl.innerHTML = '<p class="text-muted">No friends yet. Add some!</p>';
      }
    }
  },

  async addFriend() {
    const input = document.getElementById('addFriendUsername');
    const username = input.value.trim();
    
    if (!username) {
      App.toast('Please enter a username', 'error');
      return;
    }
    
    await this.addFriendByUsername(username);
    input.value = '';
  },

  async addFriendByUsername(username) {
    try {
      const res = await fetch(App.api('social/friends.php?action=add'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.toast(data.message, 'success');
        this.loadFriends();
      } else {
        App.toast(data.message || 'Failed to send request', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  async addFriendById(playerId) {
    try {
      const res = await fetch(App.api('social/friends.php?action=add'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.toast(data.message, 'success');
        this.loadFriends();
      } else {
        App.toast(data.message || 'Failed to send request', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  async acceptFriend(playerId) {
    try {
      const res = await fetch(App.api('social/friends.php?action=accept'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.toast('Friend request accepted!', 'success');
        this.loadFriends();
      } else {
        App.toast(data.message || 'Failed to accept', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  confirmRemoveFriend(playerId, username) {

    const confirmed = confirm(`Are you sure you want to unfriend ${username}?\n\nYou'll need to send a new friend request to add them back.`);
    
    if (confirmed) {
      this.removeFriend(playerId);
    }
  },

  async removeFriend(playerId) {
    try {
      const res = await fetch(App.api('social/friends.php?action=remove'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.toast('Removed', 'success');
        this.loadFriends();
      } else {
        App.toast(data.message || 'Failed', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  }
};
