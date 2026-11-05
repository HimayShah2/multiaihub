/**
 * MultiAI Hub — Full-Text Search & Offline Chat Archive Engine
 * =============================================================================
 * Provides instant, unified full-text search across all AI conversations and
 * exported sessions (Claude, Gemini, ChatGPT, DeepSeek, Mistral, Perplexity, etc.).
 *
 * Architecture & Features on `window.ChatSearch`:
 * - `openSearchModal(query?)`: Opens #chat-search-modal (bound to Ctrl+Shift+F).
 * - `closeSearchModal()`: Closes search modal and restores webview pointer events.
 * - `Live Thread Indexing`: Background extraction scanning active & idle webviews
 *   using robust DOM heuristics; persists cache in `multiai_chat_index`.
 * - `Full-Text Search Engine`: Real-time query matching, token scoring,
 *   golden highlight marks (#fbbf24), and filter chips (Service, Date, Session).
 * - `Results Actions`:
 *   - "Jump to Tab": Switches directly to source tab.
 *   - "Copy Transcript / Snippet": Copies found message text to clipboard.
 *   - "Export Thread to Markdown": Exports conversation thread to Markdown file.
 * =============================================================================
 */

(function (global) {
  'use strict';

  // Constants
  const STORAGE_KEY = 'multiai_chat_index';
  const MAX_INDEX_MESSAGES_PER_TAB = 150;
  const MAX_MESSAGE_TEXT_LENGTH = 16000;
  const AUTO_INDEX_INTERVAL_MS = 60 * 1000; // 60 seconds
  const BACKGROUND_INDEX_STAGGER_MS = 600;

  // Default Service Colors & Labels
  const DEFAULT_SERVICES = {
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

  // State
  let isModalOpen = false;
  let activeQuery = '';
  let activeServiceFilter = 'all';
  let activeDateFilter = 'all';
  let activeSessionFilter = 'all';
  let selectedResultIndex = 0;
  let currentSearchResults = [];
  let isIndexingInProgress = false;
  let autoIndexTimer = null;
  let saveDebounceTimer = null;
  let searchDebounceTimer = null;
  let previousFocusedElement = null;

  // In-Memory Index Mirror
  let chatIndex = {
    version: 2,
    lastIndexedAt: 0,
    sessions: {}, // sessionId -> sessionData
    archives: []  // external or manually imported sessions
  };

  // DOM References
  let backdropEl = null;
  let modalEl = null;
  let searchInputEl = null;
  let clearBtnEl = null;
  let resultsContainerEl = null;
  let statsTextEl = null;
  let reindexBtnEl = null;
  let sessionSelectEl = null;
  let storageInfoEl = null;
  let importSubmodalEl = null;
  let importTextareaEl = null;

  // ================= Storage Helpers =================

  function loadIndexFromStorage() {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          chatIndex.version = parsed.version || 2;
          chatIndex.lastIndexedAt = parsed.lastIndexedAt || 0;
          chatIndex.sessions = parsed.sessions || {};
          chatIndex.archives = Array.isArray(parsed.archives) ? parsed.archives : [];
        }
      }
    } catch (e) {
      console.warn('[ChatSearch] Failed to parse localStorage chat index, initializing fresh:', e);
    }
  }

  function saveIndexToStorage(immediate = false) {
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
    }

    const doSave = () => {
      try {
        if (typeof localStorage === 'undefined') return;
        const serialized = JSON.stringify(chatIndex);
        localStorage.setItem(STORAGE_KEY, serialized);
        updateStorageFooterInfo();
      } catch (err) {
        console.warn('[ChatSearch] Storage write error, attempting index compaction:', err);
        pruneIndexForStorageQuota();
      }
    };

    if (immediate) {
      doSave();
    } else {
      saveDebounceTimer = setTimeout(doSave, 350);
    }
  }

  function pruneIndexForStorageQuota() {
    try {
      // 1. Trim long message texts to keep essential search tokens
      Object.values(chatIndex.sessions).forEach(sess => {
        if (Array.isArray(sess.messages)) {
          if (sess.messages.length > MAX_INDEX_MESSAGES_PER_TAB) {
            sess.messages = sess.messages.slice(-MAX_INDEX_MESSAGES_PER_TAB);
          }
          sess.messages.forEach(m => {
            if (m.text && m.text.length > 2500) {
              m.text = m.text.slice(0, 2500);
            }
          });
        }
      });

      // 2. Trim archives if over 10
      if (chatIndex.archives.length > 10) {
        chatIndex.archives = chatIndex.archives.slice(-10);
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify(chatIndex));
      updateStorageFooterInfo();
    } catch (e) {
      console.error('[ChatSearch] Failed to prune index within quota:', e);
    }
  }

  function getStorageSizeEstimate() {
    try {
      if (typeof localStorage === 'undefined') return '0 KB';
      const raw = localStorage.getItem(STORAGE_KEY) || '';
      const bytes = raw.length * 2;
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    } catch (e) {
      return 'N/A';
    }
  }

  function updateStorageFooterInfo() {
    if (storageInfoEl) {
      let totalMessages = 0;
      let totalSessions = Object.keys(chatIndex.sessions).length + chatIndex.archives.length;
      Object.values(chatIndex.sessions).forEach(s => {
        totalMessages += (s.messages ? s.messages.length : 0);
      });
      chatIndex.archives.forEach(a => {
        totalMessages += (a.messages ? a.messages.length : 0);
      });
      storageInfoEl.textContent = `Archive: ${totalMessages} msgs in ${totalSessions} sessions (${getStorageSizeEstimate()})`;
    }
  }

  // ================= Environment & Hub Accessors =================

  function getLiveAccounts() {
    if (window.hubAPI && typeof window.hubAPI.getAccounts === 'function') {
      try {
        const accs = window.hubAPI.getAccounts();
        if (Array.isArray(accs) && accs.length > 0) return accs;
      } catch (e) {}
    }
    if (Array.isArray(window.accounts) && window.accounts.length > 0) {
      return window.accounts;
    }
    // Fallback: DOM scraping from sidebar
    const items = document.querySelectorAll('#session-list .session-item');
    const list = [];
    items.forEach((el, idx) => {
      const id = el.dataset.id;
      const label = el.querySelector('.session-label')?.textContent || `Session #${idx + 1}`;
      list.push({ id, label, service: 'custom' });
    });
    return list;
  }

  function getServicesMap() {
    if (window.hubAPI && typeof window.hubAPI.getServices === 'function') {
      try {
        const s = window.hubAPI.getServices();
        if (s) return s;
      } catch (e) {}
    }
    if (window.SERVICES) return window.SERVICES;
    return DEFAULT_SERVICES;
  }

  function getWebviewFor(id) {
    return document.querySelector(`#webview-host webview[data-id="${id}"]`);
  }

  function setWebviewsPointerEvents(enabled) {
    document.querySelectorAll('#webview-host webview').forEach(wv => {
      wv.style.pointerEvents = enabled ? '' : 'none';
    });
  }

  function performSwitchTo(tabId) {
    if (!tabId) return;

    if (window.hubAPI && typeof window.hubAPI.switchTo === 'function') {
      window.hubAPI.switchTo(tabId);
      return;
    }
    if (typeof window.switchTo === 'function') {
      window.switchTo(tabId);
      return;
    }
    const item = document.querySelector(`#session-list .session-item[data-id="${tabId}"]`);
    if (item) item.click();
  }

  function showToast(msg, duration = 2400) {
    const toast = document.getElementById('capsule-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => {
      toast.classList.add('hidden');
    }, duration);
  }

  // ================= Extraction Script Generation =================

  function buildWebviewExtractionScript() {
    return `
(function() {
  function keyFor(el) {
    const t = (el.innerText || '').trim();
    return t.slice(0, 140) + '|' + t.length;
  }

  function roleFor(el) {
    let blob = (el.className || '') + ' ' + (el.tagName || '');
    if (el.getAttribute) {
      blob += ' ' + (el.getAttribute('data-message-author-role') || '');
      blob += ' ' + (el.getAttribute('data-testid') || '');
      blob += ' ' + (el.getAttribute('aria-label') || '');
      blob += ' ' + (el.getAttribute('data-role') || '');
    }
    let n = el.parentElement;
    for (let i = 0; n && i < 3; i++, n = n.parentElement) {
      blob += ' ' + (n.className || '') + ' ' + (n.tagName || '');
    }
    blob = blob.toLowerCase();
    if (/\\buser\\b|\\bhuman\\b|\\byou\\b|\\bquery\\b|font-user-message/.test(blob)) return 'You';
    if (/\\bassistant\\b|\\bmodel\\b|\\bbot\\b|response|\\bclaude\\b|\\bgemini\\b|\\bchatgpt\\b|\\bai\\b|\\bdeepseek\\b|font-claude-message/.test(blob)) return 'Assistant';
    return null;
  }

  function collectDeepFallback(container) {
    const all = Array.from((container || document).querySelectorAll('*'));
    let candidates = all.filter(el => {
      const txt = (el.innerText || '').trim();
      if (txt.length < 24) return false;
      const childTexts = Array.from(el.children).map(c => (c.innerText || '').trim().length);
      const maxChild = childTexts.length ? Math.max(...childTexts) : 0;
      return maxChild < txt.length * 0.85;
    });
    candidates = candidates.filter(el => !candidates.some(other => other !== el && el.contains(other)));
    return candidates;
  }

  let nodes = Array.from(document.querySelectorAll([
    '[data-message-author-role]',
    '[data-testid*="turn"]',
    '[data-testid*="message"]',
    'user-query', 'model-response',
    '.font-user-message', '.font-claude-message',
    '.ds-message', '.chat-message',
    'article', 'div[class*="ChatMessage"]',
    'div[data-testid*="conversation-turn"]'
  ].join(',')));

  if (nodes.length === 0) {
    nodes = collectDeepFallback(document.body);
  }

  const seen = new Set();
  const results = [];
  for (const el of nodes) {
    const text = (el.innerText || '').trim();
    if (text.length > 0) {
      const key = keyFor(el);
      if (!seen.has(key)) {
        seen.add(key);
        results.push({
          role: roleFor(el) || 'Message',
          text: text,
          top: el.getBoundingClientRect().top
        });
      }
    }
  }

  results.sort((a, b) => a.top - b.top);
  return {
    url: window.location.href || '',
    title: document.title || '',
    messages: results.map(r => ({ role: r.role, text: r.text }))
  };
})()
`;
  }

  // ================= Live Thread Indexing Engine =================

  async function indexSingleWebview(accountId) {
    if (!accountId) return false;
    const wv = getWebviewFor(accountId);
    if (!wv) return false;

    // Skip if actively navigating
    if (typeof wv.isLoading === 'function' && wv.isLoading()) {
      return false;
    }

    const accounts = getLiveAccounts();
    const acc = accounts.find(a => a.id === accountId) || { id: accountId, label: 'Session', service: 'custom' };
    const svcMap = getServicesMap();
    const svc = svcMap[acc.service] || DEFAULT_SERVICES.custom;

    try {
      const script = buildWebviewExtractionScript();
      const executePromise = wv.executeJavaScript(script);
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Extraction timeout')), 4500)
      );

      const data = await Promise.race([executePromise, timeoutPromise]);
      if (!data || !Array.isArray(data.messages) || data.messages.length === 0) {
        return false;
      }

      const now = Date.now();
      const cleanMessages = data.messages.map((m, idx) => {
        const fullText = (m.text || '').slice(0, MAX_MESSAGE_TEXT_LENGTH);
        const snippet = fullText.slice(0, 240);
        return {
          id: `msg_${accountId}_${idx}`,
          role: m.role || 'Message',
          text: fullText,
          snippet: snippet,
          timestamp: now - (data.messages.length - idx) * 30000 // Approximate temporal order
        };
      });

      // Preview snippet: use last Assistant or last message
      const lastAssistant = [...cleanMessages].reverse().find(m => m.role === 'Assistant');
      const latestMsg = lastAssistant || cleanMessages[cleanMessages.length - 1];
      const previewText = latestMsg ? latestMsg.snippet : '';

      chatIndex.sessions[accountId] = {
        id: accountId,
        label: acc.label || 'AI Tab',
        service: acc.service || 'custom',
        color: svc.color || '#60a5fa',
        group: acc.group || '',
        url: data.url || acc.url || '',
        title: data.title || '',
        updatedAt: now,
        preview: previewText,
        messageCount: cleanMessages.length,
        messages: cleanMessages
      };

      chatIndex.lastIndexedAt = now;
      saveIndexToStorage();
      return true;
    } catch (err) {
      // Non-fatal extraction issue (tab might be cross-origin or busy)
      return false;
    }
  }

  async function indexAllWebviews(silent = true) {
    if (isIndexingInProgress) return;
    isIndexingInProgress = true;

    if (!silent && reindexBtnEl) {
      reindexBtnEl.classList.add('scanning');
      reindexBtnEl.textContent = '⟳ Scanning…';
    }

    const accounts = getLiveAccounts();
    let indexedCount = 0;

    for (let i = 0; i < accounts.length; i++) {
      const acc = accounts[i];
      try {
        const success = await indexSingleWebview(acc.id);
        if (success) indexedCount++;
      } catch (e) {}
      if (i < accounts.length - 1) {
        await new Promise(r => setTimeout(r, BACKGROUND_INDEX_STAGGER_MS));
      }
    }

    isIndexingInProgress = false;

    if (reindexBtnEl) {
      reindexBtnEl.classList.remove('scanning');
      reindexBtnEl.textContent = '⟳ Re-index';
    }

    if (!silent) {
      showToast(`Scanned ${accounts.length} tabs: updated ${indexedCount} conversation thread${indexedCount === 1 ? '' : 's'}.`);
    }

    populateSessionFilterOptions();
    if (isModalOpen) {
      executeSearch();
    }
  }

  function startAutoIndexer() {
    if (autoIndexTimer) clearInterval(autoIndexTimer);
    // Initial indexing after application settles
    setTimeout(() => {
      indexAllWebviews(true);
    }, 4000);

    autoIndexTimer = setInterval(() => {
      indexAllWebviews(true);
    }, AUTO_INDEX_INTERVAL_MS);

    // Also attach to tab switch interactions
    document.addEventListener('click', (e) => {
      const targetItem = e.target.closest('#session-list .session-item');
      if (targetItem && targetItem.dataset.id) {
        // Debounce single tab indexing shortly after tab switch
        setTimeout(() => {
          indexSingleWebview(targetItem.dataset.id);
        }, 3000);
      }
    }, true);
  }

  // ================= Full-Text Search Algorithm =================

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlightMatches(text, tokens) {
    if (!tokens || tokens.length === 0 || !text) {
      return escapeHtml(text);
    }

    // Build regex pattern matching any token
    const pattern = tokens
      .filter(t => t.length > 0)
      .map(escapeRegExp)
      .join('|');

    if (!pattern) return escapeHtml(text);

    const regex = new RegExp(`(${pattern})`, 'gi');
    const safeText = escapeHtml(text);
    return safeText.replace(regex, '<mark class="chat-search-highlight">$1</mark>');
  }

  function getSnippetWithContext(fullText, tokens, maxLength = 280) {
    if (!fullText) return '';
    if (!tokens || tokens.length === 0 || fullText.length <= maxLength) {
      return fullText.slice(0, maxLength);
    }

    // Find the first occurrence of any token to center context
    let firstIndex = -1;
    const lower = fullText.toLowerCase();
    for (const token of tokens) {
      const idx = lower.indexOf(token.toLowerCase());
      if (idx !== -1 && (firstIndex === -1 || idx < firstIndex)) {
        firstIndex = idx;
      }
    }

    if (firstIndex === -1 || firstIndex < 60) {
      return fullText.slice(0, maxLength) + (fullText.length > maxLength ? '…' : '');
    }

    const start = Math.max(0, firstIndex - 50);
    const end = Math.min(fullText.length, start + maxLength);
    let snippet = fullText.slice(start, end);

    if (start > 0) snippet = '…' + snippet;
    if (end < fullText.length) snippet = snippet + '…';
    return snippet;
  }

  function searchIndex(query, options = {}) {
    const startTime = performance.now();
    const serviceFilter = options.service || activeServiceFilter;
    const dateFilter = options.date || activeDateFilter;
    const sessionFilter = options.session || activeSessionFilter;

    const trimmed = (query || '').trim();
    const tokens = trimmed.toLowerCase().split(/\s+/).filter(t => t.length > 0);
    const now = Date.now();

    // Consolidate all session objects (live + archives)
    const allSessions = [];
    Object.values(chatIndex.sessions).forEach(s => allSessions.push(s));
    chatIndex.archives.forEach(a => allSessions.push(a));

    const matchedResults = [];
    const matchedSessionIds = new Set();

    for (const session of allSessions) {
      // 1. Filter by Service
      if (serviceFilter !== 'all') {
        const sessService = (session.service || 'custom').toLowerCase();
        if (sessService !== serviceFilter.toLowerCase()) continue;
      }

      // 2. Filter by Session ID
      if (sessionFilter !== 'all' && session.id !== sessionFilter) {
        continue;
      }

      const messages = Array.isArray(session.messages) ? session.messages : [];
      const sessionLabel = session.label || 'Session';
      const sessionGroup = session.group || '';

      for (let i = 0; i < messages.length; i++) {
        const msg = messages[i];
        const msgTime = msg.timestamp || session.updatedAt || now;

        // 3. Filter by Date
        if (dateFilter === 'today') {
          if (now - msgTime > 24 * 60 * 60 * 1000) continue;
        } else if (dateFilter === 'week') {
          if (now - msgTime > 7 * 24 * 60 * 60 * 1000) continue;
        }

        const msgText = msg.text || '';
        const lowerText = msgText.toLowerCase();
        const lowerLabel = sessionLabel.toLowerCase();

        let score = 0;
        let isMatch = false;

        if (tokens.length === 0) {
          // If query is empty, show recent messages sorted by time
          isMatch = true;
          score = msgTime;
        } else {
          // Score matching tokens
          let allTokensMatched = true;
          let matchedTokensCount = 0;

          // Check for exact phrase match
          if (trimmed.length > 3 && lowerText.includes(trimmed.toLowerCase())) {
            score += 200;
            isMatch = true;
          }

          for (const token of tokens) {
            let tokenFound = false;

            if (lowerText.includes(token)) {
              tokenFound = true;
              matchedTokensCount++;
              // Bonus if word boundary
              if (new RegExp(`\\b${escapeRegExp(token)}`, 'i').test(lowerText)) {
                score += 50;
              } else {
                score += 30;
              }
            } else if (lowerLabel.includes(token)) {
              tokenFound = true;
              score += 20;
            }

            if (!tokenFound) {
              allTokensMatched = false;
            }
          }

          if (allTokensMatched) {
            score += 100;
            isMatch = true;
          } else if (matchedTokensCount > 0 && tokens.length > 1) {
            // Partial match for multi-token query
            score += matchedTokensCount * 25;
            isMatch = true;
          }
        }

        if (isMatch) {
          matchedSessionIds.add(session.id);
          matchedResults.push({
            score: score,
            sessionId: session.id,
            sessionLabel: sessionLabel,
            sessionColor: session.color || '#60a5fa',
            service: session.service || 'custom',
            sessionUrl: session.url || '',
            msgId: msg.id || `msg_${i}`,
            role: msg.role || 'Message',
            text: msgText,
            timestamp: msgTime,
            tokens: tokens
          });
        }
      }
    }

    // Sort: highest score first, then newest
    matchedResults.sort((a, b) => {
      if (tokens.length > 0) {
        if (b.score !== a.score) return b.score - a.score;
      }
      return b.timestamp - a.timestamp;
    });

    const durationMs = Math.max(1, Math.round(performance.now() - startTime));

    return {
      query: trimmed,
      results: matchedResults,
      totalCount: matchedResults.length,
      sessionCount: matchedSessionIds.size,
      durationMs: durationMs
    };
  }

  // ================= DOM Construction & UI Rendering =================

  function ensureDOM() {
    if (document.getElementById('chat-search-backdrop')) return;

    // Build Backdrop & Modal Structure
    backdropEl = document.createElement('div');
    backdropEl.id = 'chat-search-backdrop';
    backdropEl.className = 'chat-search-backdrop hidden';

    backdropEl.innerHTML = `
      <div id="chat-search-modal" class="chat-search-modal" role="dialog" aria-modal="true" aria-label="Cross-Session Chat Search">
        <!-- Header -->
        <div class="chat-search-header">
          <div class="chat-search-input-wrap">
            <span class="chat-search-icon">🔍</span>
            <input
              id="chat-search-input"
              class="chat-search-input"
              type="text"
              placeholder="Search all conversations across Claude, Gemini, ChatGPT, DeepSeek… (Ctrl+Shift+F)"
              autocomplete="off"
              spellcheck="false"
            />
            <button id="chat-search-clear-btn" class="chat-search-clear-btn hidden" title="Clear search input">✕</button>
          </div>
          <div class="chat-search-header-actions">
            <button id="chat-search-reindex-btn" class="chat-search-pill-btn" title="Scan and index all open tabs now">⟳ Re-index</button>
            <button id="chat-search-close-btn" class="chat-search-close-btn" title="Close (Esc)">Esc</button>
          </div>
        </div>

        <!-- Filters Bar -->
        <div class="chat-search-filters-bar">
          <!-- Service Filter Chips -->
          <div class="chat-search-filter-group">
            <span class="chat-search-filter-label">Service:</span>
            <div id="chat-search-service-chips" class="chat-search-chips">
              <button class="chat-search-chip active" data-service="all">All</button>
              <button class="chat-search-chip" data-service="claude"><span class="chip-dot" style="background:#D97757"></span>Claude</button>
              <button class="chat-search-chip" data-service="chatgpt"><span class="chip-dot" style="background:#8FD9C4"></span>ChatGPT</button>
              <button class="chat-search-chip" data-service="gemini"><span class="chip-dot" style="background:#4E8FF7"></span>Gemini</button>
              <button class="chat-search-chip" data-service="deepseek"><span class="chip-dot" style="background:#3FBF8F"></span>DeepSeek</button>
            </div>
          </div>

          <!-- Date Filter Chips -->
          <div class="chat-search-filter-group">
            <span class="chat-search-filter-label">Date:</span>
            <div id="chat-search-date-chips" class="chat-search-chips">
              <button class="chat-search-chip active" data-date="all">All Time</button>
              <button class="chat-search-chip" data-date="today">Today</button>
              <button class="chat-search-chip" data-date="week">This Week</button>
            </div>
          </div>

          <!-- Session Select -->
          <div class="chat-search-filter-group">
            <span class="chat-search-filter-label">Session:</span>
            <select id="chat-search-session-select" class="chat-search-select" title="Filter by tab or session">
              <option value="all">All Sessions</option>
            </select>
          </div>
        </div>

        <!-- Stats Bar -->
        <div class="chat-search-stats-bar">
          <span id="chat-search-stats-text" class="chat-search-stats-text">Found 0 messages across 0 sessions in 0ms</span>
          <div class="chat-search-stats-actions">
            <button id="chat-search-export-index-btn" class="chat-search-link-btn" title="Export entire search archive as JSON">Export JSON</button>
            <button id="chat-search-import-index-btn" class="chat-search-link-btn" title="Import external conversations or chat archive">Import</button>
            <button id="chat-search-clear-index-btn" class="chat-search-link-btn danger" title="Clear offline search index cache">Clear Cache</button>
          </div>
        </div>

        <!-- Scrollable Results -->
        <div id="chat-search-results" class="chat-search-results" role="listbox"></div>

        <!-- Footer -->
        <div class="chat-search-footer">
          <div class="chat-search-shortcut-hints">
            <span><kbd>↑</kbd><kbd>↓</kbd> Select</span>
            <span><kbd>Enter</kbd> Jump to Tab</span>
            <span><kbd>Ctrl+C</kbd> Copy Snippet</span>
            <span><kbd>Ctrl+E</kbd> Export Thread</span>
            <span><kbd>Esc</kbd> Close</span>
          </div>
          <div class="chat-search-footer-info">
            <span id="chat-search-footer-storage">Archive: 0 msgs (0 KB)</span>
          </div>
        </div>

        <!-- Submodal for Import -->
        <div id="chat-search-import-modal" class="chat-search-submodal-backdrop hidden">
          <div class="chat-search-submodal">
            <div class="chat-search-submodal-title">
              <span>Import Chat Archive or Markdown</span>
              <button id="chat-search-import-close-btn" class="chat-search-close-btn">✕</button>
            </div>
            <textarea
              id="chat-search-import-textarea"
              class="chat-search-textarea"
              placeholder="Paste exported chat JSON or Markdown transcript here…"
            ></textarea>
            <div class="chat-search-submodal-actions">
              <button id="chat-search-import-cancel-btn" class="chat-search-pill-btn">Cancel</button>
              <button id="chat-search-import-confirm-btn" class="chat-search-action-btn jump-btn">Import Archive</button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(backdropEl);

    // Cache element references
    modalEl = document.getElementById('chat-search-modal');
    searchInputEl = document.getElementById('chat-search-input');
    clearBtnEl = document.getElementById('chat-search-clear-btn');
    resultsContainerEl = document.getElementById('chat-search-results');
    statsTextEl = document.getElementById('chat-search-stats-text');
    reindexBtnEl = document.getElementById('chat-search-reindex-btn');
    sessionSelectEl = document.getElementById('chat-search-session-select');
    storageInfoEl = document.getElementById('chat-search-footer-storage');
    importSubmodalEl = document.getElementById('chat-search-import-modal');
    importTextareaEl = document.getElementById('chat-search-import-textarea');

    bindEvents();
    populateSessionFilterOptions();
    updateStorageFooterInfo();
  }

  function populateSessionFilterOptions() {
    if (!sessionSelectEl) return;
    const currentVal = sessionSelectEl.value || 'all';
    sessionSelectEl.innerHTML = '<option value="all">All Sessions</option>';

    const allSessions = [];
    Object.values(chatIndex.sessions).forEach(s => allSessions.push(s));
    chatIndex.archives.forEach(a => allSessions.push(a));

    allSessions.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s.id;
      const count = s.messageCount || (s.messages ? s.messages.length : 0);
      opt.textContent = `${s.label} (${count})`;
      sessionSelectEl.appendChild(opt);
    });

    sessionSelectEl.value = currentVal;
  }

  function bindEvents() {
    // Ribbon toolbar button
    document.getElementById('chat-search-btn')?.addEventListener('click', () => {
      openSearchModal();
    });

    // Backdrop click closes modal
    backdropEl?.addEventListener('click', (e) => {
      if (e.target === backdropEl) {
        closeSearchModal();
      }
    });

    // Close button
    document.getElementById('chat-search-close-btn')?.addEventListener('click', () => {
      closeSearchModal();
    });

    // Search input typing with debounce
    searchInputEl?.addEventListener('input', () => {
      const val = searchInputEl.value;
      if (clearBtnEl) {
        clearBtnEl.classList.toggle('hidden', val.length === 0);
      }
      if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        activeQuery = val;
        executeSearch();
      }, 75);
    });

    // Clear search button
    clearBtnEl?.addEventListener('click', () => {
      searchInputEl.value = '';
      clearBtnEl.classList.add('hidden');
      activeQuery = '';
      searchInputEl.focus();
      executeSearch();
    });

    // Service chip filter clicks
    document.getElementById('chat-search-service-chips')?.addEventListener('click', (e) => {
      const chip = e.target.closest('.chat-search-chip');
      if (!chip) return;
      document.querySelectorAll('#chat-search-service-chips .chat-search-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      activeServiceFilter = chip.dataset.service || 'all';
      executeSearch();
    });

    // Date chip filter clicks
    document.getElementById('chat-search-date-chips')?.addEventListener('click', (e) => {
      const chip = e.target.closest('.chat-search-chip');
      if (!chip) return;
      document.querySelectorAll('#chat-search-date-chips .chat-search-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      activeDateFilter = chip.dataset.date || 'all';
      executeSearch();
    });

    // Session select filter
    sessionSelectEl?.addEventListener('change', () => {
      activeSessionFilter = sessionSelectEl.value || 'all';
      executeSearch();
    });

    // Re-index button
    reindexBtnEl?.addEventListener('click', () => {
      indexAllWebviews(false);
    });

    // Export Index as JSON
    document.getElementById('chat-search-export-index-btn')?.addEventListener('click', () => {
      exportFullArchiveJSON();
    });

    // Import Index
    document.getElementById('chat-search-import-index-btn')?.addEventListener('click', () => {
      openImportSubmodal();
    });

    document.getElementById('chat-search-import-close-btn')?.addEventListener('click', closeImportSubmodal);
    document.getElementById('chat-search-import-cancel-btn')?.addEventListener('click', closeImportSubmodal);
    document.getElementById('chat-search-import-confirm-btn')?.addEventListener('click', handleImportSubmit);

    // Clear Index Cache
    document.getElementById('chat-search-clear-index-btn')?.addEventListener('click', () => {
      if (confirm('Are you sure you want to clear the offline chat search index cache? Tabs will need to be re-indexed.')) {
        clearIndex();
        showToast('Offline chat search index cleared.');
      }
    });

    // Keyboard navigation within the modal
    modalEl?.addEventListener('keydown', handleModalKeyDown);
  }

  function handleModalKeyDown(e) {
    if (e.key === 'Escape') {
      if (importSubmodalEl && !importSubmodalEl.classList.contains('hidden')) {
        closeImportSubmodal();
        e.preventDefault();
        return;
      }
      closeSearchModal();
      e.preventDefault();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentSearchResults.length > 0) {
        selectedResultIndex = Math.min(selectedResultIndex + 1, currentSearchResults.length - 1);
        highlightSelectedCard();
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentSearchResults.length > 0) {
        selectedResultIndex = Math.max(selectedResultIndex - 1, 0);
        highlightSelectedCard();
      }
      return;
    }

    if (e.key === 'Enter') {
      // If focus is in input and results exist, jump to selected
      if (currentSearchResults.length > 0 && selectedResultIndex >= 0) {
        const item = currentSearchResults[selectedResultIndex];
        if (item) {
          e.preventDefault();
          triggerJumpToTab(item.sessionId);
        }
      }
      return;
    }

    // Ctrl+C / Cmd+C when card is focused/selected
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C') && document.activeElement !== searchInputEl) {
      if (currentSearchResults.length > 0 && selectedResultIndex >= 0) {
        const item = currentSearchResults[selectedResultIndex];
        if (item) {
          e.preventDefault();
          copyMessageText(item.text);
        }
      }
      return;
    }

    // Ctrl+E: Export Thread
    if ((e.ctrlKey || e.metaKey) && (e.key === 'e' || e.key === 'E')) {
      if (currentSearchResults.length > 0 && selectedResultIndex >= 0) {
        const item = currentSearchResults[selectedResultIndex];
        if (item) {
          e.preventDefault();
          exportThreadToMarkdown(item.sessionId);
        }
      }
    }
  }

  function highlightSelectedCard() {
    const cards = resultsContainerEl.querySelectorAll('.chat-search-card');
    cards.forEach((card, idx) => {
      if (idx === selectedResultIndex) {
        card.classList.add('selected');
        card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else {
        card.classList.remove('selected');
      }
    });
  }

  function executeSearch() {
    const searchOutcome = searchIndex(activeQuery, {
      service: activeServiceFilter,
      date: activeDateFilter,
      session: activeSessionFilter
    });

    currentSearchResults = searchOutcome.results;
    selectedResultIndex = 0;

    renderStats(searchOutcome);
    renderResults(searchOutcome);
  }

  function renderStats(outcome) {
    if (!statsTextEl) return;
    const matchCount = outcome.totalCount;
    const sessionCount = outcome.sessionCount;
    const duration = outcome.durationMs;

    if (outcome.query.length === 0) {
      statsTextEl.innerHTML = `Found <strong>${matchCount}</strong> message${matchCount === 1 ? '' : 's'} across <strong>${sessionCount}</strong> session${sessionCount === 1 ? '' : 's'} in <strong>${duration}ms</strong>`;
    } else {
      statsTextEl.innerHTML = `Found <strong>${matchCount}</strong> message${matchCount === 1 ? '' : 's'} across <strong>${sessionCount}</strong> session${sessionCount === 1 ? '' : 's'} in <strong>${duration}ms</strong>`;
    }
  }

  function formatRelativeTime(timestamp) {
    if (!timestamp) return '';
    const now = Date.now();
    const diff = Math.max(0, now - timestamp);
    const sec = Math.floor(diff / 1000);
    if (sec < 60) return 'Just now';
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const days = Math.floor(hr / 24);
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days}d ago`;
    return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function renderResults(outcome) {
    if (!resultsContainerEl) return;
    resultsContainerEl.innerHTML = '';

    if (outcome.results.length === 0) {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'chat-search-empty-state';
      emptyDiv.innerHTML = `
        <div class="chat-search-empty-icon">💬</div>
        <div class="chat-search-empty-title">No matching chat messages found</div>
        <div class="chat-search-empty-desc">
          ${outcome.query ? `No messages matched "${escapeHtml(outcome.query)}". Try another search term or click "⟳ Re-index" to scan active webviews.` : 'No chat conversations indexed yet. Switch through your AI tabs or click "⟳ Re-index" to scan your active chats.'}
        </div>
      `;
      resultsContainerEl.appendChild(emptyDiv);
      return;
    }

    const svcMap = getServicesMap();

    outcome.results.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = `chat-search-card ${index === 0 ? 'selected' : ''}`;
      card.dataset.index = index;
      card.dataset.sessionId = item.sessionId;
      card.dataset.msgId = item.msgId;

      const svc = svcMap[item.service] || DEFAULT_SERVICES.custom;
      const serviceColor = item.sessionColor || svc.color || '#60a5fa';
      const serviceLabel = svc.label || item.service;
      const roleClass = item.role === 'You' ? 'role-you' : (item.role === 'Assistant' ? 'role-assistant' : 'role-system');
      const timeStr = formatRelativeTime(item.timestamp);

      // Context snippet around matched terms
      const snippetRaw = getSnippetWithContext(item.text, item.tokens, 280);
      const highlightedSnippet = highlightMatches(snippetRaw, item.tokens);

      card.innerHTML = `
        <div class="chat-search-card-header">
          <div class="chat-search-card-meta">
            <span class="chat-search-service-badge" style="color: ${serviceColor}; border-color: ${serviceColor}40;">
              <span class="chip-dot" style="background: ${serviceColor};"></span>
              ${serviceLabel}
            </span>
            <span class="chat-search-session-label" title="${escapeHtml(item.sessionLabel)}">${escapeHtml(item.sessionLabel)}</span>
            <span class="chat-search-role-badge ${roleClass}">${escapeHtml(item.role)}</span>
            <span class="chat-search-timestamp">${timeStr}</span>
          </div>

          <div class="chat-search-card-actions">
            <button class="chat-search-action-btn jump-btn" title="Switch to this tab">➔ Jump to Tab</button>
            <button class="chat-search-action-btn copy-btn" title="Copy snippet to clipboard">📋 Copy</button>
            <button class="chat-search-action-btn export-btn" title="Export thread to Markdown file">⬇ Export</button>
          </div>
        </div>

        <div class="chat-search-card-body">
          <div class="chat-search-snippet">${highlightedSnippet}</div>
          ${item.text.length > 280 ? '<span class="chat-search-expand-pill">Show full message</span>' : ''}
        </div>
      `;

      // Event Listeners for Result Card
      card.addEventListener('click', (e) => {
        selectedResultIndex = index;
        highlightSelectedCard();

        // Check if an action button was clicked
        if (e.target.closest('.jump-btn')) {
          e.stopPropagation();
          triggerJumpToTab(item.sessionId);
          return;
        }

        if (e.target.closest('.copy-btn')) {
          e.stopPropagation();
          copyMessageText(item.text, e.target.closest('.copy-btn'));
          return;
        }

        if (e.target.closest('.export-btn')) {
          e.stopPropagation();
          exportThreadToMarkdown(item.sessionId);
          return;
        }

        if (e.target.closest('.chat-search-expand-pill')) {
          e.stopPropagation();
          toggleCardExpansion(card, item);
          return;
        }
      });

      // Double-click jumps to tab
      card.addEventListener('dblclick', () => {
        triggerJumpToTab(item.sessionId);
      });

      resultsContainerEl.appendChild(card);
    });
  }

  function toggleCardExpansion(card, item) {
    const isExpanded = card.classList.toggle('expanded');
    const pill = card.querySelector('.chat-search-expand-pill');
    const snippetEl = card.querySelector('.chat-search-snippet');

    if (isExpanded) {
      if (pill) pill.textContent = 'Collapse';
      if (snippetEl) snippetEl.innerHTML = highlightMatches(item.text, item.tokens);
    } else {
      if (pill) pill.textContent = 'Show full message';
      const snippetRaw = getSnippetWithContext(item.text, item.tokens, 280);
      if (snippetEl) snippetEl.innerHTML = highlightMatches(snippetRaw, item.tokens);
    }
  }

  // ================= Result Actions =================

  function triggerJumpToTab(sessionId) {
    if (!sessionId) return;
    closeSearchModal();
    performSwitchTo(sessionId);
    showToast(`Jumped to tab: ${chatIndex.sessions[sessionId]?.label || sessionId}`);
  }

  function copyMessageText(text, btnEl = null) {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      if (btnEl) {
        const originalText = btnEl.innerHTML;
        btnEl.classList.add('copied');
        btnEl.innerHTML = '✓ Copied!';
        setTimeout(() => {
          btnEl.classList.remove('copied');
          btnEl.innerHTML = originalText;
        }, 1800);
      }
      showToast('Copied message text to clipboard');
    }).catch(err => {
      console.warn('Clipboard write failed:', err);
    });
  }

  function sanitizeFilename(name) {
    return (name || 'chat-export')
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim()
      .slice(0, 80) || 'chat-export';
  }

  async function exportThreadToMarkdown(sessionId) {
    const session = chatIndex.sessions[sessionId] ||
      chatIndex.archives.find(a => a.id === sessionId);

    if (!session || !Array.isArray(session.messages) || session.messages.length === 0) {
      alert('No messages found in this session to export.');
      return;
    }

    const svcMap = getServicesMap();
    const svc = svcMap[session.service] || DEFAULT_SERVICES.custom;
    const dateStr = new Date().toLocaleString();

    let md = `# ${session.label} — ${svc.label} Chat Archive\n\n`;
    md += `_MultiAI Hub Offline Transcript · Exported ${dateStr} · ${session.messages.length} messages_\n`;
    if (session.url) md += `_Source: ${session.url}_\n`;
    md += `\n---\n\n`;

    session.messages.forEach(m => {
      const roleTitle = m.role || 'Speaker';
      md += `### ${roleTitle}\n\n${m.text}\n\n`;
    });

    const filename = `${sanitizeFilename(session.label)}-${new Date().toISOString().slice(0, 10)}.md`;

    // 1. Electron Bridge export
    if (window.hub && typeof window.hub.exportChatMarkdown === 'function') {
      try {
        const res = await window.hub.exportChatMarkdown(md, filename);
        if (res && res.ok) {
          showToast(`Exported ${session.messages.length} messages to ${filename}`);
          return;
        }
      } catch (e) {
        console.warn('[ChatSearch] Electron export failed, falling back to browser download:', e);
      }
    }

    // 2. Browser Blob download fallback
    try {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Exported ${session.messages.length} messages to ${filename}`);
    } catch (err) {
      alert(`Export failed: ${err.message}`);
    }
  }

  function exportFullArchiveJSON() {
    try {
      const dataStr = JSON.stringify(chatIndex, null, 2);
      const filename = `multiai-chat-archive-${new Date().toISOString().slice(0, 10)}.json`;
      const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Chat archive exported as JSON');
    } catch (e) {
      alert('Archive export failed: ' + e.message);
    }
  }

  function openImportSubmodal() {
    if (!importSubmodalEl) return;
    importSubmodalEl.classList.remove('hidden');
    if (importTextareaEl) {
      importTextareaEl.value = '';
      importTextareaEl.focus();
    }
  }

  function closeImportSubmodal() {
    if (!importSubmodalEl) return;
    importSubmodalEl.classList.add('hidden');
  }

  function handleImportSubmit() {
    if (!importTextareaEl) return;
    const raw = importTextareaEl.value.trim();
    if (!raw) {
      alert('Please paste JSON or Markdown text to import.');
      return;
    }

    let importedCount = 0;

    // Try parsing as JSON first
    try {
      const parsed = JSON.parse(raw);
      if (parsed.sessions && typeof parsed.sessions === 'object') {
        Object.values(parsed.sessions).forEach(sess => {
          chatIndex.sessions[sess.id] = sess;
          importedCount++;
        });
      } else if (Array.isArray(parsed.messages)) {
        // Single session object
        const archiveId = `import_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        chatIndex.archives.push({
          id: archiveId,
          label: parsed.label || 'Imported Chat',
          service: parsed.service || 'custom',
          source: 'archive',
          updatedAt: Date.now(),
          preview: parsed.messages[parsed.messages.length - 1]?.text?.slice(0, 160) || '',
          messageCount: parsed.messages.length,
          messages: parsed.messages
        });
        importedCount++;
      }
    } catch (err) {
      // Parse as Markdown text
      const lines = raw.split('\n');
      const messages = [];
      let currentRole = 'Message';
      let currentBuffer = [];

      for (const line of lines) {
        const headerMatch = line.match(/^###\s+(.+)$/);
        if (headerMatch) {
          if (currentBuffer.length > 0) {
            messages.push({
              id: `msg_imp_${messages.length}`,
              role: currentRole,
              text: currentBuffer.join('\n').trim(),
              snippet: currentBuffer.join('\n').trim().slice(0, 240),
              timestamp: Date.now()
            });
            currentBuffer = [];
          }
          currentRole = headerMatch[1].trim();
        } else {
          currentBuffer.push(line);
        }
      }

      if (currentBuffer.length > 0) {
        messages.push({
          id: `msg_imp_${messages.length}`,
          role: currentRole,
          text: currentBuffer.join('\n').trim(),
          snippet: currentBuffer.join('\n').trim().slice(0, 240),
          timestamp: Date.now()
        });
      }

      if (messages.length > 0) {
        const archiveId = `md_import_${Date.now()}`;
        chatIndex.archives.push({
          id: archiveId,
          label: 'Imported Markdown Transcript',
          service: 'custom',
          source: 'archive',
          updatedAt: Date.now(),
          preview: messages[0]?.snippet || '',
          messageCount: messages.length,
          messages: messages
        });
        importedCount = 1;
      }
    }

    if (importedCount > 0) {
      saveIndexToStorage(true);
      populateSessionFilterOptions();
      closeImportSubmodal();
      executeSearch();
      showToast(`Successfully imported ${importedCount} chat archive session(s).`);
    } else {
      alert('Could not parse the pasted text as a valid JSON chat archive or Markdown transcript.');
    }
  }

  function clearIndex() {
    chatIndex = {
      version: 2,
      lastIndexedAt: 0,
      sessions: {},
      archives: []
    };
    saveIndexToStorage(true);
    populateSessionFilterOptions();
    executeSearch();
  }

  // ================= Modal Open / Close Lifecycle =================

  function openSearchModal(initialQuery = '') {
    ensureDOM();
    if (isModalOpen) {
      if (initialQuery && searchInputEl) {
        searchInputEl.value = initialQuery;
        activeQuery = initialQuery;
        executeSearch();
      }
      return;
    }

    isModalOpen = true;
    previousFocusedElement = document.activeElement;

    // Electron crucial fix: disable webviews pointer events so they don't swallow inputs
    setWebviewsPointerEvents(false);

    backdropEl.classList.remove('hidden');

    // Populate sessions in filter dropdown
    populateSessionFilterOptions();

    // Scan active tab immediately in background so very latest conversation is indexed
    const activeAccId = (window.hubAPI && window.hubAPI.getActiveId) ?
      window.hubAPI.getActiveId() : window.activeId;
    if (activeAccId) {
      indexSingleWebview(activeAccId).then(() => {
        if (isModalOpen) executeSearch();
      });
    }

    if (searchInputEl) {
      searchInputEl.value = initialQuery;
      activeQuery = initialQuery;
      if (clearBtnEl) {
        clearBtnEl.classList.toggle('hidden', initialQuery.length === 0);
      }
      setTimeout(() => {
        searchInputEl.focus();
        searchInputEl.select();
      }, 50);
    }

    executeSearch();
  }

  function closeSearchModal() {
    if (!isModalOpen && (!backdropEl || backdropEl.classList.contains('hidden'))) return;

    isModalOpen = false;
    if (backdropEl) backdropEl.classList.add('hidden');
    if (importSubmodalEl) importSubmodalEl.classList.add('hidden');

    // Restore pointer events to webviews
    setWebviewsPointerEvents(true);

    if (previousFocusedElement && typeof previousFocusedElement.focus === 'function') {
      try {
        previousFocusedElement.focus();
      } catch (e) {}
    }
  }

  function toggleSearchModal() {
    if (isModalOpen) closeSearchModal();
    else openSearchModal();
  }

  // ================= Global Keyboard Shortcut Hook =================

  function handleGlobalKeyDown(e) {
    const isCtrlOrCmd = e.ctrlKey || e.metaKey;
    const isShift = e.shiftKey;
    const key = e.key;

    // Ctrl+Shift+F or Cmd+Shift+F: Open Full-Text Chat Search
    if (isCtrlOrCmd && isShift && (key === 'f' || key === 'F')) {
      e.preventDefault();
      e.stopPropagation();
      openSearchModal();
      return;
    }
  }

  // ================= Public API Surface =================

  global.ChatSearch = {
    openSearchModal: openSearchModal,
    closeSearchModal: closeSearchModal,
    toggleSearchModal: toggleSearchModal,
    search: searchIndex,
    indexAllWebviews: () => indexAllWebviews(false),
    indexWebview: indexSingleWebview,
    exportThreadToMarkdown: exportThreadToMarkdown,
    exportFullArchiveJSON: exportFullArchiveJSON,
    clearIndex: clearIndex,
    getIndex: () => chatIndex,
    isOpen: () => isModalOpen
  };

  // Attach global shortcut using capture phase
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', handleGlobalKeyDown, true);
  }

  // Initialize storage & DOM when ready
  loadIndexFromStorage();

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        ensureDOM();
        startAutoIndexer();
      });
    } else {
      ensureDOM();
      startAutoIndexer();
    }
  }

})(typeof window !== 'undefined' ? window : globalThis);
