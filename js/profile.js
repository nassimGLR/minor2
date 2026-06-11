

const Profile = {
  currentProfile: null,
  currentPlayerId: null,

  detectedTimezone: null,
  detectedCountry: null,

  autocompleteVisible: false,
  autocompleteIndex: 0,
  autocompleteMatches: [],

  bioCodeDefinitions: {
    'timezone': {
      description: 'Your timezone',
      preview: 'EST',
      handler: (timezone, country, profile) => {
        if (!timezone) return { html: '<span class="bio-code bio-code-timezone">No timezone</span>', tooltip: null };
        
        const now = new Date();
        const formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: timezone,
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        });
        const timeStr = formatter.format(now);
        
        const offset = new Intl.DateTimeFormat('en-US', {
          timeZone: timezone,
          timeZoneName: 'short'
        }).formatToParts(now).find(p => p.type === 'timeZoneName')?.value || timezone;
        
        return {
          html: `<span class="bio-code bio-code-timezone custom-tooltip" data-tooltip="${timeStr}">${offset}</span>`,
          tooltip: { title: offset, desc: timeStr }
        };
      }
    },
    
    'country': {
      description: 'Your country flag',
      preview: '🏳️',
      handler: (timezone, country) => {
        if (!country) return { html: '<span class="bio-code bio-code-country">🏳️</span>', tooltip: null };

        const countryNames = {
          'US': 'United States', 'GB': 'United Kingdom', 'CA': 'Canada', 'AU': 'Australia',
          'DE': 'Germany', 'FR': 'France', 'NL': 'Netherlands', 'BE': 'Belgium',
          'ES': 'Spain', 'IT': 'Italy', 'PT': 'Portugal', 'BR': 'Brazil',
          'MX': 'Mexico', 'JP': 'Japan', 'KR': 'South Korea', 'CN': 'China',
          'IN': 'India', 'RU': 'Russia', 'PL': 'Poland', 'SE': 'Sweden',
          'NO': 'Norway', 'DK': 'Denmark', 'FI': 'Finland', 'NZ': 'New Zealand',
          'SG': 'Singapore', 'PH': 'Philippines', 'ID': 'Indonesia', 'TH': 'Thailand',
          'VN': 'Vietnam', 'MY': 'Malaysia', 'ZA': 'South Africa', 'AR': 'Argentina',
          'CL': 'Chile', 'CO': 'Colombia', 'IE': 'Ireland', 'AT': 'Austria',
          'CH': 'Switzerland', 'CZ': 'Czech Republic', 'HU': 'Hungary', 'RO': 'Romania',
          'GR': 'Greece', 'TR': 'Turkey', 'IL': 'Israel', 'AE': 'UAE',
          'SA': 'Saudi Arabia', 'EG': 'Egypt', 'NG': 'Nigeria', 'KE': 'Kenya',
          'PK': 'Pakistan', 'BD': 'Bangladesh', 'UA': 'Ukraine', 'HR': 'Croatia',
          'RS': 'Serbia', 'SK': 'Slovakia', 'SI': 'Slovenia', 'BG': 'Bulgaria',
          'LT': 'Lithuania', 'LV': 'Latvia', 'EE': 'Estonia', 'TW': 'Taiwan', 'HK': 'Hong Kong'
        };
        
        const codeUpper = country.toUpperCase();
        const codeLower = country.toLowerCase();
        const name = countryNames[codeUpper] || country;
        
        return {
          html: `<span class="bio-code bio-code-country custom-tooltip" data-tooltip="${name}"><img src="https://flagcdn.com/w40/${codeLower}.png" alt="${name}" class="bio-flag"></span>`,
          tooltip: { title: name, desc: '' }
        };
      }
    },
    
    'time': {
      description: 'Current local time',
      preview: '12:00 PM',
      handler: (timezone, country, profile) => {
        if (!timezone) {
          return {
            html: `<span class="bio-code bio-code-time bio-code-unknown">--:--</span>`,
            tooltip: null
          };
        }
        
        const now = new Date();
        const timeStr = now.toLocaleTimeString('en-US', { 
          hour: '2-digit', 
          minute: '2-digit', 
          hour12: true,
          timeZone: timezone
        });

        const tzAbbr = new Intl.DateTimeFormat('en-US', {
          timeZone: timezone,
          timeZoneName: 'short'
        }).formatToParts(now).find(p => p.type === 'timeZoneName')?.value || timezone;
        
        return {
          html: `<span class="bio-code bio-code-time custom-tooltip" data-tooltip="${tzAbbr}">${timeStr}</span>`,
          tooltip: { title: 'Local Time', desc: tzAbbr }
        };
      }
    },
    
    'date': {
      description: 'Current date',
      preview: 'Dec 10',
      handler: (timezone, country, profile) => {
        const now = new Date();
        const dateStr = now.toLocaleDateString('en-US', { 
          month: 'short', 
          day: 'numeric',
          timeZone: timezone || undefined
        });
        const fullDate = now.toLocaleDateString('en-US', { 
          weekday: 'long',
          month: 'long', 
          day: 'numeric',
          year: 'numeric',
          timeZone: timezone || undefined
        });
        return {
          html: `<span class="bio-code bio-code-date custom-tooltip" data-tooltip="${fullDate}">${dateStr}</span>`,
          tooltip: null
        };
      }
    },
    
    'day': {
      description: 'Day of the week',
      preview: 'Monday',
      handler: (timezone, country, profile) => {
        const now = new Date();
        const dayStr = now.toLocaleDateString('en-US', { 
          weekday: 'long',
          timeZone: timezone || undefined
        });
        return {
          html: `<span class="bio-code bio-code-day">${dayStr}</span>`,
          tooltip: null
        };
      }
    },
    
    'year': {
      description: 'Current year',
      preview: '2025',
      handler: (timezone, country, profile) => {
        return {
          html: `<span class="bio-code bio-code-year">${new Date().getFullYear()}</span>`,
          tooltip: null
        };
      }
    },
    
    'greeting': {
      description: 'Time-based greeting',
      preview: 'Good morning',
      handler: (timezone, country, profile) => {
        const now = new Date();
        const hour = parseInt(now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: timezone || undefined }));
        let greeting;
        if (hour >= 5 && hour < 12) greeting = 'Good morning';
        else if (hour >= 12 && hour < 17) greeting = 'Good afternoon';
        else if (hour >= 17 && hour < 21) greeting = 'Good evening';
        else greeting = 'Good night';
        return {
          html: `<span class="bio-code bio-code-greeting">${greeting}</span>`,
          tooltip: null
        };
      }
    },
    
    'season': {
      description: 'Current season',
      preview: 'Winter',
      handler: (timezone, country, profile) => {
        const now = new Date();
        const month = now.getMonth();
        const southernHemisphere = ['AU', 'NZ', 'AR', 'CL', 'ZA', 'BR'].includes(country?.toUpperCase());
        
        let season;
        if (month >= 2 && month <= 4) season = southernHemisphere ? 'Autumn' : 'Spring';
        else if (month >= 5 && month <= 7) season = southernHemisphere ? 'Winter' : 'Summer';
        else if (month >= 8 && month <= 10) season = southernHemisphere ? 'Spring' : 'Autumn';
        else season = southernHemisphere ? 'Summer' : 'Winter';
        
        return {
          html: `<span class="bio-code bio-code-season custom-tooltip" data-tooltip="${southernHemisphere ? 'Southern Hemisphere' : 'Northern Hemisphere'}">${season}</span>`,
          tooltip: null
        };
      }
    },
    
    'wpm': {
      description: 'Your average WPM',
      preview: '-- WPM',
      handler: (timezone, country, profile) => {
        const wpm = profile?.stats?.avgWpm || profile?.avg_wpm || profile?.avgWpm || 0;
        return {
          html: `<span class="bio-code bio-code-wpm custom-tooltip" data-tooltip="Average Speed">${Math.round(wpm)} WPM</span>`,
          tooltip: null
        };
      }
    },
    
    'races': {
      description: 'Total races played',
      preview: '-- races',
      handler: (timezone, country, profile) => {
        const races = profile?.stats?.totalRaces || profile?.races_played || profile?.racesPlayed || 0;
        return {
          html: `<span class="bio-code bio-code-races custom-tooltip" data-tooltip="Races Completed">${races} races</span>`,
          tooltip: null
        };
      }
    },
    
    'wins': {
      description: 'Total wins',
      preview: '-- wins',
      handler: (timezone, country, profile) => {
        const wins = profile?.stats?.wins || profile?.races_won || profile?.racesWon || 0;
        return {
          html: `<span class="bio-code bio-code-wins custom-tooltip" data-tooltip="Races Won">${wins} wins</span>`,
          tooltip: null
        };
      }
    },
    
    'accuracy': {
      description: 'Your accuracy',
      preview: '--%',
      handler: (timezone, country, profile) => {
        const acc = profile?.stats?.accuracy || profile?.accuracy || 0;
        return {
          html: `<span class="bio-code bio-code-accuracy custom-tooltip" data-tooltip="Average Accuracy">${Number(acc).toFixed(1)}%</span>`,
          tooltip: null
        };
      }
    },
    
    'streak': {
      description: 'Current streak',
      preview: '-- day streak',
      handler: (timezone, country, profile) => {
        const streak = profile?.stats?.currentStreak || profile?.current_streak || profile?.currentStreak || 0;
        const label = streak === 1 ? 'day' : 'days';
        return {
          html: `<span class="bio-code bio-code-streak custom-tooltip" data-tooltip="Current Streak">${streak} ${label}</span>`,
          tooltip: null
        };
      }
    },
    
    'joined': {
      description: 'Member since date',
      preview: 'Since 2025',
      handler: (timezone, country, profile) => {
        const created = profile?.created_at || profile?.createdAt;
        if (!created) return { html: '<span class="bio-code bio-code-joined">New member</span>', tooltip: null };
        
        const date = new Date(created);
        const monthYear = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        const fullDate = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
        
        return {
          html: `<span class="bio-code bio-code-joined custom-tooltip" data-tooltip="Joined ${fullDate}">Since ${monthYear}</span>`,
          tooltip: null
        };
      }
    },
    
    'best': {
      description: 'Best WPM record',
      preview: '-- best',
      handler: (timezone, country, profile) => {
        const best = profile?.stats?.bestWpm || profile?.best_wpm || profile?.bestWpm || 0;
        return {
          html: `<span class="bio-code bio-code-best custom-tooltip" data-tooltip="Personal Best">${Math.round(best)} best</span>`,
          tooltip: null
        };
      }
    },
    
    'winrate': {
      description: 'Win percentage',
      preview: '--%',
      handler: (timezone, country, profile) => {
        const rate = profile?.stats?.winRate || profile?.winRate || 0;
        return {
          html: `<span class="bio-code bio-code-winrate custom-tooltip" data-tooltip="Win Rate">${Number(rate).toFixed(0)}% wins</span>`,
          tooltip: null
        };
      }
    },
    
    'dice': {
      description: 'Roll a dice (click to reroll)',
      preview: '🎲 6',
      handler: (timezone, country, profile) => {
        const num = Math.floor(Math.random() * 6) + 1;
        return {
          html: `<span class="bio-code bio-code-dice bio-code-clickable custom-tooltip" data-tooltip="Click to roll!" data-dice="${num}" onclick="Profile.rollDice(this)">🎲 ${num}</span>`,
          tooltip: null
        };
      }
    },
    
    'quote': {
      description: 'Random typing quote',
      preview: '"..."',
      handler: (timezone, country, profile) => {
        const quotes = [
          'Practice makes perfect',
          'Speed comes with time',
          'Accuracy before speed',
          'Keep typing!',
          'Every keystroke counts',
          'Focus and flow',
          'Fingers on home row',
          'Type with purpose',
          'Rhythm is key',
          'Stay consistent'
        ];
        const quote = quotes[Math.floor(Math.random() * quotes.length)];
        return {
          html: `<span class="bio-code bio-code-quote bio-code-clickable custom-tooltip" data-tooltip="Click for new quote" onclick="Profile.newQuote(this)">"${quote}"</span>`,
          tooltip: null
        };
      }
    },
    
    'level': {
      description: 'Your typing level',
      preview: 'Lv. --',
      handler: (timezone, country, profile) => {
        const races = profile?.stats?.totalRaces || profile?.races_played || profile?.racesPlayed || 0;
        const wpm = profile?.stats?.avgWpm || profile?.avg_wpm || profile?.avgWpm || 0;
        const level = Math.floor((races / 10) + (wpm / 20));
        
        let title;
        if (level < 5) title = 'Beginner';
        else if (level < 15) title = 'Novice';
        else if (level < 30) title = 'Intermediate';
        else if (level < 50) title = 'Advanced';
        else if (level < 75) title = 'Expert';
        else if (level < 100) title = 'Master';
        else title = 'Legend';
        
        return {
          html: `<span class="bio-code bio-code-level custom-tooltip" data-tooltip="${title}">Lv. ${level}</span>`,
          tooltip: null
        };
      }
    },
    
    'rank': {
      description: 'Your rank title',
      preview: 'Beginner',
      handler: (timezone, country, profile) => {
        const wpm = profile?.stats?.avgWpm || profile?.avg_wpm || profile?.avgWpm || 0;
        
        let rank;
        if (wpm < 20) { rank = 'Beginner'; }
        else if (wpm < 40) { rank = 'Novice'; }
        else if (wpm < 60) { rank = 'Intermediate'; }
        else if (wpm < 80) { rank = 'Advanced'; }
        else if (wpm < 100) { rank = 'Expert'; }
        else if (wpm < 120) { rank = 'Master'; }
        else { rank = 'Legend'; }
        
        return {
          html: `<span class="bio-code bio-code-rank custom-tooltip" data-tooltip="${Math.round(wpm)} WPM">${rank}</span>`,
          tooltip: null
        };
      }
    },
    
    'progress': {
      description: 'Progress to next level',
      preview: '▓▓▓░░',
      handler: (timezone, country, profile) => {
        const races = profile?.stats?.totalRaces || profile?.races_played || profile?.racesPlayed || 0;
        const wpm = profile?.stats?.avgWpm || profile?.avg_wpm || profile?.avgWpm || 0;
        const level = Math.floor((races / 10) + (wpm / 20));
        const nextLevel = level + 1;
        const currentProgress = ((races / 10) + (wpm / 20)) % 1;
        const filled = Math.floor(currentProgress * 5);
        const bar = '▓'.repeat(filled) + '░'.repeat(5 - filled);
        
        return {
          html: `<span class="bio-code bio-code-progress custom-tooltip" data-tooltip="Progress to Lv. ${nextLevel}">${bar}</span>`,
          tooltip: null
        };
      }
    },
    
    'online': {
      description: 'Online status indicator',
      preview: '● Online',
      handler: (timezone, country, profile) => {
        return {
          html: `<span class="bio-code bio-code-online">● Online</span>`,
          tooltip: null
        };
      }
    },
    
    'typing': {
      description: 'Typing indicator',
      preview: 'typing...',
      handler: (timezone, country, profile) => {
        return {
          html: `<span class="bio-code bio-code-typing">typing<span class="typing-dots">...</span></span>`,
          tooltip: null
        };
      }
    },
    
    'countdown': {
      description: 'Days until end of year',
      preview: '-- days left',
      handler: (timezone, country, profile) => {
        const now = new Date();
        const endOfYear = new Date(now.getFullYear(), 11, 31);
        const diff = Math.ceil((endOfYear - now) / (1000 * 60 * 60 * 24));
        return {
          html: `<span class="bio-code bio-code-countdown custom-tooltip" data-tooltip="Until ${now.getFullYear() + 1}">${diff} days left in ${now.getFullYear()}</span>`,
          tooltip: null
        };
      }
    },
    
    'mood': {
      description: 'Random mood (click to change)',
      preview: 'Feeling...',
      handler: (timezone, country, profile) => {
        const moods = ['Focused', 'Energized', 'Chill', 'Determined', 'Inspired', 'Ready', 'Motivated', 'Zen'];
        const mood = moods[Math.floor(Math.random() * moods.length)];
        return {
          html: `<span class="bio-code bio-code-mood bio-code-clickable custom-tooltip" data-tooltip="Click to change" onclick="Profile.newMood(this)">Feeling ${mood}</span>`,
          tooltip: null
        };
      }
    },
    
    'random': {
      description: 'Random number 1-100',
      preview: '#--',
      handler: (timezone, country, profile) => {
        const num = Math.floor(Math.random() * 100) + 1;
        return {
          html: `<span class="bio-code bio-code-random bio-code-clickable custom-tooltip" data-tooltip="Click to regenerate" onclick="Profile.newRandom(this)">#${num}</span>`,
          tooltip: null
        };
      }
    }

  },

  rollDice(element) {
    element.classList.add('bio-code-rolling');
    element.setAttribute('data-tooltip', 'Rolling...');
    
    let rolls = 0;
    const maxRolls = 10;
    const interval = setInterval(() => {
      const randomNum = Math.floor(Math.random() * 6) + 1;
      element.textContent = `🎲 ${randomNum}`;
      rolls++;
      
      if (rolls >= maxRolls) {
        clearInterval(interval);
        const finalNum = Math.floor(Math.random() * 6) + 1;
        element.textContent = `🎲 ${finalNum}`;
        element.setAttribute('data-dice', finalNum);
        element.setAttribute('data-tooltip', `Rolled ${finalNum}! Click again`);
        element.classList.remove('bio-code-rolling');
      }
    }, 80);
  },

  newQuote(element) {
    const quotes = [
      'Practice makes perfect',
      'Speed comes with time',
      'Accuracy before speed',
      'Keep typing!',
      'Every keystroke counts',
      'Focus and flow',
      'Fingers on home row',
      'Type with purpose',
      'Rhythm is key',
      'Stay consistent',
      'Mind the keys',
      'Flow state activated',
      'Type smarter',
      'Precision matters',
      'Build muscle memory'
    ];
    
    element.classList.add('bio-code-fading');
    
    setTimeout(() => {
      const quote = quotes[Math.floor(Math.random() * quotes.length)];
      element.textContent = `"${quote}"`;
      element.classList.remove('bio-code-fading');
    }, 150);
  },

  newMood(element) {
    const moods = ['Focused', 'Energized', 'Chill', 'Determined', 'Inspired', 'Ready', 'Motivated', 'Zen', 'Fired up', 'Relaxed'];
    
    element.classList.add('bio-code-fading');
    
    setTimeout(() => {
      const mood = moods[Math.floor(Math.random() * moods.length)];
      element.textContent = `Feeling ${mood}`;
      element.classList.remove('bio-code-fading');
    }, 150);
  },

  newRandom(element) {
    element.classList.add('bio-code-fading');
    
    setTimeout(() => {
      const num = Math.floor(Math.random() * 100) + 1;
      element.textContent = `#${num}`;
      element.classList.remove('bio-code-fading');
    }, 100);
  },

  get bioSpecialCodes() {
    const codes = {};
    for (const [key, def] of Object.entries(this.bioCodeDefinitions)) {
      codes[key] = def.handler;
    }
    return codes;
  },

  parseBioSpecialCodes(bio, timezone, country, profile = null) {
    if (!bio) return '';

    let safeBio = bio.replace(/</g, '&lt;').replace(/>/g, '&gt;');

    safeBio = safeBio.replace(/:([a-zA-Z0-9_]+):/g, (match, code) => {
      const def = this.bioCodeDefinitions[code.toLowerCase()];
      if (def) {
        const result = def.handler(timezone, country, profile);
        return result.html;
      }
      return match; // Return original if no handler found
    });

    safeBio = safeBio.replace(/\n/g, '<br>');
    
    return safeBio;
  },

  async detectLocation() {

    this.detectedTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    this.detectedCountry = this.getCountryFromTimezone(this.detectedTimezone);

    if (!this.detectedCountry) {
      try {
        const res = await fetch('https://ipapi.co/json/', { timeout: 3000 });
        if (res.ok) {
          const data = await res.json();
          this.detectedCountry = data.country_code;
        }
      } catch (e) {

      }
    }
  },
  
  getCountryFromTimezone(tz) {

    const tzToCountry = {
      'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 
      'America/Los_Angeles': 'US', 'America/Anchorage': 'US', 'Pacific/Honolulu': 'US',
      'America/Toronto': 'CA', 'America/Vancouver': 'CA',
      'Europe/London': 'GB', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE',
      'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Madrid': 'ES',
      'Europe/Rome': 'IT', 'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT',
      'Europe/Warsaw': 'PL', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO',
      'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Athens': 'GR',
      'Europe/Moscow': 'RU', 'Europe/Istanbul': 'TR', 'Europe/Dublin': 'IE',
      'Europe/Lisbon': 'PT', 'Europe/Prague': 'CZ', 'Europe/Budapest': 'HU',
      'Europe/Bucharest': 'RO', 'Europe/Kiev': 'UA', 'Europe/Zagreb': 'HR',
      'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN',
      'Asia/Hong_Kong': 'HK', 'Asia/Singapore': 'SG', 'Asia/Bangkok': 'TH',
      'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH', 'Asia/Kolkata': 'IN',
      'Asia/Dubai': 'AE', 'Asia/Jerusalem': 'IL', 'Asia/Riyadh': 'SA',
      'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Perth': 'AU',
      'Pacific/Auckland': 'NZ', 'America/Mexico_City': 'MX', 'America/Sao_Paulo': 'BR',
      'America/Argentina/Buenos_Aires': 'AR', 'America/Santiago': 'CL', 'America/Bogota': 'CO',
      'Africa/Johannesburg': 'ZA', 'Africa/Cairo': 'EG', 'Africa/Lagos': 'NG',
      'Africa/Nairobi': 'KE', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD',
      'Asia/Taipei': 'TW', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Kuala_Lumpur': 'MY'
    };
    return tzToCountry[tz] || null;
  },

  handleBioInput(event) {
    const textarea = event.target;
    const value = textarea.value;
    const cursorPos = textarea.selectionStart;

    const textBeforeCursor = value.substring(0, cursorPos);

    const completedCodeMatch = textBeforeCursor.match(/:([a-zA-Z0-9_]+):$/);
    if (completedCodeMatch) {
      this.hideAutocomplete();
      this.updatePreview();
      return;
    }

    const colonMatch = textBeforeCursor.match(/:([a-zA-Z0-9_]*)$/);
    
    if (colonMatch) {
      const partial = colonMatch[1].toLowerCase();
      this.showAutocomplete(textarea, partial);
    } else {
      this.hideAutocomplete();
    }

    this.updatePreview();
  },
  
  handleBioKeydown(event) {
    if (!this.autocompleteVisible) return;
    
    const dropdown = document.getElementById('bioAutocomplete');
    
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.autocompleteIndex = Math.min(this.autocompleteIndex + 1, this.autocompleteMatches.length - 1);
        this.renderAutocomplete();
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.autocompleteIndex = Math.max(this.autocompleteIndex - 1, 0);
        this.renderAutocomplete();
        break;
      case 'Enter':
      case 'Tab':
        if (this.autocompleteMatches.length > 0) {
          event.preventDefault();
          this.selectAutocomplete(this.autocompleteMatches[this.autocompleteIndex]);
        }
        break;
      case 'Escape':
        this.hideAutocomplete();
        break;
    }
  },
  
  showAutocomplete(textarea, partial) {
    const codes = Object.keys(this.bioCodeDefinitions);
    this.autocompleteMatches = codes.filter(code => 
      code.toLowerCase().startsWith(partial)
    );
    
    if (this.autocompleteMatches.length === 0) {
      this.hideAutocomplete();
      return;
    }
    
    this.autocompleteIndex = 0;
    this.autocompleteVisible = true;

    const dropdown = document.getElementById('bioAutocomplete');
    const rect = textarea.getBoundingClientRect();
    const wrapper = textarea.closest('.bio-input-wrapper');
    const wrapperRect = wrapper.getBoundingClientRect();
    
    dropdown.style.top = `${textarea.offsetTop + textarea.offsetHeight + 4}px`;
    dropdown.style.left = `${textarea.offsetLeft}px`;
    dropdown.classList.remove('hidden');
    
    this.renderAutocomplete();
  },
  
  renderAutocomplete() {
    const dropdown = document.getElementById('bioAutocomplete');
    dropdown.innerHTML = this.autocompleteMatches.map((code, i) => {
      const def = this.bioCodeDefinitions[code];
      return `
        <div class="bio-autocomplete-item ${i === this.autocompleteIndex ? 'selected' : ''}" 
             onclick="Profile.selectAutocomplete('${code}')">
          <span class="code-preview">${def.preview}</span>
          <div>
            <span class="code-name">:${code}:</span>
            <span class="code-desc">${def.description}</span>
          </div>
        </div>
      `;
    }).join('');
  },
  
  selectAutocomplete(code) {
    const textarea = document.getElementById('editBio');
    const value = textarea.value;
    const cursorPos = textarea.selectionStart;

    const textBeforeCursor = value.substring(0, cursorPos);
    const colonMatch = textBeforeCursor.match(/:([a-zA-Z0-9_]*)$/);
    
    if (colonMatch) {
      const startPos = cursorPos - colonMatch[0].length;
      const newValue = value.substring(0, startPos) + `:${code}:` + value.substring(cursorPos);
      textarea.value = newValue;

      const newCursorPos = startPos + code.length + 2;
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    }
    
    this.hideAutocomplete();
    this.updatePreview();
    textarea.focus();
  },
  
  hideAutocomplete() {
    this.autocompleteVisible = false;
    const dropdown = document.getElementById('bioAutocomplete');
    if (dropdown) dropdown.classList.add('hidden');
  },

  goToOwn() {
    if (App.user) {
      App.navigate(`profile/${App.user.username}`);
    } else {
      App.toast('Please login to view your profile', 'error');
    }
  },

  async loadByUsername(username) {
    try {
      const res = await fetch(App.api(`profile/get.php?username=${encodeURIComponent(username)}`));
      const data = await res.json();
      
      if (data.success) {
        this.currentProfile = data.profile;
        this.currentPlayerId = data.profile.playerId;
        App.showView('profile');
        this.render(data, 'profileContent');
      } else {

        App.show404(`User "${username}" not found`);
      }
    } catch (e) {
      App.show404('Failed to load profile');
    }
  },

  getProfilePicUrl(url) {
    if (!url) return null;
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
      return url;
    }
    return `${App.baseUrl}/${url}`.replace(/\/+/g, '/').replace(':/', '://');
  },

  render(data, containerId) {
    const profile = data.profile;
    const isSelf = data.isSelf;
    const container = document.getElementById(containerId);
    
    const profilePicUrl = this.getProfilePicUrl(profile.profilePicture);
    const bannerUrl = this.getProfilePicUrl(profile.profileBanner);
    const primaryColor = profile.primaryColor || '#1a1a2e';
    const accentColor = profile.accentColor || '#1a1a1a';

    const textColor = this.getContrastColor(primaryColor);
    const textColorSecondary = textColor === '#ffffff' ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.6)';
    const textColorTertiary = textColor === '#ffffff' ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.4)';
    const dividerColor = textColor === '#ffffff' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';
    const bgTertiary = textColor === '#ffffff' ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.3)';

    let avatarHtml;
    if (profilePicUrl) {
      avatarHtml = `<img src="${profilePicUrl}" alt="" class="profile-avatar-img">`;
    } else {
      avatarHtml = `<span class="avatar-letter" style="color: ${textColor}">${(profile.displayName || profile.username).charAt(0).toUpperCase()}</span>`;
    }

    const adminBadge = (profile.isAdmin && profile.showAdminBadge !== false)
      ? `<span class="admin-badge custom-tooltip" data-tooltip="Administrator">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
        </span>` 
      : '';

    const userBadges = profile.badges && profile.badges.length > 0
      ? profile.badges.map(b => {
          if (b.type === 'image') {
            return `<span class="custom-tooltip" data-tooltip="${b.name}"><img class="badge-img" src="${App.baseUrl}/${b.icon}" alt="${b.name}"></span>`;
          }

          return `<span class="badge-svg custom-tooltip" data-tooltip="${b.name}" style="color: ${b.color}">${b.icon}</span>`;
        }).join('')
      : '';

    let actionButtons = '';
    if (isSelf) {
      actionButtons = `<button class="btn btn-profile-action" onclick="Profile.showEditModal()">Edit Profile</button>`;
    } else if (App.user) {
      if (data.friendshipStatus === 'accepted') {
        actionButtons = `
          <button class="btn btn-profile-action" onclick="Profile.challengeFriend(${profile.playerId})">⚔️ Challenge</button>
          <button class="btn btn-profile-action btn-danger" onclick="Profile.unfriend(${profile.playerId})">Unfriend</button>
        `;
      } else if (data.friendshipStatus === 'pending_sent') {
        actionButtons = `<button class="btn btn-profile-action" disabled>Request Sent</button>`;
      } else if (data.friendshipStatus === 'pending_received') {
        actionButtons = `
          <button class="btn btn-profile-action btn-accept" onclick="Profile.acceptFriend(${profile.playerId})">Accept</button>
          <button class="btn btn-profile-action" onclick="Profile.unfriend(${profile.playerId})">Decline</button>
        `;
      } else {
        actionButtons = `<button class="btn btn-profile-action btn-accept" onclick="Profile.addFriend(${profile.playerId})">Add Friend</button>`;
      }
    }

    let usernameLineParts = [profile.username];
    if (profile.pronouns) {
      usernameLineParts.push(profile.pronouns);
    }
    const usernameLine = usernameLineParts.join(' <span class="dot-separator">•</span> ');

    container.innerHTML = `
      <div class="discord-profile">
        <!-- Vivid gradient border -->
        <div class="profile-card-border" style="
          --primary-color: ${primaryColor}; 
          --accent-color: ${accentColor};
        ">
          <!-- Main Card - Softer gradient fills entire background -->
          <div class="profile-card-full" style="
            --primary-color: ${primaryColor}; 
            --accent-color: ${accentColor};
            --text-color: ${textColor};
            --text-secondary: ${textColorSecondary};
            --text-tertiary: ${textColorTertiary};
            --divider-color: ${dividerColor};
            --bg-tertiary: ${bgTertiary};
          ">
            
            <!-- Banner Area (overlays on gradient if image exists) -->
            <div class="profile-banner-area" ${bannerUrl ? `style="background-image: url(${bannerUrl})"` : ''}></div>
            
            <!-- Avatar with cutout showing background gradient -->
            <div class="profile-avatar-container">
              <div class="avatar-cutout-wrapper">
                <div class="profile-avatar-large">
                  ${avatarHtml}
                </div>
              </div>
              <div class="profile-actions">
                ${actionButtons}
              </div>
            </div>
            
            <!-- User Info -->
            <div class="profile-info-section">
              <div class="profile-names">
                <h1 class="display-name">
                  ${profile.displayName || profile.username}
                  <span class="name-badges">${adminBadge}${userBadges}</span>
                </h1>
                <div class="username-row">
                  <span class="username-tag">${usernameLine}</span>
                </div>
              </div>
              
              ${profile.statusMessage ? `
                <div class="status-message">
                  <span class="status-emoji">💭</span> ${profile.statusMessage}
                </div>
              ` : ''}
              
              <div class="profile-divider"></div>
              
              ${profile.bio ? `
                <div class="profile-section-mini">
                  <h3>ABOUT ME</h3>
                  <p>${this.parseBioSpecialCodes(profile.bio, 
                    profile.timezone || (isSelf ? Intl.DateTimeFormat().resolvedOptions().timeZone : null), 
                    profile.country || (isSelf ? this.getCountryFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone) : null),
                    profile
                  )}</p>
                </div>
              ` : ''}
              
              <div class="profile-section-mini">
                <h3>MEMBER SINCE</h3>
                <p>${this.formatJoinDate(profile.createdAt)}</p>
              </div>
              
              <div class="profile-divider"></div>
              
              <div class="profile-meta-row">
                <span class="meta-item clickable" onclick="Profile.showFriendsList(${profile.playerId}, '${profile.username}')">
                  <strong>${profile.friendCount}</strong> Friends
                </span>
                <span class="meta-item">
                  <strong>${profile.stats.totalRaces}</strong> Races
                </span>
                <span class="meta-item">
                  <strong>${profile.stats.wins}</strong> Wins
                </span>
              </div>
            </div>
          </div>
        </div>
        
        <!-- Profile Tabs -->
        <div class="profile-tabs">
          <button class="profile-tab active" data-tab="about" onclick="Profile.switchTab('about')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="16" x2="12" y2="12"/>
              <line x1="12" y1="8" x2="12.01" y2="8"/>
            </svg>
            About
          </button>
          <button class="profile-tab" data-tab="activity" onclick="Profile.switchTab('activity')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="22,12 18,12 15,21 9,3 6,12 2,12"/>
            </svg>
            Activity
          </button>
          <button class="profile-tab" data-tab="comments" onclick="Profile.switchTab('comments')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
            Comments
          </button>
        </div>
        
        <!-- Tab: About -->
        <div class="profile-tab-content" id="tab-about">
          <!-- Stats Grid -->
          <div class="stats-grid">
            <div class="stat-card">
              <span class="stat-value">${profile.stats.bestWpm}</span>
              <span class="stat-label">Best WPM</span>
            </div>
            <div class="stat-card">
              <span class="stat-value">${profile.stats.avgWpm}</span>
              <span class="stat-label">Avg WPM</span>
            </div>
            <div class="stat-card">
              <span class="stat-value">${profile.stats.winRate}%</span>
              <span class="stat-label">Win Rate</span>
            </div>
            <div class="stat-card">
              <span class="stat-value">${profile.stats.bestStreak}</span>
              <span class="stat-label">Best Streak</span>
            </div>
          </div>
          
          ${profile.achievements && profile.achievements.length > 0 ? `
            <div class="profile-section-card">
              <div class="achievements-header">
                <h3>Achievements</h3>
                <div class="achievements-progress">
                  <span>${profile.achievements.length}/25</span>
                  <div class="achievements-progress-bar">
                    <div class="achievements-progress-fill" style="width: ${Math.min(100, (profile.achievements.length / 25) * 100)}%"></div>
                  </div>
                </div>
              </div>
              <div class="achievements-mini-grid">
                ${profile.achievements.map(a => `
                  <div class="achievement-mini ${Profile.getAchievementCategory(a.id)}" onclick="Profile.showAchievementModal('${a.id}', '${a.name.replace(/'/g, "\\'")}', '${a.description.replace(/'/g, "\\'")}')">
                    <div class="achievement-icon">${Profile.getAchievementIcon(a.id)}</div>
                    <span class="achievement-name">${Profile.getShortAchievementName(a.name)}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
        
        <!-- Tab: Activity -->
        <div class="profile-tab-content hidden" id="tab-activity">
          <div class="profile-section-card">
            <h3>Recent Matches</h3>
            <div class="matches-list">
              ${profile.recentMatches && profile.recentMatches.length > 0 
                ? profile.recentMatches.map(m => `
                    <div class="match-item ${m.was_eliminated ? 'eliminated' : ''}">
                      <span class="match-place ${this.getPlaceClass(m.placement, m.was_eliminated)}">${m.was_eliminated ? 'OUT' : this.getPlacementShort(m.placement)}</span>
                      <span class="match-mode-tag">${m.game_mode === 'squidgame' ? '🦑' : '🏁'}</span>
                      <span class="match-wpm">${m.wpm} WPM</span>
                      <span class="match-acc">${m.accuracy}%</span>
                      <span class="match-time">${App.formatDate(m.created_at)}</span>
                    </div>
                  `).join('')
                : '<p class="empty-text">No matches yet</p>'
              }
            </div>
          </div>
        </div>
        
        <!-- Tab: Comments -->
        <div class="profile-tab-content hidden" id="tab-comments">
          <div class="profile-section-card">
            <h3>Comments</h3>
            ${App.user ? `
              <div class="reply-indicator hidden" id="replyIndicator"></div>
              <div class="comment-input-row">
                <textarea id="commentInput" placeholder="Write a comment..." maxlength="500"></textarea>
                <button class="btn btn-primary" onclick="Profile.postComment(${profile.playerId})" title="Post">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 2L11 13M22 2L15 22L11 13M22 2L2 9L11 13"/>
                  </svg>
                </button>
              </div>
            ` : ''}
            <div class="comments-list" id="commentsContainer">
              ${this.renderComments(profile.comments || [], isSelf, profile.id)}
            </div>
          </div>
        </div>
      </div>
    `;
  },

  switchTab(tabId) {

    document.querySelectorAll('.profile-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.tab === tabId);
    });

    document.querySelectorAll('.profile-tab-content').forEach(content => {
      content.classList.toggle('hidden', content.id !== `tab-${tabId}`);
    });
  },

  getContrastColor(hexColor) {

    const hex = hexColor.replace('#', '');

    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);

    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    return luminance > 0.5 ? '#000000' : '#ffffff';
  },

  renderBadgeButtons(playerId, existingBadges) {
    const badges = [
      { id: 'verified', icon: '✓', name: 'Verified' },
      { id: 'og', icon: '⭐', name: 'OG' },
      { id: 'supporter', icon: '❤️', name: 'Supporter' },
      { id: 'champion', icon: '🏆', name: 'Champion' },
      { id: 'vip', icon: '💎', name: 'VIP' },
      { id: 'developer', icon: '🛠️', name: 'Developer' },
      { id: 'moderator', icon: '🛡️', name: 'Moderator' },
      { id: 'bug_hunter', icon: '🐛', name: 'Bug Hunter' },
      { id: 'legend', icon: '👑', name: 'Legend' },
      { id: 'streamer', icon: '📺', name: 'Streamer' }
    ];
    
    const existingIds = existingBadges.map(b => b.id);
    
    return badges.map(b => {
      const hasBadge = existingIds.includes(b.id);
      return `
        <button class="badge-btn ${hasBadge ? 'active' : ''}" 
                onclick="Profile.toggleBadge(${playerId}, '${b.id}', ${hasBadge})"
                title="${hasBadge ? 'Remove' : 'Award'} ${b.name}">
          ${b.icon}
        </button>
      `;
    }).join('');
  },

  async toggleBadge(playerId, badgeId, hasBadge) {
    const action = hasBadge ? 'revoke' : 'award';
    try {
      const res = await fetch(App.api(`badges.php?action=${action}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, badgeId })
      });
      const data = await res.json();
      
      if (data.success) {
        App.toast(data.message, 'success');
        this.loadByUsername(this.currentProfile.username);
      } else {
        App.toast(data.message || 'Failed', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  getPlaceClass(placement, eliminated) {
    if (eliminated) return 'out';
    if (placement === 1) return 'first';
    if (placement === 2) return 'second';
    if (placement === 3) return 'third';
    return '';
  },

  commentsPage: 1,
  commentsPerPage: 5,
  allComments: [],
  isSelfProfile: false,
  currentProfileUserId: null,

  renderComments(comments, isSelf, profileUserId) {

    this.allComments = comments || [];
    this.isSelfProfile = isSelf;
    this.currentProfileUserId = profileUserId;
    this.commentsPage = 1;
    
    return this.renderCommentsPage();
  },

  renderCommentsPage() {
    if (!this.allComments || this.allComments.length === 0) {
      return '<p class="empty-text">No comments yet</p>';
    }
    
    // Separate parent comments and replies
    const parentComments = this.allComments.filter(c => !c.replyToId);
    const replies = this.allComments.filter(c => c.replyToId);
    
    // Group replies by parent ID
    const repliesByParent = {};
    replies.forEach(r => {
      if (!repliesByParent[r.replyToId]) {
        repliesByParent[r.replyToId] = [];
      }
      repliesByParent[r.replyToId].push(r);
    });
    
    // Sort replies chronologically (oldest first so conversation flows)
    Object.values(repliesByParent).forEach(arr => {
      arr.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    });
    
    // Sort parent comments newest first
    parentComments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    // Paginate parent comments only
    const totalPages = Math.ceil(parentComments.length / this.commentsPerPage);
    const start = (this.commentsPage - 1) * this.commentsPerPage;
    const end = start + this.commentsPerPage;
    const pageParents = parentComments.slice(start, end);
    
    // Render parent comments with their replies nested underneath
    const commentsHtml = pageParents.map(c => {
      const parentHtml = this.renderSingleComment(c, false);
      const childReplies = repliesByParent[c.id] || [];
      const repliesHtml = childReplies.map(r => this.renderSingleComment(r, true)).join('');
      return parentHtml + repliesHtml;
    }).join('');

    let paginationHtml = '';
    if (totalPages > 1) {
      paginationHtml = `
        <div class="comments-pagination">
          <button class="btn btn-ghost btn-sm" onclick="Profile.prevCommentsPage()" ${this.commentsPage === 1 ? 'disabled' : ''}>← Prev</button>
          <span class="pagination-info">${this.commentsPage} / ${totalPages}</span>
          <button class="btn btn-ghost btn-sm" onclick="Profile.nextCommentsPage()" ${this.commentsPage === totalPages ? 'disabled' : ''}>Next →</button>
        </div>
      `;
    }
    
    return commentsHtml + paginationHtml;
  },

  renderSingleComment(c, isReply) {
    const picUrl = this.getProfilePicUrl(c.commenter.profilePicture);
    const avatar = picUrl 
      ? `<img src="${picUrl}" alt="${c.commenter.username}">`
      : `<span class="avatar-letter-sm">${(c.commenter.displayName || c.commenter.username).charAt(0).toUpperCase()}</span>`;
    
    const canDelete = App.user && (this.isSelfProfile || App.user.playerId === c.commenter.playerId || App.user.isAdmin);
    const canReply = App.user;
    
    const replyIndicator = c.replyToUsername 
      ? `<span class="comment-reply-to">@${c.replyToUsername}</span>` 
      : '';
    
    return `
      <div class="comment-item ${isReply ? 'is-reply' : ''}">
        <div class="comment-avatar" onclick="App.navigate('profile/${c.commenter.username}')">${avatar}</div>
        <div class="comment-content">
          <div class="comment-header">
            <span class="comment-author" onclick="App.navigate('profile/${c.commenter.username}')">${c.commenter.displayName || c.commenter.username}</span>
            ${replyIndicator}
            <span class="comment-date">${App.formatDate(c.createdAt)}</span>
            ${canDelete ? `<button class="comment-delete" onclick="Profile.deleteComment(${c.id}, ${this.currentProfileUserId})">×</button>` : ''}
          </div>
          <p class="comment-text">${c.content}</p>
          ${canReply ? `<button class="comment-reply-btn" onclick="Profile.setReplyTo(${c.id}, '${c.commenter.username}')">Reply</button>` : ''}
        </div>
      </div>
    `;
  },

  replyToId: null,
  replyToUsername: null,

  setReplyTo(commentId, username) {
    this.replyToId = commentId;
    this.replyToUsername = username;
    
    const input = document.getElementById('commentInput');
    const replyIndicator = document.getElementById('replyIndicator');
    
    if (input) {
      input.focus();
      input.placeholder = `Replying to @${username}...`;
    }
    
    if (replyIndicator) {
      replyIndicator.innerHTML = `
        <span>Replying to <strong>@${username}</strong></span>
        <button onclick="Profile.cancelReply()">×</button>
      `;
      replyIndicator.classList.remove('hidden');
    }
  },

  cancelReply() {
    this.replyToId = null;
    this.replyToUsername = null;
    
    const input = document.getElementById('commentInput');
    const replyIndicator = document.getElementById('replyIndicator');
    
    if (input) {
      input.placeholder = 'Write a comment...';
    }
    
    if (replyIndicator) {
      replyIndicator.classList.add('hidden');
    }
  },

  prevCommentsPage() {
    if (this.commentsPage > 1) {
      this.commentsPage--;
      document.getElementById('commentsContainer').innerHTML = this.renderCommentsPage();
    }
  },

  nextCommentsPage() {
    const totalPages = Math.ceil(this.allComments.length / this.commentsPerPage);
    if (this.commentsPage < totalPages) {
      this.commentsPage++;
      document.getElementById('commentsContainer').innerHTML = this.renderCommentsPage();
    }
  },

  formatJoinDate(dateStr) {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  },

  getPlacementShort(p) {
    if (!p) return '-';
    const s = ['th', 'st', 'nd', 'rd'];
    const v = p % 100;
    return p + (s[(v - 20) % 10] || s[v] || s[0]);
  },

  async addFriend(playerId) {
    try {
      const res = await fetch(App.api('social/friends.php?action=add'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
      });
      const data = await res.json();
      
      if (data.success) {
        App.toast('Friend request sent!', 'success');
        this.loadByUsername(this.currentProfile.username);
      } else {
        App.toast(data.message || 'Failed', 'error');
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
        this.loadByUsername(this.currentProfile.username);
      } else {
        App.toast(data.message || 'Failed', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  async unfriend(playerId) {
    try {
      const res = await fetch(App.api('social/friends.php?action=remove'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
      });
      const data = await res.json();
      
      if (data.success) {
        App.toast('Removed', 'success');
        this.loadByUsername(this.currentProfile.username);
      } else {
        App.toast(data.message || 'Failed', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  async challengeFriend(playerId) {
    try {
      const res = await fetch(App.api('challenges.php?action=send'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, gameMode: 'classic' })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.toast(data.message, 'success');
        App.hasPendingChallenges = true; // Start fast polling for challenge updates
        App.checkNotifications();
      } else {
        App.toast(data.message || 'Failed to send challenge', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  async showFriendsList(playerId, username) {
    try {
      const res = await fetch(App.api(`social/friends.php?action=list-user&playerId=${playerId}`));
      const data = await res.json();
      
      if (data.success) {
        const container = document.getElementById('friendsListContent');
        document.getElementById('friendsListTitle').textContent = `${username}'s Friends`;
        
        if (data.friends.length === 0) {
          container.innerHTML = '<p class="empty-text">No friends yet</p>';
        } else {
          container.innerHTML = data.friends.map(f => {
            const picUrl = this.getProfilePicUrl(f.profile_picture);
            const avatar = picUrl 
              ? `<img src="${picUrl}" alt="${f.username}">`
              : `<span class="avatar-letter-sm">${f.username.charAt(0).toUpperCase()}</span>`;
            
            return `
              <div class="friend-item" onclick="App.closeModal('friendsList'); App.navigate('profile/${f.username}')">
                <div class="friend-avatar">${avatar}</div>
                <div class="friend-info">
                  <span class="friend-name">${f.username}</span>
                  <span class="friend-stat">${f.best_wpm} WPM best</span>
                </div>
                <span class="friend-status ${f.is_online ? 'online' : ''}"></span>
              </div>
            `;
          }).join('');
        }
        
        App.showModal('friendsList');
      }
    } catch (e) {
      App.toast('Failed to load friends', 'error');
    }
  },

  async showEditModal() {
    if (!App.user) return;

    if (!this.detectedTimezone) {
      await this.detectLocation();
    }

    this.previewData = {
      displayName: this.currentProfile?.displayName || App.user.username,
      pronouns: this.currentProfile?.pronouns || '',
      statusMessage: this.currentProfile?.statusMessage || '',
      bio: this.currentProfile?.bio || '',
      primaryColor: this.currentProfile?.primaryColor || '#1a1a2e',
      accentColor: this.currentProfile?.accentColor || '#1a1a1a',
      profilePicture: this.currentProfile?.profilePicture || null,
      profileBanner: this.currentProfile?.profileBanner || null,
      badges: this.currentProfile?.badges || [],
      isAdmin: this.currentProfile?.isAdmin || false,
      showAdminBadge: this.currentProfile?.showAdminBadge !== false,
      friendCount: this.currentProfile?.friendCount || 0,

      timezone: this.currentProfile?.timezone || this.detectedTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      country: this.currentProfile?.country || this.detectedCountry || this.getCountryFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone) || '',
      clearBanner: false,
      
      stats: {
        avgWpm: this.currentProfile?.stats?.avgWpm || this.currentProfile?.avgWpm || 0,
        totalRaces: this.currentProfile?.stats?.totalRaces || this.currentProfile?.racesPlayed || 0,
        wins: this.currentProfile?.stats?.wins || this.currentProfile?.wins || 0,
        accuracy: this.currentProfile?.stats?.accuracy || this.currentProfile?.accuracy || 0,
        currentStreak: this.currentProfile?.stats?.currentStreak || this.currentProfile?.currentStreak || 0,
        bestWpm: this.currentProfile?.stats?.bestWpm || this.currentProfile?.bestWpm || 0,
        winRate: this.currentProfile?.stats?.winRate || this.currentProfile?.winRate || 0,
        bestStreak: this.currentProfile?.stats?.bestStreak || 0
      },
      createdAt: this.currentProfile?.createdAt || null
    };
    
    const decodeHtml = (html) => {
      const txt = document.createElement('textarea');
      txt.innerHTML = html;
      return txt.value;
    };
    
    document.getElementById('editDisplayName').value = this.previewData.displayName;
    document.getElementById('editPronouns').value = this.previewData.pronouns;
    document.getElementById('editStatus').value = this.previewData.statusMessage;
    document.getElementById('editBio').value = decodeHtml(this.previewData.bio);
    document.getElementById('editPrimaryColor').value = this.previewData.primaryColor;
    document.getElementById('editAccentColor').value = this.previewData.accentColor;

    document.getElementById('editPrimaryHex').value = this.previewData.primaryColor;
    document.getElementById('editAccentHex').value = this.previewData.accentColor;
    
    // Show admin badge toggle only for admins
    const adminToggle = document.getElementById('adminBadgeToggle');
    const adminCheckbox = document.getElementById('editShowAdminBadge');
    if (this.previewData.isAdmin) {
      adminToggle.classList.remove('hidden');
      adminCheckbox.checked = this.previewData.showAdminBadge !== false;
    } else {
      adminToggle.classList.add('hidden');
    }
    
    const avatarPreview = document.getElementById('avatarPreview');
    const profilePicUrl = this.getProfilePicUrl(this.previewData.profilePicture);
    if (profilePicUrl) {
      avatarPreview.innerHTML = `<img src="${profilePicUrl}" alt="Avatar">`;
    } else {
      avatarPreview.innerHTML = `<span class="avatar-letter-lg">${App.user.username.charAt(0).toUpperCase()}</span>`;
    }

    const bannerPreview = document.getElementById('bannerPreviewSmall');
    const bannerUrl = this.getProfilePicUrl(this.previewData.profileBanner);
    if (bannerUrl) {
      bannerPreview.style.backgroundImage = `url(${bannerUrl})`;
    } else {
      bannerPreview.style.backgroundImage = '';
      bannerPreview.style.background = `linear-gradient(180deg, ${this.previewData.accentColor} 0%, ${this.previewData.primaryColor} 100%)`;
    }

    this.updatePreview();
    
    App.showModal('editProfile');
  },

  updatePreview() {
    const primaryColor = document.getElementById('editPrimaryColor').value;
    const accentColor = document.getElementById('editAccentColor').value;
    const displayName = document.getElementById('editDisplayName').value || App.user.username;
    const pronouns = document.getElementById('editPronouns').value;
    const status = document.getElementById('editStatus').value;
    const bio = document.getElementById('editBio').value;
    
    // Update showAdminBadge in preview data
    const adminCheckbox = document.getElementById('editShowAdminBadge');
    if (adminCheckbox) {
      this.previewData.showAdminBadge = adminCheckbox.checked;
    }

    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const timezone = this.previewData?.timezone || this.detectedTimezone || browserTz;
    const country = this.previewData?.country || this.detectedCountry || this.getCountryFromTimezone(browserTz) || '';

    const parsedBio = this.parseBioSpecialCodes(bio, timezone, country, this.previewData);
    
    const textColor = this.getContrastColor(primaryColor);
    const textSecondary = textColor === '#ffffff' ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.6)';
    const textTertiary = textColor === '#ffffff' ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.4)';
    const dividerColor = textColor === '#ffffff' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';
    const bgTertiary = textColor === '#ffffff' ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.3)';

    const avatarPreviewEl = document.getElementById('avatarPreview');
    const avatarImg = avatarPreviewEl.querySelector('img');
    const avatarSrc = avatarImg ? avatarImg.src : null;
    const avatar = avatarSrc
      ? `<img src="${avatarSrc}" alt="Avatar">`
      : `<span class="avatar-letter" style="color: ${textColor}">${displayName.charAt(0).toUpperCase()}</span>`;

    const badges = (this.previewData?.badges || []).map(b => {
      if (b.type === 'image') {
        return `<img class="badge-img" src="${App.baseUrl}/${b.icon}" alt="${b.name}" title="${b.name}">`;
      }
      return `<span class="badge-svg custom-tooltip" data-tooltip="${b.name}" style="color: ${b.color}">${b.icon}</span>`;
    }).join('');

    const adminBadge = (this.previewData?.isAdmin && this.previewData?.showAdminBadge !== false)
      ? `<span class="admin-badge" style="color: #f59e0b"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>` 
      : '';

    const bannerPreview = document.getElementById('bannerPreviewSmall');
    const hasBanner = bannerPreview.style.backgroundImage && bannerPreview.style.backgroundImage !== 'none' && bannerPreview.style.backgroundImage !== '';
    const bannerUrl = hasBanner ? bannerPreview.style.backgroundImage.replace(/url\(['"]?([^'"]+)['"]?\)/, '$1') : '';

    let usernameLine = App.user.username;
    if (pronouns) usernameLine += ` <span class="dot-separator">•</span> ${pronouns}`;
    
    const previewCard = document.getElementById('profilePreviewCard');
    previewCard.innerHTML = `
      <div class="discord-profile profile-editor-preview">
        <div class="profile-card-border" style="
          --primary-color: ${primaryColor};
          --accent-color: ${accentColor};
        ">
          <div class="profile-card-full" style="
            --primary-color: ${primaryColor};
            --accent-color: ${accentColor};
            --text-color: ${textColor};
            --text-secondary: ${textSecondary};
            --text-tertiary: ${textTertiary};
            --divider-color: ${dividerColor};
            --bg-tertiary: ${bgTertiary};
          ">
            <div class="profile-banner-area" ${hasBanner ? `style="background-image: url(${bannerUrl})"` : ''}></div>

            <div class="profile-avatar-container">
              <div class="avatar-cutout-wrapper">
                <div class="profile-avatar-large">
                  ${avatar}
                </div>
              </div>
            </div>

            <div class="profile-info-section">
              <div class="profile-names">
                <h1 class="display-name">
                  ${displayName}
                  <span class="name-badges">${adminBadge}${badges}</span>
                </h1>
                <div class="username-row">
                  <span class="username-tag">${usernameLine}</span>
                </div>
              </div>

              ${status ? `
                <div class="status-message">
                  <span class="status-emoji">💭</span> ${status}
                </div>
              ` : ''}

              <div class="profile-divider"></div>

              ${parsedBio ? `
                <div class="profile-section-mini">
                  <h3>ABOUT ME</h3>
                  <p>${parsedBio}</p>
                </div>
              ` : ''}

              <div class="profile-section-mini">
                <h3>MEMBER SINCE</h3>
                <p>${this.formatJoinDate(this.previewData?.createdAt)}</p>
              </div>

              <div class="profile-divider"></div>

              <div class="profile-meta-row">
                <span class="meta-item"><strong>${this.previewData?.friendCount || this.currentProfile?.friendCount || 0}</strong> Friends</span>
                <span class="meta-item"><strong>${this.previewData?.stats?.totalRaces || 0}</strong> Races</span>
                <span class="meta-item"><strong>${this.previewData?.stats?.wins || 0}</strong> Wins</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    if (!hasBanner) {
      bannerPreview.style.background = `linear-gradient(180deg, ${accentColor} 0%, ${primaryColor} 100%)`;
    }
  },

  previewAvatar(event) {
    const file = event.target.files[0];
    if (file) {
      this.previewData.newAvatarFile = file;
      this.previewData.clearAvatar = false;
      const reader = new FileReader();
      reader.onload = (e) => {
        const avatarPreview = document.getElementById('avatarPreview');
        avatarPreview.innerHTML = `<img src="${e.target.result}" alt="Avatar">`;
        this.updatePreview();
      };
      reader.readAsDataURL(file);
    }
  },

  previewBanner(event) {
    const file = event.target.files[0];
    if (file) {
      this.previewData.newBannerFile = file;
      this.previewData.clearBanner = false;
      const reader = new FileReader();
      reader.onload = (e) => {
        const bannerPreview = document.getElementById('bannerPreviewSmall');
        bannerPreview.style.backgroundImage = `url(${e.target.result})`;
        this.updatePreview();
      };
      reader.readAsDataURL(file);
    }
  },

  clearBanner() {
    const bannerInput = document.getElementById('bannerInput');
    bannerInput.value = '';
    const bannerPreview = document.getElementById('bannerPreviewSmall');
    bannerPreview.style.backgroundImage = '';
    const primaryColor = document.getElementById('editPrimaryColor').value;
    const accentColor = document.getElementById('editAccentColor').value;
    bannerPreview.style.background = `linear-gradient(180deg, ${accentColor} 0%, ${primaryColor} 100%)`;
    this.previewData.clearBanner = true;
    this.previewData.newBannerFile = null;
    this.previewData.newBannerCrop = null;
    this.updatePreview();
  },

  clearAvatar() {
    const avatarInput = document.getElementById('avatarInput');
    avatarInput.value = '';
    const avatarPreview = document.getElementById('avatarPreview');
    avatarPreview.innerHTML = `<span class="avatar-letter-lg">${App.user.username.charAt(0).toUpperCase()}</span>`;
    this.previewData.clearAvatar = true;
    this.previewData.newAvatarFile = null;
    this.previewData.newAvatarCrop = null;
    this.updatePreview();
  },

  clearStatus() {
    document.getElementById('editStatus').value = '';
    this.updatePreview();
  },

  syncColorInput(type) {
    const colorInput = document.getElementById(`edit${type === 'primary' ? 'Primary' : 'Accent'}Color`);
    const hexInput = document.getElementById(`edit${type === 'primary' ? 'Primary' : 'Accent'}Hex`);
    hexInput.value = colorInput.value;
    this.updatePreview();
  },

  syncHexInput(type) {
    const hexInput = document.getElementById(`edit${type === 'primary' ? 'Primary' : 'Accent'}Hex`);
    const colorInput = document.getElementById(`edit${type === 'primary' ? 'Primary' : 'Accent'}Color`);
    let value = hexInput.value;

    if (value && !value.startsWith('#')) {
      value = '#' + value;
    }

    if (/^#[0-9A-Fa-f]{6}$/.test(value)) {
      colorInput.value = value;
      this.updatePreview();
    }
  },

  cropData: {
    banner: null,
    avatar: null
  },
  activeCropType: null,

  handleBannerSelect(event) {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        this.cropData.banner = {
          originalSrc: e.target.result,
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
          file: file
        };
        this.openCropModal('banner');
      };
      reader.readAsDataURL(file);
    }
  },

  handleAvatarSelect(event) {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        this.cropData.avatar = {
          originalSrc: e.target.result,
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
          file: file
        };
        this.openCropModal('avatar');
      };
      reader.readAsDataURL(file);
    }
  },

  openCropModal(type) {
    const data = this.cropData[type];
    if (!data) return;
    
    this.activeCropType = type;
    
    const cropImage = document.getElementById(`${type}CropImage`);
    const zoomSlider = document.getElementById(`${type}CropZoom`);
    
    cropImage.src = data.originalSrc;
    zoomSlider.value = 1;

    cropImage.onload = () => {
      this.updateCropPosition(type);
      this.initCropDrag(type);
    };
    
    App.showModal(`${type}Crop`);
  },

  closeCropModal(type) {
    App.closeModal(`${type}Crop`);
    this.cropData[type] = null;
    this.activeCropType = null;
  },

  initCropDrag(type) {
    const wrapper = document.getElementById(`${type}CropWrapper`);
    const data = this.cropData[type];
    let isDragging = false;
    let startX, startY, startOffsetX, startOffsetY;
    
    const onMouseDown = (e) => {
      isDragging = true;
      startX = e.clientX || e.touches?.[0]?.clientX;
      startY = e.clientY || e.touches?.[0]?.clientY;
      startOffsetX = data.offsetX;
      startOffsetY = data.offsetY;
      e.preventDefault();
    };
    
    const onMouseMove = (e) => {
      if (!isDragging) return;
      const clientX = e.clientX || e.touches?.[0]?.clientX;
      const clientY = e.clientY || e.touches?.[0]?.clientY;
      data.offsetX = startOffsetX + (clientX - startX);
      data.offsetY = startOffsetY + (clientY - startY);
      this.updateCropPosition(type);
    };
    
    const onMouseUp = () => {
      isDragging = false;
    };
    
    wrapper.onmousedown = onMouseDown;
    wrapper.ontouchstart = onMouseDown;
    document.onmousemove = onMouseMove;
    document.ontouchmove = onMouseMove;
    document.onmouseup = onMouseUp;
    document.ontouchend = onMouseUp;
  },

  updateCropZoom(type) {
    const zoomSlider = document.getElementById(`${type}CropZoom`);
    this.cropData[type].zoom = parseFloat(zoomSlider.value);
    this.updateCropPosition(type);
  },

  updateCropPosition(type) {
    const data = this.cropData[type];
    if (!data) return;
    
    const image = document.getElementById(`${type}CropImage`);
    const wrapper = document.getElementById(`${type}CropWrapper`);
    const wrapperRect = wrapper.getBoundingClientRect();
    
    const zoom = data.zoom;

    const scaleToFitW = wrapperRect.width / image.naturalWidth;
    const scaleToFitH = wrapperRect.height / image.naturalHeight;
    const baseScale = Math.max(scaleToFitW, scaleToFitH);
    
    const imgWidth = image.naturalWidth * baseScale * zoom;
    const imgHeight = image.naturalHeight * baseScale * zoom;

    const centerX = (wrapperRect.width - imgWidth) / 2;
    const centerY = (wrapperRect.height - imgHeight) / 2;
    
    image.style.width = imgWidth + 'px';
    image.style.height = imgHeight + 'px';
    image.style.left = (centerX + data.offsetX) + 'px';
    image.style.top = (centerY + data.offsetY) + 'px';
  },

  resetCrop(type) {
    const data = this.cropData[type];
    if (!data) return;
    
    data.zoom = 1;
    data.offsetX = 0;
    data.offsetY = 0;
    document.getElementById(`${type}CropZoom`).value = 1;
    this.updateCropPosition(type);
  },

  async applyCrop(type) {
    const data = this.cropData[type];
    if (!data) return;
    
    const wrapper = document.getElementById(`${type}CropWrapper`);
    const image = document.getElementById(`${type}CropImage`);
    const frame = document.getElementById(`${type}CropFrame`);
    
    const wrapperRect = wrapper.getBoundingClientRect();
    const frameRect = frame.getBoundingClientRect();
    const imgRect = image.getBoundingClientRect();

    const displayedWidth = parseFloat(image.style.width);
    const displayedHeight = parseFloat(image.style.height);
    
    const scaleX = image.naturalWidth / displayedWidth;
    const scaleY = image.naturalHeight / displayedHeight;
    
    const cropX = (frameRect.left - imgRect.left) * scaleX;
    const cropY = (frameRect.top - imgRect.top) * scaleY;
    const cropWidth = frameRect.width * scaleX;
    const cropHeight = frameRect.height * scaleY;

    const outputWidth = type === 'avatar' ? 512 : 1500;
    const outputHeight = type === 'avatar' ? 512 : 300;

    if (data.file?.type === 'image/gif') {
      const crop = {
        x: Math.max(0, cropX),
        y: Math.max(0, cropY),
        width: cropWidth,
        height: cropHeight,
        outputWidth,
        outputHeight
      };

      if (type === 'banner') {
        const bannerPreview = document.getElementById('bannerPreviewSmall');
        bannerPreview.style.backgroundImage = `url(${data.originalSrc})`;
        this.previewData.newBannerFile = data.file;
        this.previewData.newBannerCrop = crop;
        this.previewData.clearBanner = false;
      } else {
        const avatarPreview = document.getElementById('avatarPreview');
        avatarPreview.innerHTML = `<img src="${data.originalSrc}" alt="Avatar">`;
        this.previewData.newAvatarFile = data.file;
        this.previewData.newAvatarCrop = crop;
        this.previewData.clearAvatar = false;
      }

      this.updatePreview();
      this.closeCropModal(type);
      App.toast('GIF crop saved. Animation will be preserved when you save.', 'success');
      return;
    }

    const canvas = document.createElement('canvas');
    if (type === 'avatar') {

      canvas.width = outputWidth;
      canvas.height = outputHeight;
    } else {

      canvas.width = outputWidth;
      canvas.height = outputHeight;
    }
    const ctx = canvas.getContext('2d');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const tempImg = new Image();
    tempImg.src = data.originalSrc;
    
    await new Promise(resolve => {
      tempImg.onload = () => {
        ctx.drawImage(
          tempImg,
          Math.max(0, cropX), Math.max(0, cropY),
          cropWidth, cropHeight,
          0, 0,
          canvas.width, canvas.height
        );
        resolve();
      };
    });

    const mimeType = 'image/png';
    const blob = await new Promise(resolve => canvas.toBlob(resolve, mimeType, 1.0));
    const ext = 'png';
    const croppedFile = new File([blob], `${type}.${ext}`, { type: mimeType });
    
    if (type === 'banner') {

      const bannerPreview = document.getElementById('bannerPreviewSmall');
      bannerPreview.style.backgroundImage = `url(${canvas.toDataURL(mimeType)})`;

      this.previewData.newBannerFile = croppedFile;
      this.previewData.newBannerCrop = null;
      this.previewData.clearBanner = false;
    } else {

      const avatarPreview = document.getElementById('avatarPreview');
      avatarPreview.innerHTML = `<img src="${canvas.toDataURL(mimeType)}" alt="Avatar">`;

      this.previewData.newAvatarFile = croppedFile;
      this.previewData.newAvatarCrop = null;
      this.previewData.clearAvatar = false;
    }
    
    this.updatePreview();
    this.closeCropModal(type);
  },

  async save(event) {
    event.preventDefault();
    
    const displayName = document.getElementById('editDisplayName').value.trim();
    const pronouns = document.getElementById('editPronouns').value.trim();
    const statusMessage = document.getElementById('editStatus').value.trim();
    const bio = document.getElementById('editBio').value.trim();
    const primaryColor = document.getElementById('editPrimaryColor').value;
    const accentColor = document.getElementById('editAccentColor').value;

    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const timezone = this.previewData?.timezone || this.detectedTimezone || browserTz;
    const country = this.previewData?.country || this.detectedCountry || this.getCountryFromTimezone(browserTz) || '';
    
    const errorEl = document.getElementById('editProfileError');
    
    errorEl.textContent = '';
    
    try {

      if (this.previewData?.newAvatarFile && !this.previewData?.clearAvatar) {
        const formData = new FormData();
        formData.append('avatar', this.previewData.newAvatarFile);
        if (this.previewData.newAvatarCrop) {
          formData.append('crop', JSON.stringify(this.previewData.newAvatarCrop));
        }
        
        const avatarRes = await fetch(App.api('profile/avatar.php'), {
          method: 'POST',
          body: formData
        });
        
        const avatarData = await avatarRes.json();
        
        if (!avatarData.success) {
          errorEl.textContent = avatarData.message || 'Failed to upload avatar';
          return;
        }
      }

      if (this.previewData?.newBannerFile && !this.previewData?.clearBanner) {
        const formData = new FormData();
        formData.append('banner', this.previewData.newBannerFile);
        if (this.previewData.newBannerCrop) {
          formData.append('crop', JSON.stringify(this.previewData.newBannerCrop));
        }
        
        const bannerRes = await fetch(App.api('profile/banner.php'), {
          method: 'POST',
          body: formData
        });
        
        const bannerData = await bannerRes.json();
        
        if (!bannerData.success) {
          errorEl.textContent = bannerData.message || 'Failed to upload banner';
          return;
        }
      }

      if (this.previewData?.clearBanner && !this.previewData?.newBannerFile) {
        const formData = new FormData();
        formData.append('action', 'clear');
        
        await fetch(App.api('profile/banner.php'), {
          method: 'POST',
          body: formData
        });
      }
      
      const res = await fetch(App.api('profile/update.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          displayName, 
          pronouns, 
          bio, 
          statusMessage, 
          primaryColor, 
          accentColor, 
          timezone, 
          country,
          showAdminBadge: document.getElementById('editShowAdminBadge')?.checked ?? true
        })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.closeModal('editProfile');
        App.toast('Profile updated!', 'success');
        if (App.user) {
          this.loadByUsername(App.user.username);
        }
      } else {
        errorEl.textContent = data.message || 'Failed to update profile';
      }
    } catch (e) {
      errorEl.textContent = 'Connection error';
    }
  },

  async postComment(playerId) {
    const input = document.getElementById('commentInput');
    const content = input.value.trim();
    
    if (!content) {
      App.toast('Comment cannot be empty', 'error');
      return;
    }
    
    try {
      const payload = { playerId, content };
      if (this.replyToId) {
        payload.replyToId = this.replyToId;
      }
      
      const res = await fetch(App.api('social/comments.php?action=add'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      const data = await res.json();
      
      if (data.success) {
        input.value = '';
        this.cancelReply();
        App.toast('Comment posted!', 'success');
        this.loadByUsername(this.currentProfile.username);
      } else {
        App.toast(data.message || 'Failed to post comment', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  async deleteComment(commentId, profileUserId) {
    if (!confirm('Delete this comment?')) return;
    
    try {
      const res = await fetch(App.api('social/comments.php?action=delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId })
      });
      
      const data = await res.json();
      
      if (data.success) {
        App.toast('Comment deleted', 'success');
        this.loadByUsername(this.currentProfile.username);
      } else {
        App.toast(data.message || 'Failed to delete', 'error');
      }
    } catch (e) {
      App.toast('Connection error', 'error');
    }
  },

  getAchievementCategory(id) {
    const categories = {

      first_race: 'cat-milestone',
      first_win: 'cat-milestone',

      speed_50: 'cat-speed',
      speed_75: 'cat-speed',
      speed_100: 'cat-speed',
      speed_125: 'cat-speed',
      speed_150: 'cat-speed',

      perfectionist: 'cat-accuracy',
      accurate_10: 'cat-accuracy',

      races_10: 'cat-dedication',
      races_50: 'cat-dedication',
      races_100: 'cat-dedication',
      races_500: 'cat-dedication',
      races_1000: 'cat-dedication',

      wins_5: 'cat-competitive',
      wins_25: 'cat-competitive',
      wins_100: 'cat-competitive',

      streak_3: 'cat-streak',
      streak_7: 'cat-streak',
      streak_30: 'cat-streak',

      squid_survivor: 'cat-squid',
      squid_master: 'cat-squid'
    };
    
    return categories[id] || 'cat-default';
  },

  getAchievementIcon(id) {
    const icons = {

      first_race: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
      first_win: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',

      speed_50: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
      speed_75: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/></svg>',
      speed_100: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4m0 12v4M2 12h4m12 0h4m-5.66-7.66 2.83-2.83M4.83 19.17l2.83-2.83m0-9.68L4.83 4.83M19.17 19.17l-2.83-2.83"/><circle cx="12" cy="12" r="4"/></svg>',
      speed_125: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/><circle cx="12" cy="12" r="2"/></svg>',
      speed_150: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>',

      perfectionist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
      accurate_10: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',

      races_10: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      races_50: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>',
      races_100: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
      races_500: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>',
      races_1000: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>',

      wins_5: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>',
      wins_25: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
      wins_100: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>',

      streak_3: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 12c0-3 2.5-6 2.5-6s2.5 3 2.5 6-2.5 6-2.5 6-2.5-3-2.5-6z"/><path d="M9.5 9c0-2 1.5-4 1.5-4s1.5 2 1.5 4-1.5 4-1.5 4-1.5-2-1.5-4z"/><path d="M6 12c0-3 2.5-6 2.5-6s2.5 3 2.5 6-2.5 6-2.5 6-2.5-3-2.5-6z"/></svg>',
      streak_7: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
      streak_30: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 2v4m8-4v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></svg>',

      squid_survivor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>',
      squid_master: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',

      default: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'
    };
    
    return icons[id] || icons.default;
  },

  getShortAchievementName(name) {
    const shortNames = {
      'First Steps': 'First Steps',
      'First Victory': 'Victory',
      'Speed Demon': 'Speed',
      'Lightning Fingers': 'Lightning',
      'Supersonic': 'Supersonic',
      'Hyperspeed': 'Hyperspeed',
      'Light Speed': 'Light Speed',
      'Perfectionist': 'Perfect',
      'Sharpshooter': 'Sharp',
      'Getting Started': 'Started',
      'Regular Racer': 'Regular',
      'Century Club': 'Century',
      'Dedicated Typist': 'Dedicated',
      'Typing Legend': 'Legend',
      'Winner': 'Winner',
      'Champion': 'Champion',
      'Unstoppable': 'Unstop',
      'Hot Streak': 'Hot',
      'On Fire': 'Fire',
      'Monthly Master': 'Monthly',
      'Red Light Survivor': 'Survivor',
      'Squid Game Master': 'Squid'
    };
    return shortNames[name] || (name.length > 10 ? name.substring(0, 8) + '…' : name);
  },

  showAchievementModal(id, name, description) {
    const overlay = document.getElementById('achievementModalOverlay');
    const modal = document.getElementById('achievementModal');
    const iconEl = document.getElementById('achievementModalIcon');
    const titleEl = document.getElementById('achievementModalTitle');
    const descEl = document.getElementById('achievementModalDesc');
    const categoryEl = document.getElementById('achievementModalCategory');

    const category = this.getAchievementCategory(id);
    const categoryName = this.getCategoryDisplayName(category);

    modal.className = 'achievement-modal ' + category;

    iconEl.innerHTML = this.getAchievementIcon(id);
    titleEl.textContent = name;
    descEl.textContent = description;
    categoryEl.textContent = categoryName;

    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
  },
  
  closeAchievementModal(event) {

    if (event && event.target.id !== 'achievementModalOverlay') return;
    
    const overlay = document.getElementById('achievementModalOverlay');
    overlay.classList.remove('active');
    document.body.style.overflow = '';
  },
  
  getCategoryDisplayName(category) {
    const names = {
      'cat-milestone': 'Milestone',
      'cat-speed': 'Speed',
      'cat-accuracy': 'Accuracy',
      'cat-dedication': 'Dedication',
      'cat-competitive': 'Competitive',
      'cat-streak': 'Streak',
      'cat-squid': 'Squid Game',
      'cat-default': 'Achievement'
    };
    return names[category] || 'Achievement';
  }
};
