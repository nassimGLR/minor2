

const Auth = {
  async register(event) {
    event.preventDefault();
    
    const username = document.getElementById('registerUsername').value.trim();
    const password = document.getElementById('registerPassword').value;
    const errorEl = document.getElementById('registerError');
    
    errorEl.textContent = '';
    
    try {
      const res = await fetch(App.api('auth/register.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.user = data.user;
        try { localStorage.setItem('authHint', '1'); } catch (e) {}
        App.updateAuthUI(true);
        App.closeModal('register');
        App.toast('Welcome to Typers!', 'success');
        document.getElementById('registerForm').reset();
      } else {
        errorEl.textContent = data.message || 'Registration failed';
      }
    } catch (e) {
      errorEl.textContent = 'Connection error. Please try again.';
    }
  },

  async login(event) {
    event.preventDefault();
    
    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;
    const errorEl = document.getElementById('loginError');
    
    errorEl.textContent = '';
    
    try {
      const res = await fetch(App.api('auth/login.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.user = data.user;
        try { localStorage.setItem('authHint', '1'); } catch (e) {}
        App.updateAuthUI(true);
        App.closeModal('login');
        App.toast('Welcome back, ' + data.user.username + '!', 'success');
        document.getElementById('loginForm').reset();

        if (data.user.isAdmin) {
          document.getElementById('adminNavLink').classList.remove('hidden');
        }

        const pendingInvite = localStorage.getItem('pendingInvite');
        if (pendingInvite) {
          localStorage.removeItem('pendingInvite');
          App.handleInvite(pendingInvite);
        }
      } else if (data.banned) {

        App.closeModal('login');
        App.showBannedPage(data.banReason);
      } else {
        errorEl.textContent = data.message || 'Login failed';
      }
    } catch (e) {
      errorEl.textContent = 'Connection error. Please try again.';
    }
  },

  async logout() {
    App.showModal('logout');
  },

  async confirmLogout() {
    App.closeModal('logout');
    try {
      await fetch(App.api('auth/logout.php'));
      App.user = null;
      try { localStorage.removeItem('authHint'); } catch (e) {}
      App.updateAuthUI(false);
      document.getElementById('adminNavLink').classList.add('hidden');
      App.navigate('home');
      App.toast('Logged out successfully');
    } catch (e) {
      console.error('Logout failed:', e);
    }
  }
};
