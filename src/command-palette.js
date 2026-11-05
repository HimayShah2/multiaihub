/**
 * MultiAI Hub — Command Palette & Global Shortcut Engine
 * Production-grade vanilla JS module providing:
 * - Ctrl+K / Cmd+K global Command Palette
 * - Fuzzy search across open sessions and actions
 * - Tab switching (Ctrl+1..9, Ctrl+Tab)
 * - Power user hotkeys (Ctrl+T, Ctrl+W, Ctrl+R, Ctrl+Shift+R, Ctrl+B, Ctrl+\)
 * - Safe input typing isolation & webview pointer-event management
 */

(function () {
  'use strict';

  // State
  let isPaletteOpen = false;
  let activeQuery = '';
  let selectedIndex = 0;
  let selectableItems = []; // Flat array of currently rendered selectable items

  // DOM element references
  let backdropEl = null;
  let modalEl = null;
  let searchInputEl = null;
  let resultsContainerEl = null;
  let footerCountEl = null;
  let closeBtnEl = null;

  // Track previous active element before opening palette
  let previousFocusedElement = null;

  // ================= Helpers & Hub Accessors =================

  function getLiveAccounts() {
    if (window.hubAPI && typeof window.hubAPI.getAccounts === 'function') {
      try {
        const accs = window.hubAPI.getAccounts();
        if (Array.isArray(accs)) return accs;
      } catch (e) {}
    }
    if (Array.isArray(window.accounts)) {
      return window.accounts;
    }
    // DOM scraping fallback
    const items = document.querySelectorAll('#session-list .session-item');
    const list = [];
    items.forEach((el, idx) => {
      const id = el.dataset.id;
      const label = el.querySelector('.session-label')?.textContent || `Session #${idx + 1}`;
      const dot = el.querySelector('.session-dot');
      const color = dot ? (dot.style.backgroundColor || dot.style.background) : '#60a5fa';
      list.push({ id, label, service: 'custom', color });
    });
    return list;
  }

  function getLiveActiveId() {
    if (window.hubAPI && typeof window.hubAPI.getActiveId === 'function') {
      try {
        return window.hubAPI.getActiveId();
      } catch (e) {}
    }
    if (window.activeId) return window.activeId;
    const activeEl = document.querySelector('#session-list .session-item.active');
    return activeEl ? activeEl.dataset.id : null;
  }

  function getServicesMap() {
    if (window.hubAPI && typeof window.hubAPI.getServices === 'function') {
      try {
        const s = window.hubAPI.getServices();
        if (s) return s;
      } catch (e) {}
    }
    if (window.SERVICES) return window.SERVICES;
    return {
      claude:      { label: 'Claude',          color: '#D97757' },
      gemini:      { label: 'Gemini',          color: '#4E8FF7' },
      deepseek:    { label: 'DeepSeek',        color: '#3FBF8F' },
      chatgpt:     { label: 'ChatGPT',         color: '#8FD9C4' },
      perplexity:  { label: 'Perplexity',      color: '#2FB6A6' },
      mistral:     { label: 'Mistral Le Chat', color: '#FF7B00' },
      poe:         { label: 'Poe',             color: '#B98CFF' },
      huggingchat: { label: 'HuggingChat',     color: '#FFD21E' },
      qwen:        { label: 'Qwen',            color: '#7C6BFF' },
      custom:      { label: 'Custom URL',      color: '#8A8D98' }
    };
  }

  function getActiveWebview() {
    const activeId = getLiveActiveId();
    if (activeId) {
      const wv = document.querySelector(`#webview-host webview[data-id="${activeId}"]`);
      if (wv) return wv;
    }
    return document.querySelector('#webview-host webview.active');
  }

  function performSwitchTo(id) {
    if (window.hubAPI && typeof window.hubAPI.switchTo === 'function') {
      window.hubAPI.switchTo(id);
      return;
    }
    if (typeof window.switchTo === 'function') {
      window.switchTo(id);
      return;
    }
    // DOM fallback
    const item = document.querySelector(`#session-list .session-item[data-id="${id}"]`);
    if (item) item.click();
  }

  function setWebviewsPointerEvents(enabled) {
    document.querySelectorAll('webview').forEach(wv => {
      wv.style.pointerEvents = enabled ? '' : 'none';
    });
  }

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function isTypingContext(target) {
    if (!target) return false;
    // The palette search input itself is managed separately
    if (target.id === 'command-palette-input') return false;

    const tag = target.tagName ? target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    return false;
  }

  // ================= Item Catalog Definition =================

  function getTabItems() {
    const accounts = getLiveAccounts();
    const activeId = getLiveActiveId();
    const services = getServicesMap();

    return accounts.map((acc, index) => {
      const svc = services[acc.service] || { label: acc.service || 'AI', color: '#60a5fa' };
      const isActive = acc.id === activeId;
      const shortcut = index < 9 ? `Ctrl+${index + 1}` : undefined;
      const groupNote = acc.group ? ` • Group: ${acc.group}` : '';

      return {
        id: `tab-${acc.id}`,
        type: 'tab',
        category: 'Tabs / Open Sessions',
        title: acc.label || `${svc.label} #${index + 1}`,
        desc: `Switch to ${svc.label}${groupNote} (Tab #${index + 1})`,
        serviceLabel: svc.label,
        icon: {
          type: 'dot',
          color: svc.color || '#60a5fa',
          letter: (svc.label || 'A').slice(0, 1).toUpperCase()
        },
        shortcut: shortcut,
        badge: isActive ? 'Active' : (acc.pinnedSplit ? 'Split' : null),
        keywords: [
          'tab', 'session', 'account', 'switch',
          svc.label.toLowerCase(),
          (acc.label || '').toLowerCase(),
          acc.group ? acc.group.toLowerCase() : '',
          `tab ${index + 1}`,
          `ctrl+${index + 1}`,
          acc.service || ''
        ].filter(Boolean),
        action: () => {
          performSwitchTo(acc.id);
        }
      };
    });
  }

  function getCommandItems() {
    return [
      {
        id: 'cmd-chrome-login',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Sign in with Chrome (Bypass Google security)',
        desc: 'Launch real Chrome to authenticate and bypass embedded browser block',
        icon: { type: 'symbol', char: '⚡', color: '#60a5fa' },
        shortcut: undefined,
        keywords: ['chrome', 'google', 'login', 'bypass', 'signin', 'auth', 'botguard', 'oauth', 'google bridge'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.handleChromeLoginAction === 'function') {
            window.hubAPI.handleChromeLoginAction();
          } else if (typeof window.handleChromeLoginAction === 'function') {
            window.handleChromeLoginAction();
          } else {
            document.getElementById('google-bridge-ribbon-btn')?.click() ||
            document.getElementById('google-assist-launch-btn')?.click() ||
            document.getElementById('chrome-login-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-toggle-split',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Toggle Split View',
        desc: 'Tile up to 4 sessions side by side for simultaneous comparison',
        icon: { type: 'symbol', char: '⊞', color: '#818cf8' },
        shortcut: 'Ctrl+\\',
        keywords: ['split', 'view', 'grid', 'side by side', 'tile', 'dual', 'quad', 'multiview'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.toggleSplitMode === 'function') {
            window.hubAPI.toggleSplitMode();
          } else if (typeof window.toggleSplitMode === 'function') {
            window.toggleSplitMode();
          } else {
            document.getElementById('split-view-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-toggle-broadcast',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Toggle Broadcast Bar',
        desc: 'Send a single prompt across multiple or all open AI sessions',
        icon: { type: 'symbol', char: '⇶', color: '#38bdf8' },
        shortcut: 'Ctrl+B',
        keywords: ['broadcast', 'bar', 'prompt all', 'multicast', 'all tabs', 'send to all', 'sync'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.toggleBroadcastBar === 'function') {
            window.hubAPI.toggleBroadcastBar();
          } else if (typeof window.toggleBroadcastBar === 'function') {
            window.toggleBroadcastBar();
          } else {
            document.getElementById('broadcast-toggle-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-compare-outputs',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Compare AI Outputs (Diff & Consensus)',
        desc: 'Compare responses side-by-side between models with visual diff & consensus highlights',
        icon: { type: 'symbol', char: '⚖', color: '#818cf8' },
        shortcut: 'Ctrl+Alt+D',
        keywords: ['compare', 'diff', 'consensus', 'side by side', 'similarity', 'agreement', 'cross model', 'eval', 'comparator'],
        action: () => {
          if (window.DiffComparator && typeof window.DiffComparator.openComparisonModal === 'function') {
            window.DiffComparator.openComparisonModal();
          } else {
            document.getElementById('diff-compare-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-ai-pipeline',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Multi-Model AI Pipeline Engine',
        desc: 'Chain automated multi-agent reasoning across Claude, Gemini, ChatGPT & DeepSeek',
        icon: { type: 'symbol', char: '🔗', color: '#818cf8' },
        shortcut: 'Alt+O',
        keywords: ['pipeline', 'chain', 'multi-model', 'orchestrate', 'multi-agent', 'consensus', 'workflow', 'ideate'],
        action: () => {
          if (window.AIPipeline && typeof window.AIPipeline.openPipelineModal === 'function') {
            window.AIPipeline.openPipelineModal();
          } else {
            document.getElementById('ai-pipeline-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-context-visualizer',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Context Window Gauge & Token Heatmap',
        desc: 'Inspect token composition, attention fidelity, and smart truncation warnings across tabs',
        icon: { type: 'symbol', char: '🎛️', color: '#10b981' },
        shortcut: undefined,
        keywords: ['context', 'token', 'heatmap', 'gauge', 'meter', 'truncation', 'window', 'usage', 'limits', 'prune', 'compact'],
        action: () => {
          if (window.ContextVisualizer && typeof window.ContextVisualizer.openContextModal === 'function') {
            window.ContextVisualizer.openContextModal();
          }
        }
      },
      {
        id: 'cmd-context-compactor',
        type: 'command',
        category: 'Commands & Actions',
        title: '⚡ Context Compactor (Executive Distillation)',
        desc: 'Inject distillation prompt to synthesize conversation memory before context exhaustion',
        icon: { type: 'symbol', char: '⚡', color: '#f59e0b' },
        shortcut: undefined,
        keywords: ['compact', 'distill', 'summarize', 'prune', 'compress', 'context', 'tokens', 'memory'],
        action: () => {
          if (window.ContextVisualizer && typeof window.ContextVisualizer.compactContext === 'function') {
            window.ContextVisualizer.compactContext();
          }
        }
      },
      {
        id: 'cmd-open-capsules',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Open Capsule Hub',
        desc: 'Browse, manage, and inject reusable context capsules & prompt memory',
        icon: { type: 'symbol', char: '💊', color: '#f43f5e' },
        shortcut: undefined,
        keywords: ['capsule', 'hub', 'drawer', 'context', 'prompt', 'memory', 'tilantra', 'transfer'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.openCapsuleDrawer === 'function') {
            window.hubAPI.openCapsuleDrawer(true);
          } else if (typeof window.openCapsuleDrawer === 'function') {
            window.openCapsuleDrawer();
          } else if (typeof window.toggleCapsuleDrawer === 'function') {
            window.toggleCapsuleDrawer(true);
          } else {
            const drawer = document.getElementById('capsule-drawer');
            if (drawer && drawer.classList.contains('hidden')) {
              document.getElementById('capsule-hub-btn')?.click();
            }
          }
        }
      },
      {
        id: 'cmd-chat-search',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Full-Text Chat Search & Archive',
        desc: 'Instant cross-session search across Claude, Gemini, ChatGPT, DeepSeek, and exported chats',
        icon: { type: 'symbol', char: '🔍', color: '#60a5fa' },
        shortcut: 'Ctrl+Shift+F',
        keywords: ['search', 'find', 'history', 'chat', 'archive', 'messages', 'transcripts', 'offline', 'full text'],
        action: () => {
          if (window.ChatSearch && typeof window.ChatSearch.openSearchModal === 'function') {
            window.ChatSearch.openSearchModal();
          } else {
            document.getElementById('chat-search-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-media-snippet',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Open Code Snippet & Bundler',
        desc: 'Format code, bundle multiple files, and 1-click inject into active AI chat',
        icon: { type: 'symbol', char: '💻', color: '#60a5fa' },
        shortcut: 'Ctrl+Shift+V',
        keywords: ['snippet', 'code', 'bundle', 'multi file', 'format', 'paste', 'inject', 'media', 'screenshot'],
        action: () => {
          if (window.MediaSnippet && typeof window.MediaSnippet.openSnippetModal === 'function') {
            window.MediaSnippet.openSnippetModal();
          } else {
            document.getElementById('media-snippet-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-capture-active',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Capture Active Session',
        desc: '1-Click scrape & package current conversation into an AI context capsule',
        icon: { type: 'symbol', char: '⚡', color: '#eab308' },
        shortcut: undefined,
        keywords: ['capture', 'snapshot', 'extract', 'save context', 'thread', 'capsule', 'scrape'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.quickCaptureActive === 'function') {
            window.hubAPI.quickCaptureActive();
          } else if (typeof window.quickCaptureActive === 'function') {
            window.quickCaptureActive();
          } else if (typeof window.quickCaptureActiveTab === 'function') {
            window.quickCaptureActiveTab();
          } else {
            document.getElementById('quick-capture-btn')?.click() ||
            document.getElementById('drawer-quick-capture-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-reload-tab',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Reload Tab',
        desc: 'Reload the active session webview page',
        icon: { type: 'symbol', char: '⟳', color: '#a78bfa' },
        shortcut: 'Ctrl+R',
        keywords: ['reload', 'refresh', 'active', 'tab', 'restart', 'webview'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.reloadActiveTab === 'function') {
            window.hubAPI.reloadActiveTab();
          } else {
            document.getElementById('reload-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-hard-reload-tab',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Hard Reload Tab (Bypass Cache)',
        desc: 'Force reload the active webview ignoring cache',
        icon: { type: 'symbol', char: '⟲', color: '#c084fc' },
        shortcut: 'Ctrl+Shift+R',
        keywords: ['hard reload', 'force reload', 'ignore cache', 'bypass cache', 'clear page cache'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.hardReloadActiveTab === 'function') {
            window.hubAPI.hardReloadActiveTab();
          } else {
            const wv = getActiveWebview();
            if (wv) {
              if (typeof wv.reloadIgnoringCache === 'function') wv.reloadIgnoringCache();
              else wv.reload();
            }
          }
        }
      },
      {
        id: 'cmd-open-devtools',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Open DevTools for Tab',
        desc: 'Open Chrome developer tools inspector for active webview',
        icon: { type: 'symbol', char: '🔍', color: '#38bdf8' },
        shortcut: undefined,
        keywords: ['devtools', 'inspect', 'console', 'debug', 'f12', 'developer tools'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.openDevTools === 'function') {
            window.hubAPI.openDevTools();
          } else {
            document.getElementById('inspect-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-toggle-dark',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Toggle Dark Mode',
        desc: 'Toggle forced dark theme styling on active tab',
        icon: { type: 'symbol', char: '◐', color: '#cbd5e1' },
        shortcut: undefined,
        keywords: ['dark', 'mode', 'theme', 'invert', 'force dark', 'night', 'colors'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.toggleDarkMode === 'function') {
            window.hubAPI.toggleDarkMode();
          } else {
            document.getElementById('dark-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-toggle-pin',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Set / Toggle PIN Lock',
        desc: 'Protect or unlock active session with a local privacy PIN',
        icon: { type: 'symbol', char: '🔒', color: '#fbbf24' },
        shortcut: undefined,
        keywords: ['lock', 'pin', 'password', 'security', 'protect', 'unlock', 'privacy'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.togglePinLock === 'function') {
            window.hubAPI.togglePinLock();
          } else {
            document.getElementById('lock-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-export-chat',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Export Chat to Markdown',
        desc: 'Scrape messages and export full conversation transcript as .md file',
        icon: { type: 'symbol', char: '⬇', color: '#4ade80' },
        shortcut: undefined,
        keywords: ['export', 'markdown', 'chat', 'transcript', 'download', 'save transcript', 'md'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.exportChat === 'function') {
            window.hubAPI.exportChat();
          } else {
            document.getElementById('export-chat-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-duplicate-session',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Duplicate Session',
        desc: 'Create a new tab sharing the current login session partition',
        icon: { type: 'symbol', char: '⧉', color: '#60a5fa' },
        shortcut: undefined,
        keywords: ['duplicate', 'clone', 'copy', 'linked tab', 'same login', 'share partition'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.duplicateSession === 'function') {
            window.hubAPI.duplicateSession();
          } else {
            document.getElementById('duplicate-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-rename-session',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Rename Session',
        desc: 'Change the display label of the active session',
        icon: { type: 'symbol', char: '✎', color: '#f59e0b' },
        shortcut: undefined,
        keywords: ['rename', 'label', 'title', 'edit name', 'name', 'tab name'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.renameSession === 'function') {
            window.hubAPI.renameSession();
          } else {
            document.getElementById('rename-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-add-session',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Add New Session',
        desc: 'Add a new isolated AI chat account (Claude, Gemini, DeepSeek, etc.)',
        icon: { type: 'symbol', char: '➕', color: '#22c55e' },
        shortcut: 'Ctrl+T',
        keywords: ['add', 'new', 'create', 'session', 'account', 'tab', 'service'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.addSession === 'function') {
            window.hubAPI.addSession();
          } else {
            document.getElementById('add-account-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-session-health',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Session Health Diagnostics & Snapshots',
        desc: 'Live health status, BotGuard recovery, and automated workspace backup points',
        icon: { type: 'symbol', char: '🩺', color: '#10b981' },
        shortcut: undefined,
        keywords: ['health', 'session health', 'diagnostics', 'backup', 'snapshot', 'restore', 'botguard', 'fix', 'recovery', 'status', 'test'],
        action: () => {
          if (window.SessionHealth && typeof window.SessionHealth.openHealthDashboard === 'function') {
            window.SessionHealth.openHealthDashboard();
          } else {
            document.getElementById('sidebar-health-indicator')?.click();
          }
        }
      },
      {
        id: 'cmd-clear-google-cache',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Clear Google Auth Cache',
        desc: 'Wipe BotGuard tracking cookies to reset Google block status',
        icon: { type: 'symbol', char: '🧹', color: '#f97316' },
        shortcut: undefined,
        keywords: ['clear', 'cache', 'google', 'auth', 'botguard', 'reset block', 'cookies', 'wipe'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.clearGoogleCache === 'function') {
            window.hubAPI.clearGoogleCache();
          } else if (typeof window.handleClearGoogleBlockCache === 'function') {
            window.handleClearGoogleBlockCache();
          } else {
            document.getElementById('clean-google-cache-btn')?.click() ||
            document.getElementById('google-assist-clear-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-sign-out-clear',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Sign Out & Clear Session',
        desc: 'Clear cookies and local storage for this session partition',
        icon: { type: 'symbol', char: '⎋', color: '#ef4444' },
        shortcut: undefined,
        keywords: ['sign out', 'wipe', 'logout', 'clear session', 'delete cookies', 'reset partition'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.wipeSession === 'function') {
            window.hubAPI.wipeSession();
          } else {
            document.getElementById('wipe-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-remove-session',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Remove Session',
        desc: 'Remove active session tab from sidebar (keeps saved data on disk)',
        icon: { type: 'symbol', char: '✕', color: '#ef4444' },
        shortcut: 'Ctrl+W',
        keywords: ['remove', 'close', 'delete', 'tab', 'session', 'kill'],
        action: () => {
          if (window.hubAPI && typeof window.hubAPI.removeSession === 'function') {
            window.hubAPI.removeSession();
          } else {
            document.getElementById('remove-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-import-cookies',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Import Cookies / Session',
        desc: 'Import session cookies from JSON or Cookie-Editor header string',
        icon: { type: 'symbol', char: '🍪', color: '#d97706' },
        shortcut: undefined,
        keywords: ['cookie', 'import', 'session', 'extension', 'json', 'paste cookies'],
        action: () => {
          document.getElementById('import-cookie-btn')?.click();
        }
      },
      {
        id: 'cmd-import-accounts',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Import Accounts (JSON)',
        desc: 'Import accounts list from an exported JSON file',
        icon: { type: 'symbol', char: '⇩', color: '#60a5fa' },
        shortcut: undefined,
        keywords: ['import', 'accounts', 'json', 'backup', 'restore'],
        action: () => {
          document.getElementById('import-btn')?.click();
        }
      },
      {
        id: 'cmd-export-accounts',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Export Accounts (JSON)',
        desc: 'Save account URLs, labels, and groups to a JSON file',
        icon: { type: 'symbol', char: '⇧', color: '#38bdf8' },
        shortcut: undefined,
        keywords: ['export', 'accounts', 'json', 'backup', 'save'],
        action: () => {
          document.getElementById('export-btn')?.click();
        }
      },
      {
        id: 'cmd-toggle-zen',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Toggle Zen Focus Mode',
        desc: 'Collapse sidebar into 48px icon-only bar for 100% chat real estate',
        icon: { type: 'symbol', char: '⛶', color: '#60a5fa' },
        shortcut: 'F11',
        keywords: ['zen', 'focus', 'collapse', 'sidebar', 'full width', 'fullscreen', 'maximize', 'hide sidebar'],
        action: () => {
          if (window.ThemeEngine) {
            window.ThemeEngine.toggleZenMode();
          } else {
            document.getElementById('zen-mode-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-theme-settings',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Theme & Workspace Appearance',
        desc: 'Customize theme presets, accent highlights, density, and Zen mode',
        icon: { type: 'symbol', char: '🎨', color: '#a855f7' },
        shortcut: undefined,
        keywords: ['theme', 'appearance', 'palette', 'color', 'accent', 'density', 'font scale', 'customize'],
        action: () => {
          if (window.ThemeEngine) {
            window.ThemeEngine.openSettings();
          } else {
            document.getElementById('theme-settings-btn')?.click();
          }
        }
      },
      {
        id: 'cmd-theme-oled',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Switch Theme: OLED Pitch Black',
        desc: 'Pure #000000 canvas with high-contrast borders and neon accents',
        icon: { type: 'symbol', char: '🌑', color: '#38bdf8' },
        shortcut: undefined,
        keywords: ['theme', 'oled', 'pitch black', 'zero bleed', 'pure black'],
        action: () => {
          if (window.ThemeEngine) window.ThemeEngine.setTheme('oled');
        }
      },
      {
        id: 'cmd-theme-obsidian',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Switch Theme: Obsidian Dark',
        desc: 'Deep slate & navy canvas with cobalt blue accent (Default)',
        icon: { type: 'symbol', char: '🔷', color: '#60a5fa' },
        shortcut: undefined,
        keywords: ['theme', 'obsidian', 'default', 'slate', 'dark'],
        action: () => {
          if (window.ThemeEngine) window.ThemeEngine.setTheme('obsidian');
        }
      },
      {
        id: 'cmd-theme-tokyo',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Switch Theme: Tokyo Midnight Indigo',
        desc: 'Dark violet-indigo backdrop with electric purple accent',
        icon: { type: 'symbol', char: '🌆', color: '#818cf8' },
        shortcut: undefined,
        keywords: ['theme', 'tokyo', 'midnight', 'indigo', 'violet', 'purple'],
        action: () => {
          if (window.ThemeEngine) window.ThemeEngine.setTheme('tokyo');
        }
      },
      {
        id: 'cmd-theme-cyber',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Switch Theme: Cyberpunk Emerald',
        desc: 'Sleek terminal dark with matrix green accent',
        icon: { type: 'symbol', char: '🟩', color: '#34d399' },
        shortcut: undefined,
        keywords: ['theme', 'cyberpunk', 'emerald', 'matrix', 'green', 'terminal'],
        action: () => {
          if (window.ThemeEngine) window.ThemeEngine.setTheme('cyber');
        }
      },
      {
        id: 'cmd-theme-nord',
        type: 'command',
        category: 'Commands & Actions',
        title: 'Switch Theme: Nordic Slate',
        desc: 'Elegant Scandinavian charcoal and ice-blue accent',
        icon: { type: 'symbol', char: '❄️', color: '#38bdf8' },
        shortcut: undefined,
        keywords: ['theme', 'nordic', 'nord', 'slate', 'ice blue', 'charcoal'],
        action: () => {
          if (window.ThemeEngine) window.ThemeEngine.setTheme('nord');
        }
      }
    ];
  }

  // ================= Fuzzy Search Algorithm =================

  function fuzzySubsequence(haystack, needle) {
    let hIdx = 0;
    let nIdx = 0;
    while (hIdx < haystack.length && nIdx < needle.length) {
      if (haystack[hIdx] === needle[nIdx]) {
        nIdx++;
      }
      hIdx++;
    }
    return nIdx === needle.length;
  }

  function calculateScore(item, query) {
    if (!query) return item.type === 'tab' ? 100 : 50;

    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let totalScore = 0;

    const titleLower = (item.title || '').toLowerCase();
    const descLower = (item.desc || '').toLowerCase();
    const shortcutLower = (item.shortcut || '').toLowerCase().replace(/\s+/g, '');
    const serviceLower = (item.serviceLabel || '').toLowerCase();

    for (const token of tokens) {
      let tokenScore = 0;
      const cleanToken = token.replace(/\s+/g, '');

      // 1. Exact match on title
      if (titleLower === token) {
        tokenScore = Math.max(tokenScore, 300);
      }
      // 2. Title starts with token
      else if (titleLower.startsWith(token)) {
        tokenScore = Math.max(tokenScore, 200);
      }
      // 3. Word boundary in title
      else if (new RegExp(`\\b${escapeRegExp(token)}`, 'i').test(titleLower)) {
        tokenScore = Math.max(tokenScore, 150);
      }
      // 4. Substring in title
      else if (titleLower.includes(token)) {
        tokenScore = Math.max(tokenScore, 100);
      }
      // 5. Shortcut match
      else if (shortcutLower && (shortcutLower.includes(cleanToken) || cleanToken.includes(shortcutLower))) {
        tokenScore = Math.max(tokenScore, 120);
      }
      // 6. Service name match
      else if (serviceLower && serviceLower.includes(token)) {
        tokenScore = Math.max(tokenScore, 90);
      }
      // 7. Keyword match
      else if (item.keywords && item.keywords.some(k => k.includes(token))) {
        tokenScore = Math.max(tokenScore, 80);
      }
      // 8. Description match
      else if (descLower.includes(token)) {
        tokenScore = Math.max(tokenScore, 50);
      }
      // 9. Fuzzy subsequence match on title
      else if (fuzzySubsequence(titleLower, token)) {
        tokenScore = Math.max(tokenScore, 40);
      } else {
        // Token matched nowhere: whole item is not a match
        return 0;
      }

      totalScore += tokenScore;
    }

    // Give tabs a subtle natural priority
    if (item.type === 'tab') totalScore += 10;
    if (item.badge === 'Active') totalScore += 5;

    return totalScore;
  }

  function highlightMatches(text, query) {
    if (!query || !text) return escapeHTML(text);
    const tokens = query.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return escapeHTML(text);

    const pattern = tokens.map(t => escapeRegExp(t)).join('|');
    const regex = new RegExp(`(${pattern})`, 'gi');
    const escaped = escapeHTML(text);
    return escaped.replace(regex, '<mark class="cp-match">$1</mark>');
  }

  // ================= DOM Injection & Setup =================

  function ensureStyles() {
    if (!document.querySelector('link[href*="command-palette.css"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'command-palette.css';
      document.head.appendChild(link);
    }
  }

  function ensureDOM() {
    if (document.getElementById('command-palette-backdrop')) {
      backdropEl = document.getElementById('command-palette-backdrop');
      modalEl = document.getElementById('command-palette-modal');
      searchInputEl = document.getElementById('command-palette-input');
      resultsContainerEl = document.getElementById('command-palette-results');
      footerCountEl = document.getElementById('command-palette-count');
      closeBtnEl = document.getElementById('command-palette-close-btn');
      return;
    }

    ensureStyles();

    const backdrop = document.createElement('div');
    backdrop.id = 'command-palette-backdrop';
    backdrop.className = 'command-palette-backdrop hidden';
    backdrop.setAttribute('aria-hidden', 'true');

    backdrop.innerHTML = `
      <div id="command-palette-modal" class="command-palette-modal" role="dialog" aria-modal="true" aria-label="Command Palette">
        <div class="cp-header">
          <span class="cp-search-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
          </span>
          <input
            id="command-palette-input"
            class="cp-input"
            type="text"
            placeholder="Type a command or search sessions… (Ctrl+K)"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="off"
            spellcheck="false"
          />
          <button id="command-palette-close-btn" class="cp-esc-pill" title="Close (Esc)">Esc</button>
        </div>
        <div id="command-palette-results" class="cp-results" role="listbox"></div>
        <div class="cp-footer">
          <div class="cp-footer-shortcuts">
            <span class="cp-footer-item"><kbd class="cp-kbd">↑</kbd><kbd class="cp-kbd">↓</kbd> <span>to navigate</span></span>
            <span class="cp-footer-item"><kbd class="cp-kbd">↵</kbd> <span>to select</span></span>
            <span class="cp-footer-item"><kbd class="cp-kbd">Esc</kbd> <span>to close</span></span>
          </div>
          <div class="cp-footer-meta">
            <span id="command-palette-count" class="cp-count"></span>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    backdropEl = backdrop;
    modalEl = document.getElementById('command-palette-modal');
    searchInputEl = document.getElementById('command-palette-input');
    resultsContainerEl = document.getElementById('command-palette-results');
    footerCountEl = document.getElementById('command-palette-count');
    closeBtnEl = document.getElementById('command-palette-close-btn');

    // Backdrop click outside to close
    backdropEl.addEventListener('mousedown', (e) => {
      if (e.target === backdropEl) {
        closeCommandPalette();
      }
    });

    closeBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCommandPalette();
    });

    // Real-time search filter
    searchInputEl.addEventListener('input', (e) => {
      activeQuery = e.target.value;
      selectedIndex = 0;
      renderItems();
    });
  }

  // ================= Rendering & Selection Engine =================

  function renderItems() {
    ensureDOM();
    if (!resultsContainerEl) return;

    const allTabs = getTabItems();
    const allCommands = getCommandItems();

    // Calculate match scores
    const scoredTabs = allTabs
      .map(item => ({ item, score: calculateScore(item, activeQuery) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(x => x.item);

    const scoredCommands = allCommands
      .map(item => ({ item, score: calculateScore(item, activeQuery) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(x => x.item);

    // Build flat selectable items list
    selectableItems = [...scoredTabs, ...scoredCommands];

    // Ensure selectedIndex is in bounds
    if (selectableItems.length === 0) {
      selectedIndex = -1;
    } else if (selectedIndex < 0 || selectedIndex >= selectableItems.length) {
      selectedIndex = 0;
    }

    // Update count footer
    const totalCount = allTabs.length + allCommands.length;
    if (footerCountEl) {
      if (activeQuery.trim()) {
        footerCountEl.textContent = `${selectableItems.length} of ${totalCount} items`;
      } else {
        footerCountEl.textContent = `${totalCount} items available`;
      }
    }

    // Empty state
    if (selectableItems.length === 0) {
      resultsContainerEl.innerHTML = `
        <div class="cp-empty">
          <div class="cp-empty-icon">🔍</div>
          <div class="cp-empty-text">No matching commands or sessions found</div>
          <div class="cp-empty-subtext">Try searching by session name, service, or keyword</div>
        </div>
      `;
      return;
    }

    let html = '';
    let flatIndex = 0;

    // 1. Render Tabs group
    if (scoredTabs.length > 0) {
      html += `
        <div class="cp-section-header">
          <span>Tabs / Open Sessions</span>
          <span class="cp-section-badge">${scoredTabs.length}</span>
        </div>
      `;
      scoredTabs.forEach(item => {
        html += renderItemHTML(item, flatIndex, activeQuery);
        flatIndex++;
      });
    }

    // 2. Render Commands group
    if (scoredCommands.length > 0) {
      html += `
        <div class="cp-section-header">
          <span>Commands &amp; Actions</span>
          <span class="cp-section-badge">${scoredCommands.length}</span>
        </div>
      `;
      scoredCommands.forEach(item => {
        html += renderItemHTML(item, flatIndex, activeQuery);
        flatIndex++;
      });
    }

    resultsContainerEl.innerHTML = html;

    // Attach click and hover listeners to rendered rows
    const renderedElements = resultsContainerEl.querySelectorAll('.cp-item');
    renderedElements.forEach((el) => {
      const idx = parseInt(el.dataset.selectIndex, 10);

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        executeItem(selectableItems[idx]);
      });

      el.addEventListener('mouseenter', () => {
        selectedIndex = idx;
        updateVisualSelection(false);
      });
    });

    updateVisualSelection(true);
  }

  function renderItemHTML(item, index, query) {
    const isSelected = index === selectedIndex;
    const titleHighlighted = highlightMatches(item.title, query);
    const descHighlighted = highlightMatches(item.desc, query);

    let iconHTML = '';
    if (item.icon && item.icon.type === 'dot') {
      iconHTML = `<div class="cp-item-icon" style="background: ${escapeHTML(item.icon.color)};">${escapeHTML(item.icon.letter || '')}</div>`;
    } else if (item.icon && item.icon.type === 'symbol') {
      iconHTML = `<div class="cp-item-icon-symbol" style="${item.icon.color ? `color: ${escapeHTML(item.icon.color)};` : ''}">${escapeHTML(item.icon.char || '')}</div>`;
    }

    let badgeHTML = '';
    if (item.badge === 'Active') {
      badgeHTML = `<span class="cp-item-active-badge">Active</span>`;
    } else if (item.badge === 'Split') {
      badgeHTML = `<span class="cp-item-split-badge">Split</span>`;
    }

    let shortcutHTML = '';
    if (item.shortcut) {
      shortcutHTML = `<div class="cp-item-shortcut"><kbd class="cp-kbd">${escapeHTML(item.shortcut)}</kbd></div>`;
    }

    return `
      <div
        class="cp-item${isSelected ? ' selected' : ''}"
        role="option"
        aria-selected="${isSelected ? 'true' : 'false'}"
        data-select-index="${index}"
      >
        ${iconHTML}
        <div class="cp-item-body">
          <div class="cp-item-top">
            <span class="cp-item-title">${titleHighlighted}</span>
            ${badgeHTML}
          </div>
          <div class="cp-item-desc">${descHighlighted}</div>
        </div>
        ${shortcutHTML}
      </div>
    `;
  }

  function updateVisualSelection(scrollIntoView) {
    if (!resultsContainerEl) return;
    const items = resultsContainerEl.querySelectorAll('.cp-item');
    items.forEach((el) => {
      const idx = parseInt(el.dataset.selectIndex, 10);
      const isSelected = idx === selectedIndex;
      el.classList.toggle('selected', isSelected);
      el.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      if (isSelected && scrollIntoView) {
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function selectNext() {
    if (selectableItems.length === 0) return;
    selectedIndex = (selectedIndex + 1) % selectableItems.length;
    updateVisualSelection(true);
  }

  function selectPrev() {
    if (selectableItems.length === 0) return;
    selectedIndex = (selectedIndex - 1 + selectableItems.length) % selectableItems.length;
    updateVisualSelection(true);
  }

  function executeSelected() {
    if (selectableItems.length === 0 || selectedIndex < 0 || selectedIndex >= selectableItems.length) return;
    const item = selectableItems[selectedIndex];
    executeItem(item);
  }

  function executeItem(item) {
    if (!item) return;
    closeCommandPalette();
    // Allow palette close transition before executing action
    setTimeout(() => {
      try {
        if (typeof item.action === 'function') {
          item.action();
        }
      } catch (err) {
        console.error('Command Palette action failed:', err);
      }
    }, 40);
  }

  // ================= Open / Close Lifecycle =================

  function openCommandPalette() {
    ensureDOM();
    if (isPaletteOpen) return;

    // Dismiss more actions dropdown if open
    const moreMenu = document.getElementById('more-actions-menu');
    if (moreMenu && !moreMenu.classList.contains('hidden')) {
      moreMenu.classList.add('hidden');
      document.getElementById('more-actions-backdrop')?.classList.add('hidden');
      document.getElementById('more-actions-btn')?.classList.remove('toggled');
    }

    previousFocusedElement = document.activeElement;
    isPaletteOpen = true;

    // Crucial Electron fix: webview tags swallow mouse and keyboard events if pointerEvents is enabled
    setWebviewsPointerEvents(false);

    activeQuery = '';
    selectedIndex = 0;
    if (searchInputEl) searchInputEl.value = '';

    renderItems();

    backdropEl.classList.remove('hidden');
    backdropEl.setAttribute('aria-hidden', 'false');

    requestAnimationFrame(() => {
      if (searchInputEl) {
        searchInputEl.focus();
        searchInputEl.select();
      }
    });
  }

  function closeCommandPalette() {
    if (!isPaletteOpen) return;
    isPaletteOpen = false;

    if (backdropEl) {
      backdropEl.classList.add('hidden');
      backdropEl.setAttribute('aria-hidden', 'true');
    }

    // Restore pointer events to all webviews
    setWebviewsPointerEvents(true);

    // Return focus if appropriate
    if (previousFocusedElement && typeof previousFocusedElement.focus === 'function') {
      try { previousFocusedElement.focus(); } catch (e) {}
    }
  }

  function toggleCommandPalette() {
    if (isPaletteOpen) {
      closeCommandPalette();
    } else {
      openCommandPalette();
    }
  }

  // ================= Global Keyboard Shortcut Engine =================

  function handleGlobalKeyDown(e) {
    const mod = e.ctrlKey || e.metaKey;
    const isShift = e.shiftKey;
    const key = e.key;

    // 1. Ctrl+K / Cmd+K: Global trigger (Always works anywhere!)
    if (mod && (key === 'k' || key === 'K')) {
      e.preventDefault();
      e.stopPropagation();
      toggleCommandPalette();
      return;
    }

    // 2. Palette-specific navigation when palette is open
    if (isPaletteOpen) {
      if (key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeCommandPalette();
        return;
      }
      if (key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        selectNext();
        return;
      }
      if (key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        selectPrev();
        return;
      }
      if (key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        executeSelected();
        return;
      }
    }

    // 3. Tab switching Ctrl+1 through Ctrl+9 (Always works!)
    if (mod && !isShift && key >= '1' && key <= '9') {
      const idx = parseInt(key, 10) - 1;
      const accounts = getLiveAccounts();
      if (accounts[idx]) {
        e.preventDefault();
        e.stopPropagation();
        if (isPaletteOpen) closeCommandPalette();
        performSwitchTo(accounts[idx].id);
      }
      return;
    }

    // 4. Tab cycling Ctrl+Tab / Ctrl+Shift+Tab (Always works!)
    if (mod && key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      if (isPaletteOpen) closeCommandPalette();
      const accounts = getLiveAccounts();
      if (accounts.length > 0) {
        const activeId = getLiveActiveId();
        const currentIdx = accounts.findIndex(a => a.id === activeId);
        const nextIdx = isShift
          ? (currentIdx - 1 + accounts.length) % accounts.length
          : (currentIdx + 1) % accounts.length;
        performSwitchTo(accounts[nextIdx].id);
      }
      return;
    }

    // Safeguard: Do not intercept hotkeys if the user is typing inside an input/textarea/editable
    if (isTypingContext(e.target)) {
      return;
    }

    // 5. Global hotkeys when not typing in an input
    if (mod) {
      // Ctrl+T or Ctrl+N: Add session modal
      if (!isShift && (key === 't' || key === 'T' || key === 'n' || key === 'N')) {
        e.preventDefault();
        e.stopPropagation();
        if (isPaletteOpen) closeCommandPalette();
        if (window.hubAPI && typeof window.hubAPI.addSession === 'function') {
          window.hubAPI.addSession();
        } else {
          document.getElementById('add-account-btn')?.click();
        }
        return;
      }

      // Ctrl+W: Close/Remove active session (with confirmation)
      if (!isShift && (key === 'w' || key === 'W')) {
        e.preventDefault();
        e.stopPropagation();
        if (isPaletteOpen) closeCommandPalette();
        if (window.hubAPI && typeof window.hubAPI.removeSession === 'function') {
          window.hubAPI.removeSession();
        } else {
          document.getElementById('remove-btn')?.click();
        }
        return;
      }

      // Ctrl+Shift+R: Hard reload active webview (ignoring cache)
      if (isShift && (key === 'r' || key === 'R')) {
        e.preventDefault();
        e.stopPropagation();
        if (isPaletteOpen) closeCommandPalette();
        if (window.hubAPI && typeof window.hubAPI.hardReloadActiveTab === 'function') {
          window.hubAPI.hardReloadActiveTab();
        } else {
          const wv = getActiveWebview();
          if (wv) {
            if (typeof wv.reloadIgnoringCache === 'function') wv.reloadIgnoringCache();
            else wv.reload();
          }
        }
        return;
      }

      // Ctrl+R: Reload active webview
      if (!isShift && (key === 'r' || key === 'R')) {
        e.preventDefault();
        e.stopPropagation();
        if (isPaletteOpen) closeCommandPalette();
        if (window.hubAPI && typeof window.hubAPI.reloadActiveTab === 'function') {
          window.hubAPI.reloadActiveTab();
        } else {
          document.getElementById('reload-btn')?.click();
        }
        return;
      }

      // Ctrl+B: Toggle Broadcast bar
      if (!isShift && (key === 'b' || key === 'B')) {
        e.preventDefault();
        e.stopPropagation();
        if (isPaletteOpen) closeCommandPalette();
        if (window.hubAPI && typeof window.hubAPI.toggleBroadcastBar === 'function') {
          window.hubAPI.toggleBroadcastBar();
        } else {
          document.getElementById('broadcast-toggle-btn')?.click();
        }
        return;
      }

      // Ctrl+\: Toggle Split View
      if (!isShift && (key === '\\' || key === '|')) {
        e.preventDefault();
        e.stopPropagation();
        if (isPaletteOpen) closeCommandPalette();
        if (window.hubAPI && typeof window.hubAPI.toggleSplitMode === 'function') {
          window.hubAPI.toggleSplitMode();
        } else {
          document.getElementById('split-view-btn')?.click();
        }
        return;
      }
    }
  }

  // ================= Public API & Initialization =================

  window.CommandPalette = {
    open: openCommandPalette,
    close: closeCommandPalette,
    toggle: toggleCommandPalette,
    openCommandPalette: openCommandPalette,
    closeCommandPalette: closeCommandPalette,
    isOpen: () => isPaletteOpen
  };

  window.openCommandPalette = openCommandPalette;
  window.closeCommandPalette = closeCommandPalette;

  // Use capture phase on window so shortcuts are caught reliably
  window.addEventListener('keydown', handleGlobalKeyDown, true);

  // Initialize DOM on document ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      ensureDOM();
    });
  } else {
    ensureDOM();
  }
})();
