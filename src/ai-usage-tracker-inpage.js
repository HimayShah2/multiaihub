/**
 * Unified In-Page AI Usage Monitor & HUD Overlay for MultiAI Hub
 * 
 * High-Precision Telemetry + Timer-Based Auto-Continue Engine
 * 
 * Capabilities:
 * 1. Multi-Tier Usage & Rate Limit Detection:
 *    - Claude (claude.ai): 5h rolling limit %, 7d weekly %, Sonnet/Opus quotas, Spend, Reset times.
 *    - Gemini (gemini.google.com): 1M/2M context tokens, Flash/Pro model detection, conversation turns.
 *    - ChatGPT (chatgpt.com): 128k context usage, 4o/o1/o3-mini model detection, turns.
 *    - Universal Fallback: DeepSeek, Perplexity, Mistral, Poe, Qwen.
 * 2. Instant Real-Time Updation via MutationObserver:
 *    - Detects generation start/stop in real-time. Immediately recalculates tokens, turns, and limits.
 * 3. Rate Limit Identification & Auto-Reset Parsing:
 *    - Scans DOM banners, error toasts, and API payloads for limit warnings and reset timestamps.
 * 4. Timer-Based Auto-Continue:
 *    - Live countdown clock ticking every second.
 *    - When limit expires, automatically injects continue prompt and clicks Send!
 * 5. Premium Draggable & Dockable Glassmorphism HUD:
 *    - Positioned at bottom-left (never covers Claude Artifacts or ChatGPT Canvas).
 *    - Draggable handle, minimize to micro-pill, expandable detail card with full controls.
 *    - Zero fetch monkeypatching (No editor or stream locking).
 */

(function () {
  // Prevent duplicate execution
  if (window.__UNIFIED_AI_USAGE_MONITOR_INSTALLED__) {
    if (window.__AI_USAGE_MONITOR__ && window.__AI_USAGE_MONITOR__.refresh) {
      window.__AI_USAGE_MONITOR__.refresh();
    }
    return;
  }
  window.__UNIFIED_AI_USAGE_MONITOR_INSTALLED__ = true;

  // -------------------------------------------------------------
  // 1. PROVIDER IDENTIFICATION & THEMING
  // -------------------------------------------------------------
  const hostname = window.location.hostname.toLowerCase();
  
  let providerType = 'universal';
  if (hostname.includes('claude.ai')) {
    providerType = 'claude';
  } else if (hostname.includes('gemini.google.com')) {
    providerType = 'gemini';
  } else if (hostname.includes('chatgpt.com') || hostname.includes('chat.openai.com')) {
    providerType = 'chatgpt';
  } else if (hostname.includes('deepseek.com')) {
    providerType = 'deepseek';
  } else if (hostname.includes('perplexity.ai')) {
    providerType = 'perplexity';
  } else if (hostname.includes('mistral.ai')) {
    providerType = 'mistral';
  } else if (hostname.includes('poe.com')) {
    providerType = 'poe';
  } else if (hostname.includes('qwen.ai')) {
    providerType = 'qwen';
  }

  const THEMES = {
    claude: {
      name: 'Claude',
      accent: '#d97757',
      accentGlow: 'rgba(217, 119, 87, 0.4)',
      cardBg: 'rgba(24, 23, 20, 0.94)',
      borderColor: 'rgba(217, 119, 87, 0.35)',
      icon: '⚡',
      contextLimit: 200000
    },
    gemini: {
      name: 'Gemini',
      accent: '#4e8ff7',
      accentGlow: 'rgba(78, 143, 247, 0.4)',
      cardBg: 'rgba(18, 22, 30, 0.94)',
      borderColor: 'rgba(78, 143, 247, 0.35)',
      icon: '✦',
      contextLimit: 1000000
    },
    chatgpt: {
      name: 'ChatGPT',
      accent: '#10a37f',
      accentGlow: 'rgba(16, 163, 127, 0.4)',
      cardBg: 'rgba(20, 24, 28, 0.94)',
      borderColor: 'rgba(16, 163, 127, 0.35)',
      icon: '✺',
      contextLimit: 128000
    },
    deepseek: {
      name: 'DeepSeek',
      accent: '#3fbf8f',
      accentGlow: 'rgba(63, 191, 143, 0.4)',
      cardBg: 'rgba(18, 26, 32, 0.94)',
      borderColor: 'rgba(63, 191, 143, 0.35)',
      icon: '▲',
      contextLimit: 64000
    },
    perplexity: {
      name: 'Perplexity',
      accent: '#2fb6a6',
      accentGlow: 'rgba(47, 182, 166, 0.4)',
      cardBg: 'rgba(19, 27, 29, 0.94)',
      borderColor: 'rgba(47, 182, 166, 0.35)',
      icon: '◆',
      contextLimit: 32000
    },
    universal: {
      name: 'AI Monitor',
      accent: '#60a5fa',
      accentGlow: 'rgba(96, 165, 250, 0.4)',
      cardBg: 'rgba(20, 24, 34, 0.94)',
      borderColor: 'rgba(255, 255, 255, 0.14)',
      icon: '📊',
      contextLimit: 128000
    }
  };

  const currentTheme = THEMES[providerType] || THEMES.universal;

  // -------------------------------------------------------------
  // 2. STATE REPOSITORY & PREFERENCES
  // -------------------------------------------------------------
  const STORAGE_KEY_AUTO_CONTINUE = 'umh_auto_continue_enabled';
  const STORAGE_KEY_PROMPT = 'umh_auto_continue_prompt';
  const STORAGE_KEY_POS = 'umh_hud_position';
  const STORAGE_KEY_MINIMIZED = 'umh_hud_minimized';

  let savedPos = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_POS);
    if (raw) savedPos = JSON.parse(raw);
  } catch (e) {}

  let isMinimized = localStorage.getItem(STORAGE_KEY_MINIMIZED) === 'true';
  let autoContinueEnabled = localStorage.getItem(STORAGE_KEY_AUTO_CONTINUE) !== 'false'; // default true
  let autoContinuePrompt = localStorage.getItem(STORAGE_KEY_PROMPT) || 'Please continue where you left off.';

  let state = {
    provider: providerType,
    displayName: currentTheme.name,
    model: 'Detecting…',
    sessionPct: null,        // Claude 5-hr rolling percentage
    sessionResetMs: null,
    weeklyPct: null,         // Claude weekly percentage
    weeklyResetMs: null,
    sonnetWeeklyPct: null,
    opusWeeklyPct: null,
    msgsRemaining: null,
    extraUsage: null,
    contextTokens: 0,
    contextLimit: currentTheme.contextLimit,
    contextPct: 0,
    turnCount: 0,
    pacingMsgsPer10m: 0,
    recentPromptTimestamps: [],
    
    // Auto-Continue & Rate Limit States
    limitReached: false,
    limitReason: '',
    limitResetMs: null,
    autoContinueArmed: autoContinueEnabled,
    autoContinueExecuted: false,
    
    isGenerating: false,
    lastUpdated: Date.now()
  };

  let isFetching = false;
  let isCardExpanded = false;
  let cachedOrgId = null;

  // -------------------------------------------------------------
  // 3. UTILITY & TIME PARSING HELPERS
  // -------------------------------------------------------------
  function formatCountdown(targetMs) {
    if (!targetMs) return 'Not set';
    const diff = targetMs - Date.now();
    if (diff <= 0) return 'Resetting…';
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const secs = Math.floor((diff % (1000 * 60)) / 1000);
    if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
  }

  function formatShortCountdown(targetMs) {
    if (!targetMs) return 'Ready';
    const diff = targetMs - Date.now();
    if (diff <= 0) return 'Ready';
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${Math.max(1, mins)}m`;
  }

  function formatClockTime(targetMs) {
    if (!targetMs) return '';
    try {
      const d = new Date(targetMs);
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function parseTimeStringToTimestamp(timeStr) {
    if (!timeStr) return null;
    const now = new Date();

    // Pattern A: "in X hours and Y minutes" or "in 45 minutes"
    const relMatch = timeStr.match(/(?:in\s+)?(?:(\d+)\s*(?:hours?|hrs?|h))?\s*(?:and\s+)?(?:(\d+)\s*(?:minutes?|mins?|m))?/i);
    if (relMatch && (relMatch[1] || relMatch[2])) {
      const h = parseInt(relMatch[1] || '0', 10);
      const m = parseInt(relMatch[2] || '0', 10);
      return Date.now() + (h * 3600000) + (m * 60000);
    }

    // Pattern B: "4:00 PM" or "16:00" or "4 PM"
    const clockMatch = timeStr.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
    if (clockMatch) {
      let hours = parseInt(clockMatch[1], 10);
      const minutes = parseInt(clockMatch[2] || '0', 10);
      const meridiem = clockMatch[3] ? clockMatch[3].toUpperCase() : null;

      if (meridiem === 'PM' && hours < 12) hours += 12;
      if (meridiem === 'AM' && hours === 12) hours = 0;

      const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0);
      // If time has already passed today, assume it resets tomorrow
      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      return target.getTime();
    }

    return null;
  }

  function getProgressColor(pct) {
    if (pct >= 85) return '#ef4444'; // Red alert
    if (pct >= 60) return '#f59e0b'; // Amber warning
    return '#22c55e'; // Normal green
  }

  function estimateTokensFromText(txt) {
    if (!txt) return 0;
    return Math.ceil(txt.length / 4);
  }

  function registerPromptActivity() {
    const now = Date.now();
    state.recentPromptTimestamps.push(now);
    state.recentPromptTimestamps = state.recentPromptTimestamps.filter(t => (now - t) < 600000);
    state.pacingMsgsPer10m = state.recentPromptTimestamps.length;
  }

  // -------------------------------------------------------------
  // 4. RATE LIMIT DETECTOR & DOM HARVESTER
  // -------------------------------------------------------------
  function scanPageForLimitBanner() {
    let limitFound = false;
    let resetTime = null;
    let reason = '';

    try {
      // 1. Selector search on banners, notices, alerts
      const bannerCandidates = document.querySelectorAll(
        '[data-testid*="limit" i], [role="alert"], .text-danger, .border-danger, div[class*="banner" i], div[class*="limit" i], div[class*="warning" i]'
      );

      const regexList = [
        /(?:you are out of|you've reached the current|reached (?:your|the) (?:message|usage)?\s*limit)[^.]*?(?:until|after|resets?\s+(?:at|in))\s+([0-9:]+\s*(?:AM|PM)?|\d+\s*(?:hours?|minutes?|hrs?|mins?))/i,
        /out of (?:free\s+)?messages until\s+([0-9:]+\s*(?:AM|PM)?)/i,
        /resets\s+(?:at|in)\s+([0-9:]+\s*(?:AM|PM)?|\d+\s*(?:hours?|minutes?|hrs?|mins?))/i,
        /try again (?:after|at)\s+([0-9:]+\s*(?:AM|PM)?|\d+\s*(?:hours?|minutes?|hrs?|mins?))/i,
        /message limit reached/i,
        /you have reached your message limit/i
      ];

      for (const el of bannerCandidates) {
        const text = el.innerText || el.textContent || '';
        if (!text || text.length > 500) continue;

        for (const rgx of regexList) {
          const match = text.match(rgx);
          if (match) {
            limitFound = true;
            reason = text.trim();
            if (match[1]) {
              resetTime = parseTimeStringToTimestamp(match[1]);
            }
            break;
          }
        }
        if (limitFound) break;
      }

      // 2. Fallback scan on the main chat composer area
      if (!limitFound) {
        const composerNotice = document.querySelector('form, [data-testid*="composer" i], footer');
        if (composerNotice) {
          const cText = composerNotice.innerText || '';
          if (/out of messages|limit reached|resets in/i.test(cText)) {
            for (const rgx of regexList) {
              const match = cText.match(rgx);
              if (match) {
                limitFound = true;
                reason = cText.slice(0, 150).trim();
                if (match[1]) resetTime = parseTimeStringToTimestamp(match[1]);
                break;
              }
            }
          }
        }
      }
    } catch (e) {
      // Non-blocking
    }

    return { limitFound, resetTime, reason };
  }

  // -------------------------------------------------------------
  // 5. PROVIDER ADAPTERS
  // -------------------------------------------------------------

  // --- CLAUDE ADAPTER ---
  let lastClaudeUsageFetch = 0;
  let cachedClaudeLimits = null;
  let claudeBackoffUntil = 0;

  const ClaudeAdapter = {
    async getOrgId() {
      if (cachedOrgId) return cachedOrgId;
      for (const c of document.cookie.split(';')) {
        const [k, v] = c.trim().split('=');
        if (k === 'lastActiveOrg' && v) {
          cachedOrgId = v;
          return v;
        }
      }
      try {
        const res = await fetch('/api/organizations', { credentials: 'include' });
        if (res.ok) {
          const orgs = await res.json();
          if (Array.isArray(orgs) && orgs.length > 0) {
            cachedOrgId = orgs[0].uuid || orgs[0].id;
            return cachedOrgId;
          }
        }
      } catch (e) {}
      return null;
    },

    detectModel() {
      try {
        const picker = document.querySelector('[data-testid="model-selector-dropdown"]') ||
                       document.querySelector('button[aria-haspopup="menu"]');
        const txt = (picker?.getAttribute('aria-label') || picker?.textContent || '').trim();
        if (/opus/i.test(txt)) return 'Claude 3 Opus';
        if (/sonnet/i.test(txt)) return 'Claude 3.7 Sonnet';
        if (/haiku/i.test(txt)) return 'Claude 3.5 Haiku';
        if (txt && !txt.includes('\n')) return txt.replace(/^Model:\s*/i, '');
      } catch (e) {}
      return 'Claude 3.7 Sonnet';
    },

    async poll(forceNetwork = false) {
      let session = null;
      let weekly = null;
      let sonnetW = null;
      let opusW = null;

      const now = Date.now();
      const shouldFetch = forceNetwork || 
        (!cachedClaudeLimits && now > claudeBackoffUntil) || 
        (now - lastClaudeUsageFetch > 90000 && now > claudeBackoffUntil);

      if (shouldFetch) {
        const orgId = await this.getOrgId();
        if (orgId) {
          try {
            const res = await fetch(`/api/organizations/${orgId}/usage`, { credentials: 'include' });
            if (res.ok) {
              const data = await res.json();
              cachedClaudeLimits = data;
              lastClaudeUsageFetch = Date.now();
            } else if (res.status === 401 || res.status === 403 || res.status === 429) {
              // Rate-limited or auth challenge - back off for 5 minutes to prevent session invalidation
              claudeBackoffUntil = Date.now() + 300000;
              console.warn(`[ClaudeAdapter] Response status ${res.status}. Backing off network fetch for 5 minutes.`);
            }
          } catch (e) {
            claudeBackoffUntil = Date.now() + 60000;
          }
        }
      }

      const data = cachedClaudeLimits;
      if (data) {
        if (Array.isArray(data.limits)) {
          for (const entry of data.limits) {
            const val = {
              percentage: Math.round(entry.percent || 0),
              resetsAt: entry.resets_at ? new Date(entry.resets_at).getTime() : null
            };
            if (entry.kind === 'session') session = val;
            else if (entry.kind === 'weekly_all' || entry.kind === 'weekly') weekly = val;
            else if (entry.kind === 'weekly_scoped') {
              const m = entry.scope?.model?.display_name?.toLowerCase() || '';
              if (m.includes('sonnet')) sonnetW = val;
              else if (m.includes('opus')) opusW = val;
            }
          }
        }

        if (!session && data.five_hour) {
          session = {
            percentage: Math.round(data.five_hour.utilization || 0),
            resetsAt: data.five_hour.resets_at ? new Date(data.five_hour.resets_at).getTime() : null
          };
        }
        if (!weekly && data.seven_day) {
          weekly = {
            percentage: Math.round(data.seven_day.utilization || 0),
            resetsAt: data.seven_day.resets_at ? new Date(data.seven_day.resets_at).getTime() : null
          };
        }

        if (data.spend?.enabled) {
          state.extraUsage = {
            used: ((data.spend.used?.amount_minor || 0) / 100).toFixed(2),
            limit: ((data.spend.limit?.amount_minor || data.spend.cap?.money?.amount_minor || 0) / 100).toFixed(2)
          };
        }
      }

      // Check DOM limit banners for 100% accuracy on rate-limited states
      const domLimit = scanPageForLimitBanner();
      if (domLimit.limitFound) {
        state.limitReached = true;
        state.limitReason = domLimit.reason || 'Claude message limit reached';
        if (domLimit.resetTime) {
          state.limitResetMs = domLimit.resetTime;
          state.sessionResetMs = domLimit.resetTime;
        }
        state.sessionPct = 100;
        state.msgsRemaining = 0;
      } else if (session && session.percentage >= 100) {
        state.limitReached = true;
        state.limitResetMs = session.resetsAt;
        state.sessionResetMs = session.resetsAt;
        state.sessionPct = 100;
        state.msgsRemaining = 0;
      } else {
        // If banner is absent and usage < 100, clear limit state
        if (state.limitReached && (!state.limitResetMs || Date.now() >= state.limitResetMs)) {
          state.limitReached = false;
          state.autoContinueExecuted = false;
        }
        state.sessionPct = session ? session.percentage : (state.sessionPct ?? 0);
        state.sessionResetMs = session ? session.resetsAt : state.sessionResetMs;
      }

      state.weeklyPct = weekly ? weekly.percentage : state.weeklyPct;
      state.weeklyResetMs = weekly ? weekly.resetsAt : state.weeklyResetMs;
      state.sonnetWeeklyPct = sonnetW ? sonnetW.percentage : null;
      state.opusWeeklyPct = opusW ? opusW.percentage : null;

      if (state.sessionPct !== null && !state.limitReached) {
        const remainingPct = Math.max(0, 100 - state.sessionPct);
        state.msgsRemaining = Math.round((remainingPct / 100) * 45);
      }

      state.model = this.detectModel();

      // Non-blocking token calculation
      const text = document.body ? document.body.innerText : '';
      state.contextTokens = estimateTokensFromText(text);
      state.contextPct = Math.min(100, ((state.contextTokens / state.contextLimit) * 100)).toFixed(1);

      const messageNodes = document.querySelectorAll('[data-testid="user-message"], .font-user-message');
      state.turnCount = messageNodes.length || Math.max(0, Math.round(document.querySelectorAll('p').length / 4));
    }
  };

  // --- GEMINI ADAPTER ---
  const GeminiAdapter = {
    detectModel() {
      try {
        const picker = document.querySelector('button[aria-label*="Model selector"]') ||
                       document.querySelector('.model-select-button') ||
                       document.querySelector('[data-test-id="gemini-header-model"]') ||
                       document.querySelector('button[aria-haspopup="menu"]');
        const txt = (picker?.textContent || '').trim();
        if (/advanced|pro/i.test(txt)) return 'Gemini 1.5 Pro (2M)';
        if (/flash/i.test(txt)) return 'Gemini 2.0 Flash (1M)';
        if (txt && !txt.includes('\n')) return txt;
      } catch (e) {}
      return 'Gemini 2.0 Flash';
    },

    poll() {
      state.model = this.detectModel();
      state.contextLimit = state.model.includes('2M') ? 2000000 : 1000000;

      let fullText = '';
      try {
        const conversationContainer = document.querySelector('infinite-scroller') ||
                                      document.querySelector('main') ||
                                      document.body;
        fullText = conversationContainer ? conversationContainer.innerText : '';
      } catch (e) {}

      state.contextTokens = estimateTokensFromText(fullText);
      state.contextPct = ((state.contextTokens / state.contextLimit) * 100).toFixed(1);

      try {
        const userTurns = document.querySelectorAll('user-query, .query-content, [data-test-id="user-query"]');
        state.turnCount = userTurns.length || 0;
      } catch (e) {}

      const domLimit = scanPageForLimitBanner();
      if (domLimit.limitFound) {
        state.limitReached = true;
        state.limitReason = domLimit.reason || 'Gemini rate limit reached';
        if (domLimit.resetTime) state.limitResetMs = domLimit.resetTime;
        else if (!state.limitResetMs) state.limitResetMs = Date.now() + 15 * 60000; // default 15m
      } else {
        if (state.limitReached && (!state.limitResetMs || Date.now() >= state.limitResetMs)) {
          state.limitReached = false;
          state.autoContinueExecuted = false;
        }
      }
    }
  };

  // --- CHATGPT ADAPTER ---
  const ChatGPTAdapter = {
    detectModel() {
      try {
        const modelBtn = document.querySelector('button[data-testid="model-switcher-dropdown-button"]') ||
                         document.querySelector('[data-testid="model-selector-button"]') ||
                         document.querySelector('header h2');
        const txt = (modelBtn?.textContent || '').trim();
        if (/o3-mini/i.test(txt)) return 'ChatGPT o3-mini';
        if (/o1/i.test(txt)) return 'ChatGPT o1';
        if (/4o mini/i.test(txt)) return 'GPT-4o mini';
        if (/4o/i.test(txt)) return 'GPT-4o';
        if (txt && !txt.includes('\n')) return txt;
      } catch (e) {}
      return 'GPT-4o';
    },

    poll() {
      state.model = this.detectModel();
      state.contextLimit = 128000;

      let chatText = '';
      try {
        const chatRoot = document.querySelector('main') || document.body;
        chatText = chatRoot ? chatRoot.innerText : '';
      } catch (e) {}

      state.contextTokens = estimateTokensFromText(chatText);
      state.contextPct = Math.min(100, ((state.contextTokens / state.contextLimit) * 100)).toFixed(1);

      try {
        const userMessages = document.querySelectorAll('[data-message-author-role="user"]');
        state.turnCount = userMessages.length;
      } catch (e) {}

      const domLimit = scanPageForLimitBanner();
      if (domLimit.limitFound) {
        state.limitReached = true;
        state.limitReason = domLimit.reason || 'ChatGPT rate limit reached';
        if (domLimit.resetTime) state.limitResetMs = domLimit.resetTime;
        else if (!state.limitResetMs) state.limitResetMs = Date.now() + 15 * 60000;
      } else {
        if (state.limitReached && (!state.limitResetMs || Date.now() >= state.limitResetMs)) {
          state.limitReached = false;
          state.autoContinueExecuted = false;
        }
      }
    }
  };

  // --- UNIVERSAL FALLBACK ADAPTER ---
  const UniversalAdapter = {
    poll() {
      state.model = currentTheme.name;
      let text = '';
      try {
        text = document.body ? document.body.innerText : '';
      } catch (e) {}

      state.contextTokens = estimateTokensFromText(text);
      state.contextPct = Math.min(100, ((state.contextTokens / state.contextLimit) * 100)).toFixed(1);

      try {
        const candidates = document.querySelectorAll('.message, [role="article"], .chat-message');
        state.turnCount = Math.max(0, candidates.length);
      } catch (e) {
        state.turnCount = 0;
      }

      const domLimit = scanPageForLimitBanner();
      if (domLimit.limitFound) {
        state.limitReached = true;
        state.limitReason = domLimit.reason;
        if (domLimit.resetTime) state.limitResetMs = domLimit.resetTime;
      }
    }
  };

  // -------------------------------------------------------------
  // 6. AUTO-CONTINUE EXECUTION ENGINE
  // -------------------------------------------------------------
  function executeAutoContinueNow() {
    console.log('[Unified AI Monitor] Triggering Auto-Continue…');
    state.autoContinueExecuted = true;

    try {
      // Find composer element
      let composer = null;

      // 1. ContentEditable (Claude, Gemini, etc.)
      composer = document.querySelector('div[contenteditable="true"]') ||
                 document.querySelector('.ProseMirror') ||
                 document.querySelector('.ql-editor') ||
                 document.querySelector('[role="textbox"]');

      // 2. Textarea (ChatGPT, DeepSeek, etc.)
      if (!composer) {
        composer = document.querySelector('#prompt-textarea') ||
                   document.querySelector('textarea');
      }

      if (!composer) {
        console.warn('[Unified AI Monitor] Could not locate chat composer input.');
        return false;
      }

      const promptText = autoContinuePrompt || 'Please continue where you left off.';

      composer.focus();
      if (composer.tagName === 'TEXTAREA') {
        composer.value = promptText;
        composer.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        // ContentEditable / ProseMirror
        composer.innerText = promptText;
        composer.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: promptText
        }));
      }

      // Small delay for web frameworks to update state, then click Send
      setTimeout(() => {
        let sendBtn = document.querySelector('button[aria-label*="Send" i]') ||
                      document.querySelector('button[data-testid*="send" i]') ||
                      document.querySelector('button[title*="Send" i]') ||
                      document.querySelector('button[aria-label*="Submit" i]');

        if (!sendBtn && composer.form) {
          sendBtn = composer.form.querySelector('button[type="submit"]');
        }

        if (sendBtn && !sendBtn.disabled) {
          sendBtn.click();
          console.log('[Unified AI Monitor] Auto-continue prompt submitted successfully!');
          
          // Clear limit reached state
          state.limitReached = false;
          state.limitResetMs = null;
          performUsageSnapshot();

          // Broadcast to parent shell
          console.log('__AI_USAGE_PAYLOAD__:' + JSON.stringify({
            event: 'auto_continued',
            provider: state.provider,
            prompt: promptText,
            timestamp: Date.now()
          }));
        } else {
          // Fallback: Dispatch Enter key event
          const enterEvent = new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true
          });
          composer.dispatchEvent(enterEvent);
          console.log('[Unified AI Monitor] Dispatched Enter key for auto-continue.');
        }
      }, 400);

      return true;
    } catch (err) {
      console.error('[Unified AI Monitor] Auto-continue execution error:', err);
      return false;
    }
  }

  // -------------------------------------------------------------
  // 7. MASTER SNAPSHOT & DISPATCH ENGINE
  // -------------------------------------------------------------
  async function performUsageSnapshot(forceNetwork = false) {
    if (isFetching) return;
    isFetching = true;
    try {
      if (providerType === 'claude') {
        await ClaudeAdapter.poll(forceNetwork);
      } else if (providerType === 'gemini') {
        GeminiAdapter.poll();
      } else if (providerType === 'chatgpt') {
        ChatGPTAdapter.poll();
      } else {
        UniversalAdapter.poll();
      }

      state.lastUpdated = Date.now();

      const syncPayload = {
        provider: state.provider,
        displayName: state.displayName,
        model: state.model,
        sessionPct: state.sessionPct,
        sessionResetMs: state.sessionResetMs,
        weeklyPct: state.weeklyPct,
        weeklyResetMs: state.weeklyResetMs,
        sonnetWeeklyPct: state.sonnetWeeklyPct,
        opusWeeklyPct: state.opusWeeklyPct,
        msgsRemaining: state.msgsRemaining,
        extraUsage: state.extraUsage,
        contextTokens: state.contextTokens,
        contextLimit: state.contextLimit,
        contextPct: state.contextPct,
        turnCount: state.turnCount,
        pacingMsgsPer10m: state.pacingMsgsPer10m,
        limitReached: state.limitReached,
        limitReason: state.limitReason,
        limitResetMs: state.limitResetMs,
        autoContinueArmed: autoContinueEnabled,
        timestamp: state.lastUpdated
      };

      console.log('__AI_USAGE_PAYLOAD__:' + JSON.stringify(syncPayload));

      updateHUDInterface();
    } catch (err) {
      console.warn('[Unified AI Monitor] Snapshot failure:', err);
    } finally {
      isFetching = false;
    }
  }

  // -------------------------------------------------------------
  // 8. DRAGGABLE & DOCKABLE GLASSMORPHISM HUD OVERLAY
  // -------------------------------------------------------------
  function ensureHUD() {
    let root = document.getElementById('umh-overlay-root');
    if (root) return root;

    root = document.createElement('div');
    root.id = 'umh-overlay-root';
    
    // Default: Docked at bottom-left to prevent covering Claude's right-side Artifacts / PDF viewer
    const initLeft = savedPos ? `${savedPos.x}px` : '18px';
    const initTop = savedPos ? `${savedPos.y}px` : 'auto';
    const initBottom = savedPos ? 'auto' : '16px';

    root.style.cssText = `
      position: fixed;
      left: ${initLeft};
      top: ${initTop};
      bottom: ${initBottom};
      z-index: 2147483647;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      font-size: 11.5px;
      color: #f1f5f9;
      user-select: none;
      pointer-events: none;
    `;

    root.innerHTML = `
      <style>
        .umh-interactive {
          pointer-events: auto;
        }

        /* Compact Floating Pill */
        .umh-pill-container {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 5px 11px;
          border-radius: 9999px;
          background: ${currentTheme.cardBg};
          border: 1px solid ${currentTheme.borderColor};
          backdrop-filter: blur(16px) saturate(190%);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.45), 0 0 12px ${currentTheme.accentGlow};
          cursor: pointer;
          transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .umh-pill-container:hover {
          transform: translateY(-2px);
          box-shadow: 0 6px 26px rgba(0, 0, 0, 0.6), 0 0 16px ${currentTheme.accentGlow};
          border-color: ${currentTheme.accent};
        }

        .umh-pill-container.umh-limit-alert {
          border-color: #ef4444;
          box-shadow: 0 4px 20px rgba(239, 68, 68, 0.4), 0 0 14px rgba(239, 68, 68, 0.6);
          animation: umh-pulse 2s infinite ease-in-out;
        }

        @keyframes umh-pulse {
          0%, 100% { box-shadow: 0 4px 20px rgba(239, 68, 68, 0.35), 0 0 10px rgba(239, 68, 68, 0.4); }
          50% { box-shadow: 0 4px 25px rgba(239, 68, 68, 0.6), 0 0 20px rgba(239, 68, 68, 0.7); }
        }

        .umh-drag-handle {
          cursor: grab;
          color: rgba(255, 255, 255, 0.3);
          font-size: 11px;
          padding: 0 2px;
          margin-right: -2px;
          transition: color 0.15s;
        }

        .umh-drag-handle:hover {
          color: rgba(255, 255, 255, 0.8);
        }

        .umh-accent-badge {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 17px;
          height: 17px;
          border-radius: 50%;
          background: ${currentTheme.accent};
          color: #fff;
          font-size: 9.5px;
          font-weight: 800;
          box-shadow: 0 0 8px ${currentTheme.accentGlow};
          flex-shrink: 0;
        }

        .umh-track {
          width: 48px;
          height: 5px;
          border-radius: 3px;
          background: rgba(255, 255, 255, 0.14);
          overflow: hidden;
          position: relative;
        }

        .umh-bar {
          height: 100%;
          border-radius: 3px;
          transition: width 0.35s ease, background-color 0.35s ease;
        }

        .umh-chip {
          padding: 2px 6px;
          border-radius: 4px;
          background: rgba(255, 255, 255, 0.08);
          color: #cbd5e1;
          font-size: 10px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }

        .umh-btn-icon-subtle {
          background: transparent;
          border: none;
          color: rgba(255, 255, 255, 0.4);
          cursor: pointer;
          padding: 1px 4px;
          font-size: 10.5px;
          border-radius: 4px;
          transition: all 0.15s;
        }

        .umh-btn-icon-subtle:hover {
          color: #fff;
          background: rgba(255, 255, 255, 0.15);
        }

        /* Expandable Flyout Card */
        .umh-card {
          margin-bottom: 8px;
          width: 300px;
          border-radius: 12px;
          background: ${currentTheme.cardBg};
          border: 1px solid ${currentTheme.borderColor};
          backdrop-filter: blur(20px) saturate(200%);
          box-shadow: 0 10px 36px rgba(0, 0, 0, 0.65), 0 0 18px ${currentTheme.accentGlow};
          display: none;
          flex-direction: column;
          gap: 10px;
          padding: 12px 14px;
          transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .umh-card.umh-open {
          display: flex;
        }

        .umh-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .umh-title {
          font-weight: 700;
          font-size: 12.5px;
          color: ${currentTheme.accent};
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .umh-card-btn {
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #e2e8f0;
          border-radius: 5px;
          padding: 3px 8px;
          cursor: pointer;
          font-size: 10.5px;
          font-weight: 500;
          transition: all 0.18s;
        }

        .umh-card-btn:hover {
          background: ${currentTheme.accent};
          border-color: ${currentTheme.accent};
          color: #fff;
        }

        .umh-card-btn-action {
          background: linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(220, 38, 38, 0.25));
          border-color: rgba(239, 68, 68, 0.4);
          color: #fca5a5;
        }

        .umh-card-btn-action:hover {
          background: #ef4444;
          border-color: #ef4444;
          color: #fff;
        }

        .umh-label {
          color: #94a3b8;
          font-size: 11px;
        }

        .umh-val {
          font-weight: 600;
          color: #f8fafc;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }

        .umh-subtext {
          font-size: 10px;
          color: #64748b;
        }

        .umh-divider {
          height: 1px;
          background: rgba(255, 255, 255, 0.08);
          margin: 1px 0;
        }

        /* Rate Limit & Auto Continue Card Section */
        .umh-alert-box {
          background: rgba(239, 68, 68, 0.12);
          border: 1px solid rgba(239, 68, 68, 0.35);
          border-radius: 8px;
          padding: 8px 10px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .umh-alert-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          color: #fca5a5;
          font-weight: 600;
          font-size: 11px;
        }

        .umh-countdown-display {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 14px;
          font-weight: 700;
          color: #fef08a;
          letter-spacing: 0.03em;
        }

        .umh-toggle-row {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 10.5px;
          color: #e2e8f0;
          cursor: pointer;
        }

        .umh-input-subtle {
          width: 100%;
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #f8fafc;
          border-radius: 4px;
          padding: 4px 7px;
          font-size: 10.5px;
          box-sizing: border-box;
          outline: none;
        }

        .umh-input-subtle:focus {
          border-color: ${currentTheme.accent};
        }

        /* Minimized micro-pill */
        .umh-minimized-dot {
          display: none;
          align-items: center;
          gap: 5px;
          padding: 4px 8px;
          border-radius: 9999px;
          background: ${currentTheme.cardBg};
          border: 1px solid ${currentTheme.borderColor};
          box-shadow: 0 4px 15px rgba(0, 0, 0, 0.4);
          cursor: pointer;
        }

        .umh-is-minimized .umh-pill-container {
          display: none;
        }

        .umh-is-minimized .umh-minimized-dot {
          display: inline-flex;
        }
      </style>

      <!-- Expandable Detail Card -->
      <div id="umh-detail-card" class="umh-card umh-interactive">
        <div class="umh-row">
          <div class="umh-title">
            <span>${currentTheme.icon}</span>
            <span id="umh-card-header">${currentTheme.name} Usage &amp; Rate Limits</span>
          </div>
          <div style="display: flex; gap: 4px;">
            <button id="umh-refresh-btn" class="umh-card-btn" title="Refresh Telemetry">⟳</button>
            <button id="umh-close-card-btn" class="umh-card-btn" title="Close Panel">✕</button>
          </div>
        </div>

        <!-- Rate Limit & Timer-Based Auto-Continue Box (Shown when limit hit or armed) -->
        <div id="umh-rate-limit-section" class="umh-alert-box" style="display: none;">
          <div class="umh-alert-header">
            <span>⛔ Rate Limit Detected</span>
            <span id="umh-limit-badge" style="font-size: 9.5px; color: #f87171;">ACTIVE</span>
          </div>
          <div class="umh-row">
            <span class="umh-label" style="color: #fca5a5;">Countdown to Reset:</span>
            <span id="umh-countdown-text" class="umh-countdown-display">--:--:--</span>
          </div>
          <label class="umh-toggle-row">
            <input type="checkbox" id="umh-auto-continue-toggle" ${autoContinueEnabled ? 'checked' : ''} />
            <span>Auto-continue conversation when limit resets</span>
          </label>
          <input type="text" id="umh-auto-prompt-input" class="umh-input-subtle" value="${autoContinuePrompt}" placeholder="Prompt to inject on reset…" title="Auto-continue prompt text" />
          <div class="umh-row" style="margin-top: 2px;">
            <span class="umh-subtext" style="color: #94a3b8;">Will auto-submit on countdown</span>
            <button id="umh-force-continue-btn" class="umh-card-btn umh-card-btn-action" title="Trigger prompt injection and send now">▶ Continue Now</button>
          </div>
        </div>

        <!-- Dynamic Provider Sections -->
        <div id="umh-provider-specific-content">
          <!-- Populated dynamically -->
        </div>

        <!-- Context & Pacing Stats -->
        <div class="umh-divider"></div>
        <div class="umh-row">
          <span class="umh-label">Context Window</span>
          <span class="umh-val" id="umh-context-stats">~0 tok (0%)</span>
        </div>
        <div class="umh-track" style="width: 100%; height: 5px;">
          <div id="umh-context-bar" class="umh-bar" style="width: 0%; background: ${currentTheme.accent};"></div>
        </div>
        <div class="umh-row">
          <span class="umh-subtext" id="umh-model-display">Model: Detecting…</span>
          <span class="umh-subtext" id="umh-pacing-display">Pacing: 0 msgs/10m</span>
        </div>
      </div>

      <!-- Compact Floating Pill -->
      <div id="umh-pill" class="umh-pill-container umh-interactive" title="Click to view full usage &amp; auto-continue settings. Drag to reposition.">
        <span class="umh-drag-handle" title="Drag to reposition">⋮⋮</span>
        <div class="umh-accent-badge">${currentTheme.icon}</div>
        <span id="umh-pill-primary" style="font-weight: 600;">--</span>
        <div class="umh-track">
          <div id="umh-pill-bar" class="umh-bar" style="width: 0%; background: #22c55e;"></div>
        </div>
        <span id="umh-pill-secondary" style="color: #94a3b8;">Ready</span>
        <span id="umh-pill-badge" class="umh-chip">--</span>
        <button id="umh-minimize-btn" class="umh-btn-icon-subtle" title="Minimize pill">－</button>
      </div>

      <!-- Minimized Micro-Pill -->
      <div id="umh-minimized-chip" class="umh-minimized-dot umh-interactive" title="Click to restore full usage HUD">
        <div class="umh-accent-badge" style="width: 14px; height: 14px; font-size: 8px;">${currentTheme.icon}</div>
        <span id="umh-minimized-text" style="font-weight: 600; font-size: 10px;">--%</span>
      </div>
    `;

    document.body.appendChild(root);

    // Wire HUD UI Events
    const pill = root.querySelector('#umh-pill');
    const card = root.querySelector('#umh-detail-card');
    const refreshBtn = root.querySelector('#umh-refresh-btn');
    const closeCardBtn = root.querySelector('#umh-close-card-btn');
    const minimizeBtn = root.querySelector('#umh-minimize-btn');
    const minimizedChip = root.querySelector('#umh-minimized-chip');
    const dragHandle = root.querySelector('.umh-drag-handle');
    const forceContinueBtn = root.querySelector('#umh-force-continue-btn');
    const autoContinueToggle = root.querySelector('#umh-auto-continue-toggle');
    const autoPromptInput = root.querySelector('#umh-auto-prompt-input');

    if (isMinimized) {
      root.classList.add('umh-is-minimized');
    }

    pill.addEventListener('click', (e) => {
      if (e.target.closest('.umh-drag-handle') || e.target.closest('#umh-minimize-btn')) return;
      isCardExpanded = !isCardExpanded;
      card.classList.toggle('umh-open', isCardExpanded);
    });

    closeCardBtn.addEventListener('click', () => {
      isCardExpanded = false;
      card.classList.remove('umh-open');
    });

    refreshBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      performUsageSnapshot();
    });

    minimizeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      isMinimized = true;
      localStorage.setItem(STORAGE_KEY_MINIMIZED, 'true');
      root.classList.add('umh-is-minimized');
      card.classList.remove('umh-open');
      isCardExpanded = false;
    });

    minimizedChip.addEventListener('click', () => {
      isMinimized = false;
      localStorage.setItem(STORAGE_KEY_MINIMIZED, 'false');
      root.classList.remove('umh-is-minimized');
    });

    autoContinueToggle.addEventListener('change', (e) => {
      autoContinueEnabled = e.target.checked;
      localStorage.setItem(STORAGE_KEY_AUTO_CONTINUE, autoContinueEnabled ? 'true' : 'false');
      state.autoContinueArmed = autoContinueEnabled;
    });

    autoPromptInput.addEventListener('input', (e) => {
      autoContinuePrompt = e.target.value;
      localStorage.setItem(STORAGE_KEY_PROMPT, autoContinuePrompt);
    });

    forceContinueBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      executeAutoContinueNow();
    });

    // Drag-to-reposition engine
    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let initialLeft = 0;
    let initialTop = 0;

    dragHandle.addEventListener('mousedown', (e) => {
      isDragging = true;
      const rect = root.getBoundingClientRect();
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      initialLeft = rect.left;
      initialTop = rect.top;
      root.style.bottom = 'auto';
      root.style.right = 'auto';
      root.style.left = `${initialLeft}px`;
      root.style.top = `${initialTop}px`;
      document.body.style.userSelect = 'none';
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const deltaX = e.clientX - dragStartX;
      const deltaY = e.clientY - dragStartY;
      const newX = Math.max(10, Math.min(window.innerWidth - 80, initialLeft + deltaX));
      const newTop = Math.max(10, Math.min(window.innerHeight - 50, initialTop + deltaY));
      root.style.left = `${newX}px`;
      root.style.top = `${newTop}px`;
    });

    window.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        document.body.style.userSelect = '';
        const rect = root.getBoundingClientRect();
        try {
          localStorage.setItem(STORAGE_KEY_POS, JSON.stringify({ x: Math.round(rect.left), y: Math.round(rect.top) }));
        } catch (e) {}
      }
    });

    return root;
  }

  // -------------------------------------------------------------
  // 9. HUD UI UPDATE & RENDER LOGIC
  // -------------------------------------------------------------
  function updateHUDInterface() {
    ensureHUD();

    const pill = document.getElementById('umh-pill');
    const pillPrimary = document.getElementById('umh-pill-primary');
    const pillBar = document.getElementById('umh-pill-bar');
    const pillSecondary = document.getElementById('umh-pill-secondary');
    const pillBadge = document.getElementById('umh-pill-badge');
    const minimizedText = document.getElementById('umh-minimized-text');
    const specificContent = document.getElementById('umh-provider-specific-content');

    const rateLimitSection = document.getElementById('umh-rate-limit-section');
    const countdownText = document.getElementById('umh-countdown-text');

    const contextStats = document.getElementById('umh-context-stats');
    const contextBar = document.getElementById('umh-context-bar');
    const modelDisplay = document.getElementById('umh-model-display');
    const pacingDisplay = document.getElementById('umh-pacing-display');

    if (contextStats) contextStats.textContent = `~${state.contextTokens.toLocaleString()} tok (${state.contextPct}%)`;
    if (contextBar) {
      contextBar.style.width = `${Math.min(100, state.contextPct)}%`;
      contextBar.style.background = getProgressColor(state.contextPct);
    }
    if (modelDisplay) modelDisplay.textContent = `Model: ${state.model}`;
    if (pacingDisplay) pacingDisplay.textContent = `Pacing: ${state.pacingMsgsPer10m} prompts/10m`;

    // 1. Rate Limit Status & Auto-Continue Card Box
    if (state.limitReached) {
      if (pill) pill.classList.add('umh-limit-alert');
      if (rateLimitSection) {
        rateLimitSection.style.display = 'flex';
        if (countdownText) {
          countdownText.textContent = state.limitResetMs ? formatCountdown(state.limitResetMs) : 'Resetting…';
        }
      }
      if (minimizedText) minimizedText.textContent = '⛔ LIMIT';
    } else {
      if (pill) pill.classList.remove('umh-limit-alert');
      if (rateLimitSection) rateLimitSection.style.display = 'none';
    }

    // 2. Provider-Specific Detail Sections
    if (providerType === 'claude') {
      const pct = state.sessionPct ?? 0;
      const barColor = getProgressColor(pct);

      if (state.limitReached) {
        if (pillPrimary) pillPrimary.textContent = 'Limit Hit';
        if (pillBar) {
          pillBar.style.width = '100%';
          pillBar.style.background = '#ef4444';
        }
        if (pillSecondary) pillSecondary.textContent = state.limitResetMs ? formatShortCountdown(state.limitResetMs) : 'Waiting';
        if (pillBadge) pillBadge.textContent = '⏳ Auto-Cont';
      } else {
        if (pillPrimary) pillPrimary.textContent = `5h: ${pct}%`;
        if (pillBar) {
          pillBar.style.width = `${Math.min(100, pct)}%`;
          pillBar.style.background = barColor;
        }
        if (pillSecondary) pillSecondary.textContent = state.sessionResetMs ? formatShortCountdown(state.sessionResetMs) : 'Ready';
        if (pillBadge) pillBadge.textContent = state.msgsRemaining !== null ? `~${state.msgsRemaining} left` : `${state.turnCount} turns`;
      }

      if (minimizedText && !state.limitReached) minimizedText.textContent = `${pct}%`;

      if (specificContent) {
        specificContent.innerHTML = `
          <div class="umh-row">
            <span class="umh-label">⚡ 5-Hour Session</span>
            <span class="umh-val" style="color: ${barColor};">${pct}%</span>
          </div>
          <div class="umh-track" style="width: 100%; height: 6px;">
            <div class="umh-bar" style="width: ${Math.min(100, pct)}%; background: ${barColor};"></div>
          </div>
          <div class="umh-row">
            <span class="umh-subtext">~${state.msgsRemaining !== null ? state.msgsRemaining : '--'} messages remaining</span>
            <span class="umh-subtext">Resets: ${formatShortCountdown(state.sessionResetMs)} (${formatClockTime(state.sessionResetMs)})</span>
          </div>

          <div class="umh-row" style="margin-top: 6px;">
            <span class="umh-label">📅 7-Day Weekly</span>
            <span class="umh-val">${state.weeklyPct ?? '--'}%</span>
          </div>
          <div class="umh-track" style="width: 100%; height: 6px;">
            <div class="umh-bar" style="width: ${Math.min(100, state.weeklyPct || 0)}%; background: ${getProgressColor(state.weeklyPct || 0)};"></div>
          </div>
          <div class="umh-row">
            <span class="umh-subtext">Weekly cap across all models</span>
            <span class="umh-subtext">Resets: ${formatShortCountdown(state.weeklyResetMs)}</span>
          </div>

          ${state.sonnetWeeklyPct !== null ? `
          <div class="umh-row" style="margin-top: 4px;">
            <span class="umh-subtext">Sonnet Quota: <strong>${state.sonnetWeeklyPct}%</strong></span>
            ${state.opusWeeklyPct !== null ? `<span class="umh-subtext">Opus Quota: <strong>${state.opusWeeklyPct}%</strong></span>` : ''}
          </div>
          ` : ''}

          ${state.extraUsage ? `
          <div class="umh-row" style="margin-top: 4px;">
            <span class="umh-label">💳 Extra Spend</span>
            <span class="umh-val">$${state.extraUsage.used} / $${state.extraUsage.limit}</span>
          </div>
          ` : ''}
        `;
      }
    } else if (providerType === 'gemini') {
      const tokPct = state.contextPct;
      const color = getProgressColor(tokPct);

      if (state.limitReached) {
        if (pillPrimary) pillPrimary.textContent = 'Rate Limit';
        if (pillBar) {
          pillBar.style.width = '100%';
          pillBar.style.background = '#ef4444';
        }
        if (pillSecondary) pillSecondary.textContent = state.limitResetMs ? formatShortCountdown(state.limitResetMs) : 'Waiting';
        if (pillBadge) pillBadge.textContent = '⏳ Auto-Cont';
      } else {
        if (pillPrimary) pillPrimary.textContent = `~${(state.contextTokens / 1000).toFixed(0)}k tok`;
        if (pillBar) {
          pillBar.style.width = `${Math.min(100, tokPct)}%`;
          pillBar.style.background = color;
        }
        if (pillSecondary) pillSecondary.textContent = `${tokPct}% of ${(state.contextLimit / 1000000).toFixed(1)}M`;
        if (pillBadge) pillBadge.textContent = `${state.turnCount} turns`;
      }

      if (minimizedText && !state.limitReached) minimizedText.textContent = `${(state.contextTokens / 1000).toFixed(0)}k`;

      if (specificContent) {
        specificContent.innerHTML = `
          <div class="umh-row">
            <span class="umh-label">✦ Context Utilization</span>
            <span class="umh-val">${tokPct}%</span>
          </div>
          <div class="umh-track" style="width: 100%; height: 6px;">
            <div class="umh-bar" style="width: ${Math.min(100, tokPct)}%; background: ${color};"></div>
          </div>
          <div class="umh-row">
            <span class="umh-subtext">~${state.contextTokens.toLocaleString()} / ${(state.contextLimit / 1000).toFixed(0)}k max</span>
            <span class="umh-subtext">${state.turnCount} conversation turns</span>
          </div>
        `;
      }
    } else if (providerType === 'chatgpt') {
      const tokPct = state.contextPct;
      const color = getProgressColor(tokPct);

      if (state.limitReached) {
        if (pillPrimary) pillPrimary.textContent = 'Limit Hit';
        if (pillBar) {
          pillBar.style.width = '100%';
          pillBar.style.background = '#ef4444';
        }
        if (pillSecondary) pillSecondary.textContent = state.limitResetMs ? formatShortCountdown(state.limitResetMs) : 'Waiting';
        if (pillBadge) pillBadge.textContent = '⏳ Auto-Cont';
      } else {
        if (pillPrimary) pillPrimary.textContent = `~${(state.contextTokens / 1000).toFixed(0)}k tok`;
        if (pillBar) {
          pillBar.style.width = `${Math.min(100, tokPct)}%`;
          pillBar.style.background = color;
        }
        if (pillSecondary) pillSecondary.textContent = `${tokPct}% of 128k`;
        if (pillBadge) pillBadge.textContent = `${state.turnCount} turns`;
      }

      if (minimizedText && !state.limitReached) minimizedText.textContent = `${(state.contextTokens / 1000).toFixed(0)}k`;

      if (specificContent) {
        specificContent.innerHTML = `
          <div class="umh-row">
            <span class="umh-label">✺ Window Usage</span>
            <span class="umh-val">${tokPct}%</span>
          </div>
          <div class="umh-track" style="width: 100%; height: 6px;">
            <div class="umh-bar" style="width: ${Math.min(100, tokPct)}%; background: ${color};"></div>
          </div>
          <div class="umh-row">
            <span class="umh-subtext">~${state.contextTokens.toLocaleString()} / 128k</span>
            <span class="umh-subtext">${state.turnCount} turns recorded</span>
          </div>
        `;
      }
    } else {
      // Universal Fallback
      if (pillPrimary) pillPrimary.textContent = `~${(state.contextTokens / 1000).toFixed(1)}k tok`;
      if (pillBar) {
        pillBar.style.width = `${Math.min(100, state.contextPct)}%`;
        pillBar.style.background = currentTheme.accent;
      }
      if (pillSecondary) pillSecondary.textContent = `${state.contextPct}%`;
      if (pillBadge) pillBadge.textContent = `${state.turnCount} turns`;

      if (minimizedText && !state.limitReached) minimizedText.textContent = `${(state.contextTokens / 1000).toFixed(0)}k`;

      if (specificContent) {
        specificContent.innerHTML = `
          <div class="umh-row">
            <span class="umh-label">📊 Session Context</span>
            <span class="umh-val">~${state.contextTokens.toLocaleString()} tok</span>
          </div>
          <div class="umh-row">
            <span class="umh-subtext">Limit: ${(state.contextLimit / 1000).toFixed(0)}k</span>
            <span class="umh-subtext">${state.turnCount} turns</span>
          </div>
        `;
      }
    }
  }

  // -------------------------------------------------------------
  // 10. REAL-TIME MUTATION OBSERVER & ACTIVE COMPLETION MONITOR
  // -------------------------------------------------------------
  let mutationDebounceTimer = null;
  let wasGenerating = false;

  function setupRealtimeStreamObserver() {
    const observer = new MutationObserver(() => {
      // Detect if model is currently generating / streaming
      const stopBtn = document.querySelector('button[aria-label*="Stop" i], button[data-testid*="stop" i], button[title*="Stop" i]');
      const isNowGenerating = !!stopBtn;

      if (isNowGenerating && !wasGenerating) {
        wasGenerating = true;
        state.isGenerating = true;
      } else if (!isNowGenerating && wasGenerating) {
        // Generation completed: take snapshot (safe cached check)
        wasGenerating = false;
        state.isGenerating = false;
        clearTimeout(mutationDebounceTimer);
        mutationDebounceTimer = setTimeout(() => performUsageSnapshot(false), 500);
      } else {
        // Normal typing/scrolling in DOM: calculate tokens and turns LOCALLY, NEVER touch the network!
        clearTimeout(mutationDebounceTimer);
        mutationDebounceTimer = setTimeout(updateDOMOnlyMetrics, 3000);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: false
    });
  }

  function updateDOMOnlyMetrics() {
    try {
      const text = document.body ? document.body.innerText : '';
      state.contextTokens = estimateTokensFromText(text);
      state.contextPct = Math.min(100, ((state.contextTokens / state.contextLimit) * 100)).toFixed(1);

      if (providerType === 'claude') {
        state.model = ClaudeAdapter.detectModel();
        const messageNodes = document.querySelectorAll('[data-testid="user-message"], .font-user-message');
        state.turnCount = messageNodes.length || Math.max(0, Math.round(document.querySelectorAll('p').length / 4));
      } else if (providerType === 'gemini') {
        state.model = GeminiAdapter.detectModel();
        const userTurns = document.querySelectorAll('user-query, .query-content, [data-test-id="user-query"]');
        state.turnCount = userTurns.length || 0;
      } else if (providerType === 'chatgpt') {
        state.model = ChatGPTAdapter.detectModel();
        const userMessages = document.querySelectorAll('[data-message-author-role="user"]');
        state.turnCount = userMessages.length;
      }

      const domLimit = scanPageForLimitBanner();
      if (domLimit.limitFound) {
        state.limitReached = true;
        state.limitReason = domLimit.reason;
        if (domLimit.resetTime) state.limitResetMs = domLimit.resetTime;
      }

      updateHUDInterface();
    } catch (e) {}
  }

  // -------------------------------------------------------------
  // 11. SECOND-BY-SECOND TICKER & AUTO-CONTINUE EXECUTION CLOCK
  // -------------------------------------------------------------
  setInterval(() => {
    // 1. Ticking countdown for rate limit / auto-continue
    if (state.limitReached) {
      const countdownText = document.getElementById('umh-countdown-text');
      const pillSecondary = document.getElementById('umh-pill-secondary');
      
      if (state.limitResetMs) {
        const remainingMs = state.limitResetMs - Date.now();
        const formatted = formatCountdown(state.limitResetMs);
        if (countdownText) countdownText.textContent = formatted;
        if (pillSecondary) pillSecondary.textContent = formatShortCountdown(state.limitResetMs);

        // Check if countdown expired!
        if (remainingMs <= 0 && !state.autoContinueExecuted) {
          if (autoContinueEnabled) {
            console.log('[Unified AI Monitor] Countdown reached zero! Executing timer-based auto-continue…');
            executeAutoContinueNow();
          } else {
            console.log('[Unified AI Monitor] Countdown reached zero, but auto-continue is disabled by user.');
            state.limitReached = false;
            performUsageSnapshot(false);
          }
        }
      }
    } else if (providerType === 'claude' && state.sessionResetMs) {
      // Normal rolling session reset countdown
      const pillSecondary = document.getElementById('umh-pill-secondary');
      if (pillSecondary && !isCardExpanded) {
        pillSecondary.textContent = formatShortCountdown(state.sessionResetMs);
      }
    }
  }, 1000);

  // -------------------------------------------------------------
  // 12. PROMPT SUBMISSION LISTENER
  // -------------------------------------------------------------
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      const target = e.target;
      if (target && (target.getAttribute('contenteditable') === 'true' || target.tagName === 'TEXTAREA')) {
        registerPromptActivity();
      }
    }
  }, true);

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button[aria-label*="Send" i], button[data-testid*="send" i], button[title*="Send" i]');
    if (btn) {
      registerPromptActivity();
    }
  }, true);

  // Expose API on window
  window.__AI_USAGE_MONITOR__ = {
    refresh: () => performUsageSnapshot(true),
    executeAutoContinue: executeAutoContinueNow,
    getState: () => ({ ...state })
  };

  // Bootstrap
  setTimeout(() => {
    ensureHUD();
    performUsageSnapshot(false);
    setupRealtimeStreamObserver();
  }, 1000);

  // Periodic fallback refresh every 120 seconds (gentle, zero-spam cadence)
  setInterval(() => performUsageSnapshot(false), 120000);
})();
