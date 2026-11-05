/**
 * MultiAI Hub — Context Window Gauge & Token Heatmap Visualizer
 *
 * Executive Token Telemetry & Attention Risk Diagnostic Engine:
 * 1. Accurately models context window limits across AI providers:
 *    - Claude 3.5 Sonnet / 3 Opus: 200,000 tokens
 *    - Gemini 1.5 Pro: 1,000,000 / 2,000,000 tokens (toggleable / auto-detected)
 *    - ChatGPT-4o / 4o-mini: 128,000 tokens
 *    - DeepSeek-V3 / R1: 64,000 tokens
 *    - Mistral / Le Chat: 128,000 tokens
 *    - Perplexity: 32,000 tokens
 *    - Custom / Universal: default 128,000 tokens
 * 2. Visual Context Window Gauge:
 *    - SVG Radial Progress Gauge & Segmented Token Heatmap Bar.
 *    - Color transitions: Calm Emerald (<50%) -> Warm Amber (50%-80%) -> Critical Crimson (>80%).
 * 3. Token Composition Breakdown:
 *    - System Prompt & Framing baseline (~1,500 tokens).
 *    - User Messages & Instructions tokens.
 *    - AI Model Completions tokens.
 *    - Code Blocks, Syntax Blocks & Attachments tokens.
 *    - Available Headroom calculation.
 * 4. Smart Truncation Warning & Pruning Advisor:
 *    - Needle-in-a-Haystack attention diagnostics.
 *    - 1-Click "⚡ Context Compactor" (distillation prompt injection / copy).
 *    - 1-Click "⇥ Forward Context to New Tab".
 *    - 1-Click "💊 Snapshot to Capsule Hub".
 * 5. Live Ribbon Micro-Gauge:
 *    - Injected into top ribbon (#stage-left-info) next to active session chip.
 *    - Micro-progress bar and token pill: [||||....] 42k / 200k (21%).
 * 6. Cross-Tab Token Matrix:
 *    - Real-time token usage overview across all configured accounts/tabs.
 */

(function () {
  'use strict';

  // -------------------------------------------------------------------------
  // 1. PROVIDER LIMITS REGISTRY & CONFIGURATION
  // -------------------------------------------------------------------------

  const BASE_CONTEXT_LIMITS = {
    claude: 200000,           // 200k
    gemini: 1000000,          // 1M default (supports 2M toggle)
    'gemini-2m': 2000000,     // 2M Pro tier
    chatgpt: 128000,          // 128k
    deepseek: 64000,          // 64k
    mistral: 128000,          // 128k
    perplexity: 32000,        // 32k
    poe: 64000,               // 64k
    qwen: 128000,             // 128k
    custom: 128000            // 128k default
  };

  const SYSTEM_PROMPT_BASELINE_TOKENS = 1500;
  const LOCAL_STORAGE_OVERRIDES_KEY = 'multiai_context_limits_overrides';

  // State
  let modalBackdropEl = null;
  let modalEl = null;
  let ribbonMicroGaugeEl = null;
  let inspectedAccountId = null; // null = follow active tab
  let isModalOpen = false;
  let updateIntervalId = null;

  // Cache of calculated token breakdowns per tab
  // tabId => { totalTokens, systemTokens, userTokens, modelTokens, codeTokens, headroomTokens, pct, limit, modelName, turnCount }
  const tabContextCache = new Map();

  // Load custom user limit overrides from localStorage
  function loadLimitOverrides() {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_OVERRIDES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveLimitOverride(tabId, limit) {
    try {
      const overrides = loadLimitOverrides();
      if (!limit || limit === 'default') {
        delete overrides[tabId];
      } else {
        overrides[tabId] = Number(limit);
      }
      localStorage.setItem(LOCAL_STORAGE_OVERRIDES_KEY, JSON.stringify(overrides));
    } catch (e) {}
  }

  // -------------------------------------------------------------------------
  // 2. HUB STATE & WEBVIEW ACCESSORS
  // -------------------------------------------------------------------------

  function getHubAccounts() {
    if (window.hubAPI && typeof window.hubAPI.getAccounts === 'function') {
      try {
        const accs = window.hubAPI.getAccounts();
        if (Array.isArray(accs) && accs.length > 0) return accs;
      } catch (e) {}
    }
    if (typeof window.getAccountsList === 'function') {
      try {
        const accs = window.getAccountsList();
        if (Array.isArray(accs) && accs.length > 0) return accs;
      } catch (e) {}
    }
    if (Array.isArray(window.accounts)) {
      return window.accounts;
    }
    return [];
  }

  function getHubActiveId() {
    if (window.hubAPI && typeof window.hubAPI.getActiveId === 'function') {
      try {
        const id = window.hubAPI.getActiveId();
        if (id) return id;
      } catch (e) {}
    }
    if (typeof window.getActiveId === 'function') {
      try {
        const id = window.getActiveId();
        if (id) return id;
      } catch (e) {}
    }
    if (window.activeId) return window.activeId;
    const activeEl = document.querySelector('#session-list .session-item.active');
    return activeEl ? activeEl.dataset.id : null;
  }

  function getHubActiveAccount() {
    const id = getHubActiveId();
    if (!id) return null;
    const accs = getHubAccounts();
    return accs.find(a => a.id === id) || null;
  }

  function getHubWebview(id) {
    if (window.hubAPI && typeof window.hubAPI.getWebview === 'function') {
      try {
        const wv = window.hubAPI.getWebview(id);
        if (wv) return wv;
      } catch (e) {}
    }
    if (typeof window.getWebview === 'function') {
      try {
        const wv = window.getWebview(id);
        if (wv) return wv;
      } catch (e) {}
    }
    return document.querySelector(`#webview-host webview[data-id="${id}"]`);
  }

  function getHubTabUsage(id) {
    if (window.hubAPI && typeof window.hubAPI.getTabUsageMap === 'function') {
      try {
        const map = window.hubAPI.getTabUsageMap();
        if (map && map.get(id)) return map.get(id);
      } catch (e) {}
    }
    if (typeof window.getTabUsageMap === 'function') {
      try {
        const map = window.getTabUsageMap();
        if (map && map.get(id)) return map.get(id);
      } catch (e) {}
    }
    if (window.tabUsageMap && window.tabUsageMap.get(id)) {
      return window.tabUsageMap.get(id);
    }
    return null;
  }

  function showToastNotification(message) {
    if (window.hubAPI && typeof window.hubAPI.showToast === 'function') {
      window.hubAPI.showToast(message);
    } else if (typeof window.showToast === 'function') {
      window.showToast(message);
    } else {
      console.log('[ContextVisualizer]', message);
    }
  }

  // -------------------------------------------------------------------------
  // 3. CONTEXT LIMIT RESOLUTION & COLOR HARMONY
  // -------------------------------------------------------------------------

  function getEffectiveContextLimit(acc, telemetry) {
    if (!acc) return BASE_CONTEXT_LIMITS.custom;
    const overrides = loadLimitOverrides();
    if (overrides[acc.id]) {
      return overrides[acc.id];
    }

    const service = (acc.service || 'custom').toLowerCase();

    // Check Gemini 1M vs 2M
    if (service === 'gemini') {
      const modelStr = (telemetry?.model || '').toLowerCase();
      if (modelStr.includes('2m') || modelStr.includes('pro') || modelStr.includes('advanced')) {
        return BASE_CONTEXT_LIMITS['gemini-2m'];
      }
      return BASE_CONTEXT_LIMITS.gemini;
    }

    if (BASE_CONTEXT_LIMITS[service]) {
      return BASE_CONTEXT_LIMITS[service];
    }
    return BASE_CONTEXT_LIMITS.custom;
  }

  function getStatusTier(pct) {
    if (pct >= 80) {
      return {
        level: 'critical',
        color: '#ef4444',
        name: 'Critical Crimson',
        label: 'Critical Hazard (Silent Truncation Risk)',
        shortLabel: 'Truncation Hazard',
        healthTag: 'CRITICAL HAZARD',
        dotColor: '#ef4444',
        glow: 'rgba(239, 68, 68, 0.45)',
        alertHeading: 'Imminent Context Truncation Warning',
        alertText: 'Active session is at ' + pct.toFixed(1) + '% capacity. Models will silently discard or truncate initial instructions, constraints, and architecture framing!'
      };
    }
    if (pct >= 50) {
      return {
        level: 'warning',
        color: '#f59e0b',
        name: 'Warm Amber',
        label: 'Warm Amber (Attention Dilution & Softening)',
        shortLabel: 'Attention Softening',
        healthTag: 'ATTENTION DILUTION',
        dotColor: '#f59e0b',
        glow: 'rgba(245, 158, 11, 0.35)',
        alertHeading: 'Attention Dilution Proximity',
        alertText: 'Session is between 50% and 80% capacity. Middle-turn retrieval begins to soften ("Lost in the Middle"). Recommended to compress verbose code and error logs.'
      };
    }
    return {
      level: 'optimal',
      color: '#10b981',
      name: 'Calm Emerald',
      label: 'Calm Emerald (Optimal Needle Recall 99.8%)',
      shortLabel: 'Optimal Recall',
      healthTag: 'OPTIMAL RECALL',
      dotColor: '#10b981',
      glow: 'rgba(16, 185, 129, 0.35)',
      alertHeading: 'Context Window Healthy',
      alertText: 'Conversation memory is well within primary attention basin. Needle-in-a-haystack recall and reasoning accuracy are at peak performance.'
    };
  }

  function formatTokenNumber(num) {
    if (num === null || num === undefined) return '0';
    return Number(num).toLocaleString();
  }

  function formatCompactTokens(num) {
    if (num === null || num === undefined || isNaN(num)) return '0';
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(0) + 'k';
    }
    return String(num);
  }

  // -------------------------------------------------------------------------
  // 4. HIGH-PRECISION IN-GUEST DOM TOKEN EXTRACTION
  // -------------------------------------------------------------------------

  function buildGuestTokenExtractionScript() {
    return `
    (function() {
      try {
        let userText = '';
        let assistantText = '';
        let codeText = '';
        let attachmentCount = 0;

        // User turns detection
        const userNodes = document.querySelectorAll(
          '[data-message-author-role="user"], [data-testid="user-message"], .font-user-message, user-query, [data-test-id="user-query"], .human-turn'
        );
        userNodes.forEach(n => { userText += ' ' + (n.innerText || ''); });

        // Assistant turns detection
        const assistantNodes = document.querySelectorAll(
          '[data-message-author-role="assistant"], [data-testid="assistant-message"], model-response, [data-test-id="model-response"], .font-claude-message, .bot-turn'
        );
        assistantNodes.forEach(n => { assistantText += ' ' + (n.innerText || ''); });

        // Code blocks detection (pre, code blocks, syntax containers)
        const codeNodes = document.querySelectorAll('pre, pre code, [class*="code-block"], [class*="syntaxhighlighter"], div[data-language]');
        codeNodes.forEach(n => { codeText += ' ' + (n.innerText || ''); });

        // Attachments detection
        const attachNodes = document.querySelectorAll(
          '[class*="attachment"], [data-testid*="attachment"], [aria-label*="attachment"], [aria-label*="file"], .file-pill, [data-testid*="upload"]'
        );
        attachmentCount = attachNodes.length;

        // Full innerText fallback
        const fullText = (document.body ? document.body.innerText : '') || '';

        // Detect active model title if possible
        let detectedModel = '';
        const modelEl = document.querySelector(
          'button[aria-label*="Model selector"], .model-select-button, [data-test-id="gemini-header-model"], [data-testid="model-switcher-button"], button[aria-haspopup="menu"]'
        );
        if (modelEl) {
          detectedModel = (modelEl.textContent || '').trim().replace(/\\s+/g, ' ');
        }

        return {
          success: true,
          totalChars: fullText.length,
          userChars: userText.length,
          assistantChars: assistantText.length,
          codeChars: codeText.length,
          codeBlockCount: codeNodes.length,
          attachmentCount: attachmentCount,
          turnCount: Math.max(userNodes.length, Math.round(fullText.length / 1500)),
          detectedModel: detectedModel
        };
      } catch (err) {
        return { success: false, error: err.message };
      }
    })();
    `;
  }

  // -------------------------------------------------------------------------
  // 5. TOKEN ESTIMATION & COMPOSITION HARMONY
  // -------------------------------------------------------------------------

  async function calculateTabTokens(acc) {
    if (!acc) return null;
    const tabId = acc.id;
    const telemetry = getHubTabUsage(tabId);
    const limit = getEffectiveContextLimit(acc, telemetry);
    const wv = getHubWebview(tabId);

    let metrics = null;
    if (wv && typeof wv.executeJavaScript === 'function') {
      try {
        metrics = await wv.executeJavaScript(buildGuestTokenExtractionScript()).catch(() => null);
      } catch (e) {
        metrics = null;
      }
    }

    let userTokens = 0;
    let modelTokens = 0;
    let codeTokens = 0;
    let totalUsed = 0;
    let turnCount = telemetry?.turnCount || 0;
    let detectedModel = telemetry?.model || (acc.service ? acc.service.toUpperCase() : 'Custom Model');

    if (metrics && metrics.success && metrics.totalChars > 50) {
      // Natural language is ~4 characters per token; Code is denser (~3.3 characters per token)
      const userRawChars = Math.max(0, metrics.userChars);
      const assistantRawChars = Math.max(0, metrics.assistantChars);
      const codeRawChars = Math.max(0, metrics.codeChars);

      codeTokens = Math.ceil(codeRawChars / 3.3) + (metrics.attachmentCount * 400);

      if (userRawChars > 0 || assistantRawChars > 0) {
        userTokens = Math.ceil(userRawChars / 4.0);
        modelTokens = Math.ceil(assistantRawChars / 3.9);
      } else {
        // Fallback proportional calculation if specific message selectors were not exposed
        const remainingChars = Math.max(0, metrics.totalChars - codeRawChars);
        userTokens = Math.ceil((remainingChars * 0.32) / 4.0);
        modelTokens = Math.ceil((remainingChars * 0.68) / 3.9);
      }

      turnCount = Math.max(turnCount, metrics.turnCount || 0);
      if (metrics.detectedModel && !metrics.detectedModel.includes('\n')) {
        detectedModel = metrics.detectedModel;
      }
    } else if (telemetry && telemetry.contextTokens) {
      // Use telemetry cached data
      const baseToks = telemetry.contextTokens;
      userTokens = Math.round(baseToks * 0.30);
      modelTokens = Math.round(baseToks * 0.55);
      codeTokens = Math.round(baseToks * 0.15);
    } else {
      // Conservative minimal baseline
      userTokens = 0;
      modelTokens = 0;
      codeTokens = 0;
    }

    // System prompt baseline framing
    const systemTokens = SYSTEM_PROMPT_BASELINE_TOKENS;

    totalUsed = systemTokens + userTokens + modelTokens + codeTokens;

    // Cross-check against telemetry.contextTokens if higher
    if (telemetry && telemetry.contextTokens && telemetry.contextTokens > totalUsed) {
      const delta = telemetry.contextTokens - totalUsed;
      modelTokens += Math.round(delta * 0.7);
      userTokens += Math.round(delta * 0.3);
      totalUsed = systemTokens + userTokens + modelTokens + codeTokens;
    }

    const pct = Math.min(100, Math.max(0, (totalUsed / limit) * 100));
    const headroomTokens = Math.max(0, limit - totalUsed);

    const result = {
      tabId: tabId,
      acc: acc,
      limit: limit,
      totalTokens: totalUsed,
      systemTokens: systemTokens,
      userTokens: userTokens,
      modelTokens: modelTokens,
      codeTokens: codeTokens,
      headroomTokens: headroomTokens,
      pct: pct,
      status: getStatusTier(pct),
      modelName: detectedModel,
      turnCount: turnCount,
      timestamp: Date.now()
    };

    tabContextCache.set(tabId, result);
    return result;
  }

  function getCachedOrFallbackData(acc) {
    if (!acc) return null;
    if (tabContextCache.has(acc.id)) {
      return tabContextCache.get(acc.id);
    }
    const telemetry = getHubTabUsage(acc.id);
    const limit = getEffectiveContextLimit(acc, telemetry);
    const total = telemetry?.contextTokens ? telemetry.contextTokens + SYSTEM_PROMPT_BASELINE_TOKENS : SYSTEM_PROMPT_BASELINE_TOKENS;
    const pct = Math.min(100, (total / limit) * 100);

    return {
      tabId: acc.id,
      acc: acc,
      limit: limit,
      totalTokens: total,
      systemTokens: SYSTEM_PROMPT_BASELINE_TOKENS,
      userTokens: Math.round((total - SYSTEM_PROMPT_BASELINE_TOKENS) * 0.35),
      modelTokens: Math.round((total - SYSTEM_PROMPT_BASELINE_TOKENS) * 0.50),
      codeTokens: Math.round((total - SYSTEM_PROMPT_BASELINE_TOKENS) * 0.15),
      headroomTokens: Math.max(0, limit - total),
      pct: pct,
      status: getStatusTier(pct),
      modelName: telemetry?.model || acc.service,
      turnCount: telemetry?.turnCount || 0,
      timestamp: Date.now()
    };
  }

  // -------------------------------------------------------------------------
  // 6. LIVE RIBBON MICRO-GAUGE INJECTION & SYNC
  // -------------------------------------------------------------------------

  function ensureRibbonMicroGauge() {
    if (document.getElementById('context-micro-gauge-btn')) {
      ribbonMicroGaugeEl = document.getElementById('context-micro-gauge-btn');
      return ribbonMicroGaugeEl;
    }

    const stageLeftInfo = document.getElementById('stage-left-info');
    if (!stageLeftInfo) return null;

    const btn = document.createElement('button');
    btn.id = 'context-micro-gauge-btn';
    btn.className = 'context-micro-gauge-btn state-emerald';
    btn.title = 'Context Window Gauge & Token Heatmap (Click for breakdown)';
    btn.innerHTML = `
      <span class="context-micro-gauge-icon">🎛️</span>
      <div class="context-micro-gauge-track">
        <div id="micro-gauge-fill" class="context-micro-gauge-fill" style="width: 1%;"></div>
      </div>
      <span id="micro-gauge-label" class="context-micro-gauge-label">-- / --</span>
      <span id="micro-gauge-pct" class="context-micro-gauge-pct">(0%)</span>
    `;

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openContextModal();
    });

    // Insert after active-session-chip, before token-monitor-badge if present
    const monitorBadge = document.getElementById('token-monitor-badge');
    if (monitorBadge && monitorBadge.parentNode === stageLeftInfo) {
      stageLeftInfo.insertBefore(btn, monitorBadge);
    } else {
      stageLeftInfo.appendChild(btn);
    }

    ribbonMicroGaugeEl = btn;
    return btn;
  }

  function syncRibbonMicroGauge(data) {
    const btn = ensureRibbonMicroGauge();
    if (!btn || !data) return;

    const fillEl = document.getElementById('micro-gauge-fill');
    const labelEl = document.getElementById('micro-gauge-label');
    const pctEl = document.getElementById('micro-gauge-pct');

    const pct = data.pct || 0;
    const tier = data.status || getStatusTier(pct);

    btn.classList.remove('state-emerald', 'state-amber', 'state-crimson');
    btn.classList.add(`state-${tier.level}`);

    if (fillEl) {
      fillEl.style.width = `${Math.min(100, Math.max(2, pct))}%`;
    }

    const usedCompact = formatCompactTokens(data.totalTokens);
    const limitCompact = formatCompactTokens(data.limit);

    if (labelEl) {
      labelEl.textContent = `${usedCompact} / ${limitCompact}`;
    }

    if (pctEl) {
      pctEl.textContent = `(${pct.toFixed(0)}%)`;
      pctEl.style.color = tier.color;
    }

    btn.title = `Context Window: ${formatTokenNumber(data.totalTokens)} / ${formatTokenNumber(data.limit)} tokens (${pct.toFixed(1)}%)\nTier: ${tier.name}\n${tier.shortLabel}\nClick to open Context Heatmap & Pruning Advisor.`;
  }

  // -------------------------------------------------------------------------
  // 7. COMPACTOR PROMPTS & 1-CLICK ACTION TOOLS
  // -------------------------------------------------------------------------

  const CONTEXT_COMPACTOR_PROMPT = `### CONTEXT COMPACTOR & SESSION STATE DISTILLATION
Please synthesize our entire conversation into a high-density, structured executive memory state so we can continue in a clean context window without losing any progress or architectural fidelity:

1. **Current Goal & Scope**: The core objective and active requirements established so far.
2. **Key Decisions & Architecture**: All technical decisions, design choices, confirmed libraries, and verified constraints.
3. **Completed Work**: Bulleted summary of what has already been built, tested, and resolved.
4. **Current State & Blocking Issues**: Any unresolved errors, active edge cases, or pending refactors.
5. **Immediate Next Action Items**: The exact next 2-3 logical implementation steps to execute immediately.

Format concisely in markdown, omitting verbose conversational filler and intermediate failed attempts.`;

  async function injectCompactorPromptIntoActiveChat() {
    const activeAcc = getHubActiveAccount();
    const wv = activeAcc ? getHubWebview(activeAcc.id) : null;

    if (window.PromptLibrary && typeof window.PromptLibrary.injectTextIntoActiveChat === 'function') {
      const ok = await window.PromptLibrary.injectTextIntoActiveChat(CONTEXT_COMPACTOR_PROMPT, 'Context Compactor');
      if (ok) {
        showToastNotification('⚡ Injected Context Compactor prompt into active chat!');
        closeContextModal();
        return;
      }
    }

    if (typeof window.injectText === 'function' && wv) {
      try {
        await window.injectText(wv, CONTEXT_COMPACTOR_PROMPT, false);
        showToastNotification('⚡ Injected Context Compactor prompt into active chat!');
        closeContextModal();
        return;
      } catch (e) {}
    }

    // Fallback: Copy to clipboard
    try {
      await navigator.clipboard.writeText(CONTEXT_COMPACTOR_PROMPT);
      showToastNotification('📋 Copied Context Compactor prompt to clipboard! Paste into chat.');
    } catch (e) {
      showToastNotification('Failed to copy. Please copy manually.');
    }
  }

  function triggerForwardContext() {
    const fwdBtn = document.getElementById('forward-context-btn');
    if (fwdBtn) {
      closeContextModal();
      fwdBtn.click();
    } else {
      showToastNotification('Forward Context tool is ready in session menu.');
    }
  }

  function triggerSnapshotToCapsule() {
    if (window.hubAPI && typeof window.hubAPI.quickCaptureActive === 'function') {
      window.hubAPI.quickCaptureActive();
      showToastNotification('💊 Saved active context snapshot to Capsule Hub!');
      closeContextModal();
      return;
    }

    const captureBtn = document.getElementById('quick-capture-btn');
    if (captureBtn) {
      closeContextModal();
      captureBtn.click();
    } else {
      showToastNotification('Capsule capture button not found.');
    }
  }

  // -------------------------------------------------------------------------
  // 8. MODAL CONSTRUCTION & DOM INJECTION
  // -------------------------------------------------------------------------

  function ensureModalInDOM() {
    if (document.getElementById('context-visualizer-modal-backdrop')) {
      modalBackdropEl = document.getElementById('context-visualizer-modal-backdrop');
      modalEl = document.getElementById('context-visualizer-modal');
      return;
    }

    const backdrop = document.createElement('div');
    backdrop.id = 'context-visualizer-modal-backdrop';
    backdrop.className = 'hidden';

    backdrop.innerHTML = `
      <div id="context-visualizer-modal" role="dialog" aria-modal="true" aria-labelledby="context-modal-title">
        <!-- Header -->
        <div class="context-modal-header">
          <div class="context-modal-title-group">
            <div class="context-modal-icon-badge">🎛️</div>
            <div class="context-modal-titles">
              <h2 id="context-modal-title" class="context-modal-title">Context Window Gauge &amp; Token Heatmap</h2>
              <div id="context-modal-subtitle" class="context-modal-subtitle">Real-time Attention Fidelity &amp; Memory Diagnostics</div>
            </div>
          </div>
          <div class="context-modal-header-actions">
            <div class="context-modal-tab-select-wrap" title="Switch active tab inspected in gauge">
              <span class="context-modal-select-label">Tab:</span>
              <select id="context-tab-picker" class="context-modal-select">
                <!-- Populated dynamically -->
              </select>
            </div>
            <div class="context-limit-badge-toggle" title="Override context window limit for this session">
              <button class="context-limit-btn" data-limit="64000">64k</button>
              <button class="context-limit-btn" data-limit="128000">128k</button>
              <button class="context-limit-btn" data-limit="200000">200k</button>
              <button class="context-limit-btn" data-limit="1000000">1M</button>
              <button class="context-limit-btn" data-limit="2000000">2M</button>
            </div>
            <button id="context-modal-refresh-btn" class="context-modal-refresh-btn" title="Recalculate token metrics now">⟳</button>
            <button id="context-modal-close-btn" class="context-modal-close-btn" title="Close visualizer (Esc)">✕</button>
          </div>
        </div>

        <!-- Body -->
        <div id="context-modal-body" class="context-modal-body">
          <!-- Hero Section: Radial Progress & Health Diagnostics -->
          <div class="context-hero-grid">
            <!-- Radial SVG Gauge -->
            <div class="context-gauge-card">
              <div class="context-radial-wrap">
                <svg class="context-radial-svg" viewBox="0 0 160 160">
                  <circle class="context-radial-bg-ring" cx="80" cy="80" r="66"></circle>
                  <circle id="context-radial-progress" class="context-radial-progress-ring" cx="80" cy="80" r="66" stroke-dasharray="414.69" stroke-dashoffset="414.69"></circle>
                </svg>
                <div class="context-radial-inner">
                  <span id="radial-val-text" class="context-radial-value">0</span>
                  <span id="radial-max-text" class="context-radial-max">/ 0 tokens</span>
                  <span id="radial-pct-badge" class="context-radial-pct-badge">0% used</span>
                </div>
              </div>
              <div id="context-status-pill" class="context-gauge-status-pill">
                <span id="context-status-dot" class="context-status-dot"></span>
                <span id="context-status-text">Calm Emerald • Optimal Recall</span>
              </div>
            </div>

            <!-- Attention Diagnostics -->
            <div class="context-diagnostics-card">
              <div class="context-diag-header">
                <div class="context-diag-title">
                  <span>🧠 Attention &amp; Retrieval Fidelity</span>
                </div>
                <span id="context-health-tag" class="context-health-tag">OPTIMAL RECALL</span>
              </div>
              <p id="context-diag-desc" class="context-diag-desc">
                Conversation memory is within primary attention basin. Needle-in-a-haystack recall and reasoning precision are at peak efficiency.
              </p>
              <div class="context-stats-grid">
                <div class="context-stat-box">
                  <span class="context-stat-label">Used Tokens</span>
                  <span id="stat-used-tokens" class="context-stat-val">0</span>
                  <span id="stat-used-hint" class="context-stat-hint">Active session</span>
                </div>
                <div class="context-stat-box">
                  <span class="context-stat-label">Available Window</span>
                  <span id="stat-free-tokens" class="context-stat-val">0</span>
                  <span class="context-stat-hint">Headroom left</span>
                </div>
                <div class="context-stat-box">
                  <span class="context-stat-label">Conversation Turns</span>
                  <span id="stat-turn-count" class="context-stat-val">0</span>
                  <span class="context-stat-hint">User + Assistant</span>
                </div>
                <div class="context-stat-box">
                  <span class="context-stat-label">Est. Turns Left</span>
                  <span id="stat-est-turns-left" class="context-stat-val">~100+</span>
                  <span class="context-stat-hint">At current density</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Token Composition Heatmap Bar -->
          <div class="context-heatmap-bar-wrap">
            <div class="context-section-header">
              <span class="context-section-title">📊 Token Composition Heatmap</span>
              <span id="heatmap-total-summary" class="context-section-subtitle">0 / 0 tokens</span>
            </div>
            <div class="context-heatmap-bar-track" id="context-heatmap-track">
              <div id="seg-system" class="context-segment seg-system" style="width: 2%;" title="System Prompt"></div>
              <div id="seg-user" class="context-segment seg-user" style="width: 5%;" title="User Messages"></div>
              <div id="seg-model" class="context-segment seg-model" style="width: 8%;" title="Model Responses"></div>
              <div id="seg-code" class="context-segment seg-code" style="width: 3%;" title="Code &amp; Attachments"></div>
              <div id="seg-headroom" class="context-segment seg-headroom" style="width: 82%;" title="Available Headroom"></div>
            </div>
            <div class="context-heatmap-legend">
              <div class="legend-item"><span class="legend-color-box box-system"></span> System Prompt (~1.5k)</div>
              <div class="legend-item"><span class="legend-color-box box-user"></span> User Messages</div>
              <div class="legend-item"><span class="legend-color-box box-model"></span> AI Completions</div>
              <div class="legend-item"><span class="legend-color-box box-code"></span> Code &amp; Attachments</div>
              <div class="legend-item"><span class="legend-color-box box-headroom"></span> Free Headroom</div>
            </div>
          </div>

          <!-- Token Composition Breakdown 4-Cards Grid -->
          <div class="context-breakdown-grid">
            <!-- Card 1: System Prompt -->
            <div class="breakdown-card">
              <div class="breakdown-card-top">
                <span class="breakdown-card-title">⚙️ System &amp; Framing</span>
                <span id="card-badge-system" class="breakdown-badge badge-system">~1.5k</span>
              </div>
              <div class="breakdown-value-row">
                <span id="card-val-system" class="breakdown-tokens">1,500</span>
                <span class="breakdown-unit">tok</span>
              </div>
              <div class="breakdown-progress-track">
                <div id="card-prog-system" class="breakdown-progress-fill" style="width: 5%; background: #8b5cf6;"></div>
              </div>
              <p class="breakdown-desc">Base system prompt, persona directives, safety protocols, and provider tools framing.</p>
            </div>

            <!-- Card 2: User Messages -->
            <div class="breakdown-card">
              <div class="breakdown-card-top">
                <span class="breakdown-card-title">💬 User Prompts</span>
                <span id="card-badge-user" class="breakdown-badge badge-user">0%</span>
              </div>
              <div class="breakdown-value-row">
                <span id="card-val-user" class="breakdown-tokens">0</span>
                <span class="breakdown-unit">tok</span>
              </div>
              <div class="breakdown-progress-track">
                <div id="card-prog-user" class="breakdown-progress-fill" style="width: 0%; background: #3b82f6;"></div>
              </div>
              <p class="breakdown-desc">Questions, code references, multi-turn follow-ups, and instructions submitted by user.</p>
            </div>

            <!-- Card 3: AI Model Responses -->
            <div class="breakdown-card">
              <div class="breakdown-card-top">
                <span class="breakdown-card-title">🤖 Model Responses</span>
                <span id="card-badge-model" class="breakdown-badge badge-model">0%</span>
              </div>
              <div class="breakdown-value-row">
                <span id="card-val-model" class="breakdown-tokens">0</span>
                <span class="breakdown-unit">tok</span>
              </div>
              <div class="breakdown-progress-track">
                <div id="card-prog-model" class="breakdown-progress-fill" style="width: 0%; background: #10b981;"></div>
              </div>
              <p class="breakdown-desc">Assistant generation output, reasoning chains, conversational answers, and summaries.</p>
            </div>

            <!-- Card 4: Code & Attachments -->
            <div class="breakdown-card">
              <div class="breakdown-card-top">
                <span class="breakdown-card-title">💻 Code &amp; Artifacts</span>
                <span id="card-badge-code" class="breakdown-badge badge-code">0%</span>
              </div>
              <div class="breakdown-value-row">
                <span id="card-val-code" class="breakdown-tokens">0</span>
                <span class="breakdown-unit">tok</span>
              </div>
              <div class="breakdown-progress-track">
                <div id="card-prog-code" class="breakdown-progress-fill" style="width: 0%; background: #f59e0b;"></div>
              </div>
              <p class="breakdown-desc">Syntactic pre/code blocks, markdown diffs, document uploads, and attached context artifacts.</p>
            </div>
          </div>

          <!-- Smart Truncation Warning & Pruning Advisor -->
          <div class="context-advisor-box">
            <div class="context-section-header">
              <span class="context-section-title">🛡️ Smart Truncation Warning &amp; Pruning Advisor</span>
              <span class="context-section-subtitle">Prevent silent context eviction</span>
            </div>

            <div id="advisor-banner" class="advisor-alert-banner alert-emerald">
              <div class="advisor-alert-icon">⚡</div>
              <div class="advisor-alert-content">
                <div id="advisor-heading" class="advisor-alert-heading">Context Health: Optimal</div>
                <p id="advisor-text" class="advisor-alert-text">
                  Your prompt memory is currently within safe bounds. Early system directives and constraints are fully retained.
                </p>
              </div>
            </div>

            <!-- 1-Click Action Suite -->
            <div class="advisor-actions-row">
              <button id="advisor-compact-btn" class="advisor-btn advisor-btn-primary" title="Inject an executive distillation prompt into active chat">
                <span>⚡</span>
                <span>Context Compactor</span>
              </button>
              <button id="advisor-forward-btn" class="advisor-btn advisor-btn-forward" title="Hand off recent context to a clean session">
                <span>⇥</span>
                <span>Forward to New Session</span>
              </button>
              <button id="advisor-capsule-btn" class="advisor-btn advisor-btn-capsule" title="Snapshot active memory into Capsule Hub">
                <span>💊</span>
                <span>Snapshot to Capsule</span>
              </button>
              <button id="advisor-copy-compactor-btn" class="advisor-btn advisor-btn-secondary" title="Copy distillation prompt to clipboard">
                <span>📋</span>
                <span>Copy Compactor Prompt</span>
              </button>
            </div>

            <!-- Quick Pruning Tips -->
            <div class="advisor-tips-grid">
              <div class="advisor-tip-item">
                <div class="advisor-tip-header">
                  <span class="advisor-tip-title">Trim Error Stacks</span>
                  <span class="advisor-tip-badge">-8k tok</span>
                </div>
                <p class="advisor-tip-desc">Truncate verbose 100+ line terminal logs once the underlying bug has been identified.</p>
              </div>
              <div class="advisor-tip-item">
                <div class="advisor-tip-header">
                  <span class="advisor-tip-title">Compress Iterations</span>
                  <span class="advisor-tip-badge">-15k tok</span>
                </div>
                <p class="advisor-tip-desc">Synthesize multi-turn debugging back-and-forth into an architectural decision record.</p>
              </div>
              <div class="advisor-tip-item">
                <div class="advisor-tip-header">
                  <span class="advisor-tip-title">Handoff to Fresh Tab</span>
                  <span class="advisor-tip-badge">100% Reset</span>
                </div>
                <p class="advisor-tip-desc">Use Capsule Hub to forward key architectural state and restart with zero baggage.</p>
              </div>
            </div>
          </div>

          <!-- Cross-Tab Token Matrix -->
          <div class="context-tabs-overview-card">
            <div class="context-section-header">
              <span class="context-section-title">📑 Cross-Tab Token Consumption Overview</span>
              <span class="context-section-subtitle">Live footprint across all active AI accounts</span>
            </div>
            <div style="overflow-x: auto;">
              <table class="context-tabs-table">
                <thead>
                  <tr>
                    <th>Session / Provider</th>
                    <th>Model</th>
                    <th>Tokens Used</th>
                    <th>Capacity</th>
                    <th>Utilization</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody id="context-tabs-tbody">
                  <!-- Populated dynamically -->
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    modalBackdropEl = backdrop;
    modalEl = document.getElementById('context-visualizer-modal');

    // Attach Event Listeners
    setupModalEventListeners();
  }

  function setupModalEventListeners() {
    if (!modalBackdropEl) return;

    // Close on backdrop click (outside modal)
    modalBackdropEl.addEventListener('click', (e) => {
      if (e.target === modalBackdropEl) {
        closeContextModal();
      }
    });

    // Close on Close button
    const closeBtn = document.getElementById('context-modal-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', closeContextModal);
    }

    // Refresh button
    const refreshBtn = document.getElementById('context-modal-refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        refreshInspectedTab(true);
      });
    }

    // Tab picker dropdown
    const tabPicker = document.getElementById('context-tab-picker');
    if (tabPicker) {
      tabPicker.addEventListener('change', (e) => {
        inspectedAccountId = e.target.value;
        refreshInspectedTab(false);
      });
    }

    // Model Limit Toggle Buttons (64k, 128k, 200k, 1M, 2M)
    const limitBtns = modalBackdropEl.querySelectorAll('.context-limit-btn');
    limitBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetAcc = getInspectedAccount();
        if (!targetAcc) return;
        const lim = Number(btn.dataset.limit);
        saveLimitOverride(targetAcc.id, lim);
        limitBtns.forEach(b => b.classList.toggle('active', Number(b.dataset.limit) === lim));
        refreshInspectedTab(true);
        showToastNotification(`Context window limit set to ${formatCompactTokens(lim)} tokens`);
      });
    });

    // Advisor Action Buttons
    const compactBtn = document.getElementById('advisor-compact-btn');
    if (compactBtn) {
      compactBtn.addEventListener('click', injectCompactorPromptIntoActiveChat);
    }

    const forwardBtn = document.getElementById('advisor-forward-btn');
    if (forwardBtn) {
      forwardBtn.addEventListener('click', triggerForwardContext);
    }

    const capsuleBtn = document.getElementById('advisor-capsule-btn');
    if (capsuleBtn) {
      capsuleBtn.addEventListener('click', triggerSnapshotToCapsule);
    }

    const copyBtn = document.getElementById('advisor-copy-compactor-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(CONTEXT_COMPACTOR_PROMPT);
          showToastNotification('📋 Copied Context Compactor prompt to clipboard!');
        } catch (e) {
          showToastNotification('Failed to copy to clipboard.');
        }
      });
    }

    // Global keyboard listener for Esc
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isModalOpen) {
        closeContextModal();
      }
    });
  }

  // -------------------------------------------------------------------------
  // 9. MODAL DATA RENDERING & UI REFRESH
  // -------------------------------------------------------------------------

  function getInspectedAccount() {
    const accs = getHubAccounts();
    if (inspectedAccountId) {
      const found = accs.find(a => a.id === inspectedAccountId);
      if (found) return found;
    }
    return getHubActiveAccount() || accs[0] || null;
  }

  function populateTabPicker(activeAcc) {
    const picker = document.getElementById('context-tab-picker');
    if (!picker) return;

    const accs = getHubAccounts();
    picker.innerHTML = '';

    accs.forEach(acc => {
      const opt = document.createElement('option');
      opt.value = acc.id;
      const isCurrent = activeAcc && activeAcc.id === acc.id;
      opt.textContent = `${acc.label} (${acc.service ? acc.service.toUpperCase() : 'Custom'})${isCurrent ? ' [Active]' : ''}`;
      if (isCurrent) opt.selected = true;
      picker.appendChild(opt);
    });
  }

  function syncLimitToggleButtons(currentLimit) {
    const limitBtns = modalBackdropEl?.querySelectorAll('.context-limit-btn');
    if (!limitBtns) return;
    limitBtns.forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.limit) === Number(currentLimit));
    });
  }

  async function renderModalContent(acc, forceRecalculate = false) {
    if (!acc || !modalEl) return;

    // Update Header
    const titleEl = document.getElementById('context-modal-title');
    const subtitleEl = document.getElementById('context-modal-subtitle');
    if (titleEl) {
      titleEl.textContent = `Context Window: "${acc.label}"`;
    }
    if (subtitleEl) {
      subtitleEl.textContent = `Provider: ${acc.service ? acc.service.toUpperCase() : 'Custom'} • Live Memory & Attention Heatmap`;
    }

    populateTabPicker(acc);

    // Calculate or retrieve data
    let data = null;
    if (forceRecalculate) {
      data = await calculateTabTokens(acc);
    } else {
      data = getCachedOrFallbackData(acc);
    }

    if (!data) return;

    syncLimitToggleButtons(data.limit);

    // 1. Radial SVG Gauge Update
    const circle = document.getElementById('context-radial-progress');
    const radialVal = document.getElementById('radial-val-text');
    const radialMax = document.getElementById('radial-max-text');
    const radialPctBadge = document.getElementById('radial-pct-badge');
    const statusDot = document.getElementById('context-status-dot');
    const statusText = document.getElementById('context-status-text');

    const circumference = 2 * Math.PI * 66; // r=66 -> ~414.69
    const pctClamped = Math.min(100, Math.max(0, data.pct));
    const offset = circumference - (pctClamped / 100) * circumference;
    const tier = data.status || getStatusTier(pctClamped);

    if (circle) {
      circle.style.stroke = tier.color;
      circle.style.strokeDashoffset = String(offset);
    }

    if (radialVal) radialVal.textContent = formatTokenNumber(data.totalTokens);
    if (radialMax) radialMax.textContent = `/ ${formatTokenNumber(data.limit)} max`;
    if (radialPctBadge) {
      radialPctBadge.textContent = `${pctClamped.toFixed(1)}% used`;
      radialPctBadge.style.color = tier.color;
      radialPctBadge.style.background = tier.glow;
      radialPctBadge.style.borderColor = tier.color + '55';
    }

    if (statusDot) {
      statusDot.style.background = tier.color;
      statusDot.style.boxShadow = `0 0 8px ${tier.color}`;
    }
    if (statusText) {
      statusText.textContent = tier.label;
    }

    // 2. Attention Diagnostics Card Update
    const healthTag = document.getElementById('context-health-tag');
    const diagDesc = document.getElementById('context-diag-desc');
    const statUsed = document.getElementById('stat-used-tokens');
    const statFree = document.getElementById('stat-free-tokens');
    const statTurns = document.getElementById('stat-turn-count');
    const statTurnsLeft = document.getElementById('stat-est-turns-left');

    if (healthTag) {
      healthTag.textContent = tier.healthTag;
      healthTag.style.color = tier.color;
      healthTag.style.borderColor = tier.color + '55';
      healthTag.style.background = tier.glow;
    }
    if (diagDesc) {
      diagDesc.textContent = tier.alertText;
    }
    if (statUsed) statUsed.textContent = formatTokenNumber(data.totalTokens);
    if (statFree) statFree.textContent = formatTokenNumber(data.headroomTokens);
    if (statTurns) statTurns.textContent = String(data.turnCount || 0);

    if (statTurnsLeft) {
      const avgTurnTokens = data.turnCount > 0 ? Math.round(data.totalTokens / data.turnCount) : 1200;
      const estLeft = Math.max(0, Math.floor(data.headroomTokens / Math.max(600, avgTurnTokens)));
      statTurnsLeft.textContent = estLeft > 100 ? '~100+' : `~${estLeft}`;
    }

    // 3. Segmented Heatmap Bar Update
    const segSystem = document.getElementById('seg-system');
    const segUser = document.getElementById('seg-user');
    const segModel = document.getElementById('seg-model');
    const segCode = document.getElementById('seg-code');
    const segHeadroom = document.getElementById('seg-headroom');
    const heatmapSummary = document.getElementById('heatmap-total-summary');

    const totalLim = data.limit;
    const sysPct = ((data.systemTokens / totalLim) * 100);
    const userPct = ((data.userTokens / totalLim) * 100);
    const modelPct = ((data.modelTokens / totalLim) * 100);
    const codePct = ((data.codeTokens / totalLim) * 100);
    const headroomPct = Math.max(0, 100 - (sysPct + userPct + modelPct + codePct));

    if (segSystem) {
      segSystem.style.width = `${sysPct.toFixed(2)}%`;
      segSystem.title = `System Prompt: ${formatTokenNumber(data.systemTokens)} tokens (${sysPct.toFixed(1)}%)`;
    }
    if (segUser) {
      segUser.style.width = `${userPct.toFixed(2)}%`;
      segUser.title = `User Messages: ${formatTokenNumber(data.userTokens)} tokens (${userPct.toFixed(1)}%)`;
    }
    if (segModel) {
      segModel.style.width = `${modelPct.toFixed(2)}%`;
      segModel.title = `Model Responses: ${formatTokenNumber(data.modelTokens)} tokens (${modelPct.toFixed(1)}%)`;
    }
    if (segCode) {
      segCode.style.width = `${codePct.toFixed(2)}%`;
      segCode.title = `Code & Attachments: ${formatTokenNumber(data.codeTokens)} tokens (${codePct.toFixed(1)}%)`;
    }
    if (segHeadroom) {
      segHeadroom.style.width = `${headroomPct.toFixed(2)}%`;
      segHeadroom.title = `Available Headroom: ${formatTokenNumber(data.headroomTokens)} tokens (${headroomPct.toFixed(1)}%)`;
    }
    if (heatmapSummary) {
      heatmapSummary.textContent = `${formatTokenNumber(data.totalTokens)} / ${formatTokenNumber(totalLim)} tokens (${pctClamped.toFixed(1)}%)`;
    }

    // 4. Breakdown Cards (4 Cards)
    // System Card
    const cardValSystem = document.getElementById('card-val-system');
    const cardBadgeSystem = document.getElementById('card-badge-system');
    const cardProgSystem = document.getElementById('card-prog-system');
    if (cardValSystem) cardValSystem.textContent = formatTokenNumber(data.systemTokens);
    if (cardBadgeSystem) cardBadgeSystem.textContent = `${((data.systemTokens / data.totalTokens) * 100).toFixed(0)}%`;
    if (cardProgSystem) cardProgSystem.style.width = `${Math.min(100, (data.systemTokens / totalLim) * 100)}%`;

    // User Card
    const cardValUser = document.getElementById('card-val-user');
    const cardBadgeUser = document.getElementById('card-badge-user');
    const cardProgUser = document.getElementById('card-prog-user');
    if (cardValUser) cardValUser.textContent = formatTokenNumber(data.userTokens);
    if (cardBadgeUser) cardBadgeUser.textContent = `${((data.userTokens / data.totalTokens) * 100).toFixed(0)}%`;
    if (cardProgUser) cardProgUser.style.width = `${Math.min(100, (data.userTokens / totalLim) * 100)}%`;

    // Model Card
    const cardValModel = document.getElementById('card-val-model');
    const cardBadgeModel = document.getElementById('card-badge-model');
    const cardProgModel = document.getElementById('card-prog-model');
    if (cardValModel) cardValModel.textContent = formatTokenNumber(data.modelTokens);
    if (cardBadgeModel) cardBadgeModel.textContent = `${((data.modelTokens / data.totalTokens) * 100).toFixed(0)}%`;
    if (cardProgModel) cardProgModel.style.width = `${Math.min(100, (data.modelTokens / totalLim) * 100)}%`;

    // Code Card
    const cardValCode = document.getElementById('card-val-code');
    const cardBadgeCode = document.getElementById('card-badge-code');
    const cardProgCode = document.getElementById('card-prog-code');
    if (cardValCode) cardValCode.textContent = formatTokenNumber(data.codeTokens);
    if (cardBadgeCode) cardBadgeCode.textContent = `${((data.codeTokens / data.totalTokens) * 100).toFixed(0)}%`;
    if (cardProgCode) cardProgCode.style.width = `${Math.min(100, (data.codeTokens / totalLim) * 100)}%`;

    // 5. Advisor Alert Banner
    const advBanner = document.getElementById('advisor-banner');
    const advHeading = document.getElementById('advisor-heading');
    const advText = document.getElementById('advisor-text');
    if (advBanner) {
      advBanner.className = `advisor-alert-banner alert-${tier.level}`;
    }
    if (advHeading) {
      advHeading.textContent = tier.alertHeading;
    }
    if (advText) {
      advText.textContent = tier.alertText;
    }

    // 6. Cross-Tab Matrix
    renderCrossTabMatrix();

    // Also sync the Ribbon micro-gauge if this is the active account
    const activeAcc = getHubActiveAccount();
    if (activeAcc && activeAcc.id === acc.id) {
      syncRibbonMicroGauge(data);
    }
  }

  function renderCrossTabMatrix() {
    const tbody = document.getElementById('context-tabs-tbody');
    if (!tbody) return;

    const accs = getHubAccounts();
    const activeId = getHubActiveId();
    const currentInspected = getInspectedAccount();

    tbody.innerHTML = '';

    accs.forEach(acc => {
      const data = getCachedOrFallbackData(acc);
      const tr = document.createElement('tr');
      const isInspected = currentInspected && currentInspected.id === acc.id;
      const isActive = activeId === acc.id;

      if (isInspected) tr.classList.add('active-tab-row');

      const pct = data ? data.pct : 0;
      const tier = getStatusTier(pct);
      const dotColor = (acc.color || '#60a5fa');

      tr.innerHTML = `
        <td>
          <div class="tab-session-cell">
            <span class="tab-service-dot" style="background: ${dotColor};"></span>
            <span class="tab-session-label">${acc.label}</span>
            ${isActive ? '<span class="tab-active-indicator">Active</span>' : ''}
          </div>
        </td>
        <td style="color: #94a3b8;">${data?.modelName || acc.service || 'Default'}</td>
        <td class="tab-metric-mono">${formatTokenNumber(data?.totalTokens || 0)}</td>
        <td class="tab-metric-mono" style="color: #94a3b8;">${formatCompactTokens(data?.limit || 128000)}</td>
        <td>
          <div class="tab-progress-wrap">
            <div class="tab-progress-track">
              <div class="tab-progress-fill" style="width: ${Math.min(100, Math.max(2, pct))}%; background: ${tier.color};"></div>
            </div>
            <span class="tab-metric-mono" style="color: ${tier.color}; font-size: 11px;">${pct.toFixed(0)}%</span>
          </div>
        </td>
        <td>
          <button class="tab-action-btn" data-account-id="${acc.id}">
            ${isInspected ? '✓ Inspected' : 'Inspect'}
          </button>
        </td>
      `;

      const btn = tr.querySelector('.tab-action-btn');
      if (btn) {
        btn.addEventListener('click', () => {
          inspectedAccountId = acc.id;
          refreshInspectedTab(false);
        });
      }

      tbody.appendChild(tr);
    });
  }

  async function refreshInspectedTab(force = false) {
    const acc = getInspectedAccount();
    if (acc) {
      await renderModalContent(acc, force);
    }
  }

  // -------------------------------------------------------------------------
  // 10. MODAL CONTROLS: OPEN, CLOSE, TOGGLE
  // -------------------------------------------------------------------------

  async function openContextModal() {
    ensureModalInDOM();
    if (!modalBackdropEl) return;

    isModalOpen = true;
    modalBackdropEl.classList.remove('hidden');

    // Follow active tab unless explicitly inspected
    const activeAcc = getHubActiveAccount();
    if (!inspectedAccountId && activeAcc) {
      inspectedAccountId = activeAcc.id;
    }

    await refreshInspectedTab(true);
  }

  function closeContextModal() {
    if (!modalBackdropEl) return;
    isModalOpen = false;
    modalBackdropEl.classList.add('hidden');
  }

  function toggleContextModal() {
    if (isModalOpen) closeContextModal();
    else openContextModal();
  }

  // -------------------------------------------------------------------------
  // 11. BACKGROUND SYNC & POLLING ENGINE
  // -------------------------------------------------------------------------

  async function updateActiveMicroGauge() {
    const activeAcc = getHubActiveAccount();
    if (!activeAcc) return;

    // Check if we need to calculate or use cached
    const data = await calculateTabTokens(activeAcc);
    if (data) {
      syncRibbonMicroGauge(data);
    }

    // If modal is currently open and inspecting active tab, refresh it too
    if (isModalOpen) {
      const inspected = getInspectedAccount();
      if (inspected && inspected.id === activeAcc.id) {
        renderModalContent(activeAcc, false);
      }
    }
  }

  function startBackgroundSync() {
    if (updateIntervalId) clearInterval(updateIntervalId);

    // Initial update after DOM settles
    setTimeout(() => {
      ensureRibbonMicroGauge();
      updateActiveMicroGauge();
    }, 400);

    // Periodic telemetry update every 5 seconds
    updateIntervalId = setInterval(() => {
      updateActiveMicroGauge();
    }, 5000);
  }

  // Hook into tab switches
  function hookTabSwitches() {
    // 1. Observe changes to active-label in ribbon
    const activeLabelEl = document.getElementById('active-label');
    if (activeLabelEl) {
      const observer = new MutationObserver(() => {
        inspectedAccountId = null; // reset to follow active tab
        setTimeout(updateActiveMicroGauge, 150);
      });
      observer.observe(activeLabelEl, { childList: true, characterData: true, subtree: true });
    }

    // 2. Wrap window.switchTo if exposed
    if (typeof window.switchTo === 'function' && !window.switchTo.__cv_wrapped__) {
      const originalSwitchTo = window.switchTo;
      window.switchTo = function (...args) {
        const ret = originalSwitchTo.apply(this, args);
        inspectedAccountId = null;
        setTimeout(updateActiveMicroGauge, 200);
        return ret;
      };
      window.switchTo.__cv_wrapped__ = true;
    }

    // 3. Listen to clicks on session list
    const sessionList = document.getElementById('session-list');
    if (sessionList) {
      sessionList.addEventListener('click', () => {
        inspectedAccountId = null;
        setTimeout(updateActiveMicroGauge, 300);
      });
    }
  }

  // -------------------------------------------------------------------------
  // 12. PUBLIC API: window.ContextVisualizer
  // -------------------------------------------------------------------------

  const ContextVisualizer = {
    openContextModal,
    closeContextModal,
    toggleContextModal,

    getActiveContextData: () => {
      const activeAcc = getHubActiveAccount();
      return activeAcc ? getCachedOrFallbackData(activeAcc) : null;
    },

    getTabContextData: (tabId) => {
      const accs = getHubAccounts();
      const acc = accs.find(a => a.id === tabId);
      return acc ? getCachedOrFallbackData(acc) : null;
    },

    getAllTabsData: () => {
      const accs = getHubAccounts();
      return accs.map(acc => getCachedOrFallbackData(acc));
    },

    setTabContextLimit: (tabId, limit) => {
      saveLimitOverride(tabId, limit);
      const accs = getHubAccounts();
      const acc = accs.find(a => a.id === tabId);
      if (acc) calculateTabTokens(acc);
      if (isModalOpen) refreshInspectedTab(true);
    },

    compactContext: injectCompactorPromptIntoActiveChat,
    forwardContext: triggerForwardContext,
    snapshotToCapsule: triggerSnapshotToCapsule,

    refresh: () => {
      updateActiveMicroGauge();
      if (isModalOpen) refreshInspectedTab(true);
    },

    // Diagnostics & constants
    CONTEXT_LIMITS: BASE_CONTEXT_LIMITS,
    SYSTEM_BASELINE: SYSTEM_PROMPT_BASELINE_TOKENS,
    COMPACTOR_PROMPT: CONTEXT_COMPACTOR_PROMPT
  };

  // Expose on window
  window.ContextVisualizer = ContextVisualizer;

  // Initialize
  function init() {
    ensureRibbonMicroGauge();
    ensureModalInDOM();
    hookTabSwitches();
    startBackgroundSync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
