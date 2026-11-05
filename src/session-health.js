/**
 * MultiAI Hub — Session Health Diagnostics & Auto-Backup System
 * =============================================================================
 * Real-time health monitoring, automated snapshots, and BotGuard recovery
 * for MultiAI Hub multi-account desktop environments.
 *
 * Core Features exposed on `window.SessionHealth`:
 * - openHealthDashboard(): opens the full diagnostics modal (#session-health-modal)
 * - closeHealthDashboard(): closes the diagnostics modal
 * - runDiagnostics(accountId): probes readyState, URL, auth/error walls for one account
 * - runAllDiagnostics(): probes all configured accounts concurrently
 * - softReload(accountId): reloads without cache wipe
 * - hardReloadAndClearBotGuard(accountId): flushes BotGuard/Google cookies & hard reloads
 * - reconnectViaChrome(accountId): triggers real Chrome bridge OAuth handshake
 * - createSnapshot(trigger, title): snapshots configs to localStorage.getItem('multiai_backups')
 * - getSnapshots(): returns all saved backup snapshots
 * - restoreSnapshot(snapshotId): 1-click restore point with pre-restore safety snapshot
 * - exportDiagnosticReport(): downloads JSON summary of partitions, webviews, and health
 * =============================================================================
 */

(function (global) {
  'use strict';

  // Constants & Keys
  const STORAGE_BACKUPS_KEY = 'multiai_backups';
  const MAX_SNAPSHOTS = 25;
  const PROBE_TIMEOUT_MS = 3500;
  const STALLED_THRESHOLD_MS = 15000;
  const AUTO_PROBE_INTERVAL_MS = 45000;

  // In-Memory Health State Store: accountId -> DiagnosticResult
  const healthCache = new Map();

  // Load tracking for stalled detection: accountId -> timestamp (ms)
  const loadingStartTimes = new Map();

  // Active View Filter & State
  let currentFilter = 'all'; // 'all' | 'action' | 'stalled' | 'healthy'
  let currentSearchQuery = '';
  let activeTabMode = 'diagnostics'; // 'diagnostics' | 'backups'
  let isDashboardOpen = false;
  let autoProbeTimer = null;
  let saveAccountsDebounceTimer = null;

  // ---------------------------------------------------------------------------
  // Account & Webview Accessor Utilities
  // ---------------------------------------------------------------------------

  function getAccounts() {
    if (global.hubAPI && typeof global.hubAPI.getAccounts === 'function') {
      try {
        const accs = global.hubAPI.getAccounts();
        if (Array.isArray(accs)) return accs;
      } catch (e) {}
    }
    if (Array.isArray(global.accounts)) {
      return global.accounts;
    }
    return [];
  }

  function getWebview(accountId) {
    if (global.hubAPI && typeof global.hubAPI.getWebview === 'function') {
      const wv = global.hubAPI.getWebview(accountId);
      if (wv) return wv;
    }
    if (typeof global.getWebview === 'function') {
      const wv = global.getWebview(accountId);
      if (wv) return wv;
    }
    if (typeof document !== 'undefined') {
      return document.querySelector(`#webview-host webview[data-id="${accountId}"]`);
    }
    return null;
  }

  function showHubToast(message, duration = 3500) {
    if (typeof global.showToast === 'function') {
      global.showToast(message, duration);
      return;
    }
    const toastEl = document.getElementById('capsule-toast') || document.getElementById('session-health-toast');
    if (toastEl) {
      toastEl.textContent = message;
      toastEl.classList.remove('hidden');
      clearTimeout(toastEl._timer);
      toastEl._timer = setTimeout(() => {
        toastEl.classList.add('hidden');
      }, duration);
    }
  }

  // ---------------------------------------------------------------------------
  // Automated Snapshots & Backups Storage Engine
  // ---------------------------------------------------------------------------

  function getSnapshots() {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(STORAGE_BACKUPS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.warn('[SessionHealth] Failed to parse backups from localStorage:', err);
      return [];
    }
  }

  function saveSnapshotsList(snapshots) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(STORAGE_BACKUPS_KEY, JSON.stringify(snapshots));
    } catch (err) {
      console.error('[SessionHealth] Error saving snapshots to localStorage:', err);
    }
  }

  function createSnapshot(trigger = 'manual', title = '') {
    const currentAccounts = getAccounts();
    if (!currentAccounts || currentAccounts.length === 0) return null;

    const snapshots = getSnapshots();
    const now = Date.now();
    const dateFormatted = new Date(now).toLocaleString();

    let defaultTitle = '';
    if (trigger === 'daily_auto') {
      defaultTitle = `Daily Auto-Backup (${currentAccounts.length} accounts)`;
    } else if (trigger === 'accounts_change') {
      defaultTitle = `Auto-Save on Account Modification (${currentAccounts.length} accounts)`;
    } else if (trigger === 'pre_restore') {
      defaultTitle = `Pre-Restore Safety Backup (${currentAccounts.length} accounts)`;
    } else {
      defaultTitle = title || `Manual Snapshot (${currentAccounts.length} accounts)`;
    }

    const newSnapshot = {
      id: `snap_${now}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      dateFormatted,
      trigger,
      title: title || defaultTitle,
      accountCount: currentAccounts.length,
      accounts: JSON.parse(JSON.stringify(currentAccounts))
    };

    // Keep newest first, limit to MAX_SNAPSHOTS
    snapshots.unshift(newSnapshot);
    if (snapshots.length > MAX_SNAPSHOTS) {
      snapshots.length = MAX_SNAPSHOTS;
    }

    saveSnapshotsList(snapshots);
    console.log(`[SessionHealth] Snapshot created: "${newSnapshot.title}" (${newSnapshot.id})`);

    // Re-render backups list if modal open
    if (isDashboardOpen && activeTabMode === 'backups') {
      renderBackupsList();
    }

    return newSnapshot;
  }

  function checkDailyAutoBackup() {
    const snapshots = getSnapshots();
    const todayStr = new Date().toDateString();

    const hasTodayBackup = snapshots.some(snap => {
      return (
        snap.trigger === 'daily_auto' &&
        new Date(snap.timestamp).toDateString() === todayStr
      );
    });

    if (!hasTodayBackup && getAccounts().length > 0) {
      createSnapshot('daily_auto');
    }
  }

  function onAccountsChanged(accounts) {
    clearTimeout(saveAccountsDebounceTimer);
    saveAccountsDebounceTimer = setTimeout(() => {
      const snapshots = getSnapshots();
      const latest = snapshots[0];
      const currentJson = JSON.stringify(accounts || getAccounts());

      // Only backup if state actually changed from latest snapshot
      if (!latest || JSON.stringify(latest.accounts) !== currentJson) {
        createSnapshot('accounts_change');
        runAllDiagnostics().catch(() => null);
      }
    }, 4000);
  }

  async function restoreSnapshot(snapshotId) {
    const snapshots = getSnapshots();
    const snap = snapshots.find(s => s.id === snapshotId);
    if (!snap) {
      showHubToast('⚠️ Snapshot not found.');
      return false;
    }

    const confirmed = confirm(
      `Restore workspace to "${snap.title}" (${snap.dateFormatted})?\n\n` +
      `This will restore ${snap.accountCount} account(s). A safety backup of your current state will be created first.`
    );
    if (!confirmed) return false;

    // Safety backup of current state
    createSnapshot('pre_restore');

    const accountsToRestore = JSON.parse(JSON.stringify(snap.accounts));

    try {
      // 1. Save to disk via main process
      if (global.hub && typeof global.hub.saveAccounts === 'function') {
        await global.hub.saveAccounts(accountsToRestore);
      }

      // 2. Update renderer memory & webviews
      if (global.hubAPI && typeof global.hubAPI.restoreAccounts === 'function') {
        await global.hubAPI.restoreAccounts(accountsToRestore);
      } else {
        const liveAccs = getAccounts();
        liveAccs.length = 0;
        accountsToRestore.forEach(a => liveAccs.push(a));
        if (typeof global.persistAccounts === 'function') global.persistAccounts();
        if (typeof global.renderSidebar === 'function') global.renderSidebar();
      }

      showHubToast(`✅ Restored ${accountsToRestore.length} accounts from snapshot!`, 4000);

      // Re-probe and update modal
      await runAllDiagnostics();
      renderDashboardUI();
      return true;
    } catch (err) {
      console.error('[SessionHealth] Error restoring snapshot:', err);
      showHubToast(`❌ Restore failed: ${err.message}`, 5000);
      return false;
    }
  }

  function deleteSnapshot(snapshotId) {
    const snapshots = getSnapshots();
    const updated = snapshots.filter(s => s.id !== snapshotId);
    saveSnapshotsList(updated);
    showHubToast('🗑 Snapshot deleted.');
    renderBackupsList();
  }

  function exportSnapshot(snapshotId) {
    const snapshots = getSnapshots();
    const snap = snapshots.find(s => s.id === snapshotId);
    if (!snap) return;

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(snap, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `multiai-snapshot-${snap.id}.json`);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
    showHubToast(`⬇ Exported snapshot "${snap.title}"!`);
  }

  // ---------------------------------------------------------------------------
  // Diagnostic Probing Engine
  // ---------------------------------------------------------------------------

  async function probeAccount(acc) {
    // 1. Webview existence
    const wv = getWebview(acc.id);
    if (!wv) {
      return {
        accountId: acc.id,
        label: acc.label,
        service: acc.service,
        partition: acc.partition,
        group: acc.group || '',
        status: 'action',
        statusLabel: 'Action Needed',
        statusClass: 'status-action',
        badgeIcon: '🔴',
        readyState: 'missing',
        currentUrl: acc.url || '',
        pingMs: 0,
        reason: 'Webview element not attached to host DOM',
        actionSuggestion: 'Run Soft Reload to recreate webview',
        lastChecked: Date.now()
      };
    }

    let currentUrl = acc.url || '';
    try {
      currentUrl = wv.getURL() || acc.url || '';
    } catch (e) {}

    // Check stalled state from loading duration
    let isCurrentlyLoading = false;
    try {
      isCurrentlyLoading = Boolean(wv.isLoading && wv.isLoading());
    } catch (e) {}

    const loadStartTime = loadingStartTimes.get(acc.id);
    if (isCurrentlyLoading && loadStartTime && (Date.now() - loadStartTime > STALLED_THRESHOLD_MS)) {
      return {
        accountId: acc.id,
        label: acc.label,
        service: acc.service,
        partition: acc.partition,
        group: acc.group || '',
        status: 'stalled',
        statusLabel: 'Connecting / Stalled',
        statusClass: 'status-stalled',
        badgeIcon: '🟡',
        readyState: 'hanging',
        currentUrl: currentUrl,
        pingMs: Date.now() - loadStartTime,
        reason: 'Page load taking longer than 15s (slow network or hanging socket)',
        actionSuggestion: 'Click "Soft Reload" or check network connection',
        lastChecked: Date.now()
      };
    }

    // 3. Probing webview DOM via privileged executeJavaScript
    const startTime = performance.now();
    let probeData = null;
    let probeError = null;

    try {
      const probeCode = `(function() {
        try {
          const bodyText = (document.body && document.body.innerText) ? document.body.innerText : '';
          const title = document.title || '';
          const url = window.location.href;

          // 1. Google BotGuard & "Browser Not Secure" Banner Detection
          const isGoogleBlock = Boolean(
            bodyText.includes('This browser or app may not be secure') ||
            bodyText.includes("Couldn't sign you in") ||
            bodyText.includes('Try using a different browser') ||
            bodyText.includes('For your protection') ||
            bodyText.includes('browser or app isn') ||
            bodyText.includes('To help protect your account, Google doesn’t let you sign in')
          );

          // 2. Cloudflare Challenge / Turnstile Detection
          const isCloudflare = Boolean(
            title.includes('Just a moment...') ||
            title.includes('Attention Required!') ||
            title.includes('Security Check') ||
            document.querySelector('#challenge-running, #challenge-form, #cf-challenge-running, iframe[src*="cloudflare"]')
          );

          // 3. Login Wall & Expired Session Detection
          const isLoginWall = Boolean(
            url.includes('accounts.google.com') ||
            url.includes('google.com/signin') ||
            url.includes('google.com/ServiceLogin') ||
            url.includes('claude.ai/login') ||
            url.includes('chatgpt.com/auth') ||
            url.includes('chat.deepseek.com/sign_in') ||
            bodyText.includes('Sign in to continue') ||
            bodyText.includes('Log in to continue') ||
            bodyText.includes('Session expired') ||
            bodyText.includes('Your session has ended')
          );

          // 4. Network Error Banner Detection
          const isNetworkError = Boolean(
            title.includes('Problem loading page') ||
            bodyText.includes('ERR_INTERNET_DISCONNECTED') ||
            bodyText.includes('ERR_CONNECTION_REFUSED') ||
            bodyText.includes('ERR_NAME_NOT_RESOLVED') ||
            bodyText.includes('ERR_TIMED_OUT') ||
            bodyText.includes('site can’t be reached') ||
            bodyText.includes('No internet')
          );

          return {
            readyState: document.readyState || 'unknown',
            title: title,
            url: url,
            isGoogleBlock: isGoogleBlock,
            isCloudflare: isCloudflare,
            isLoginWall: isLoginWall,
            isNetworkError: isNetworkError
          };
        } catch(err) {
          return { error: err.message, readyState: 'script-error' };
        }
      })()`;

      const execPromise = wv.executeJavaScript(probeCode);
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Probe timed out')), PROBE_TIMEOUT_MS);
      });

      probeData = await Promise.race([execPromise, timeoutPromise]);
    } catch (err) {
      probeError = err.message;
    }

    const pingMs = Math.round(performance.now() - startTime);

    // Analyze Diagnostic Probe Results
    if (probeData && !probeData.error) {
      if (probeData.url) currentUrl = probeData.url;

      // Google BotGuard Block Detected
      if (probeData.isGoogleBlock) {
        return {
          accountId: acc.id,
          label: acc.label,
          service: acc.service,
          partition: acc.partition,
          group: acc.group || '',
          status: 'action',
          statusLabel: 'Action Needed',
          statusClass: 'status-action',
          badgeIcon: '🔴',
          readyState: probeData.readyState,
          currentUrl: currentUrl,
          pingMs,
          reason: 'Google BotGuard Block: "This browser or app may not be secure"',
          actionSuggestion: 'Click "🧹 Hard Reload & Clear BotGuard" or "⚡ Reconnect via Chrome"',
            lastChecked: Date.now()
        };
      }

      // Cloudflare Block Detected
      if (probeData.isCloudflare) {
        return {
          accountId: acc.id,
          label: acc.label,
          service: acc.service,
          partition: acc.partition,
          group: acc.group || '',
          status: 'action',
          statusLabel: 'Action Needed',
          statusClass: 'status-action',
          badgeIcon: '🔴',
          readyState: probeData.readyState,
          currentUrl: currentUrl,
          pingMs,
          reason: 'Cloudflare security challenge or Turnstile verification wall active',
          actionSuggestion: 'Click "⚡ Reconnect via Chrome" or switch to tab to solve challenge',
            lastChecked: Date.now()
        };
      }

      // Network DNS or Connection Drop
      if (probeData.isNetworkError) {
        return {
          accountId: acc.id,
          label: acc.label,
          service: acc.service,
          partition: acc.partition,
          group: acc.group || '',
          status: 'action',
          statusLabel: 'Action Needed',
          statusClass: 'status-action',
          badgeIcon: '🔴',
          readyState: probeData.readyState,
          currentUrl: currentUrl,
          pingMs,
          reason: 'Network connectivity drop (DNS unresolved or connection timed out)',
          actionSuggestion: 'Verify internet connection and click "🔄 Soft Reload"',
            lastChecked: Date.now()
        };
      }

      // Stale or Expired Login Wall
      if (probeData.isLoginWall && !currentUrl.includes('/chat')) {
        return {
          accountId: acc.id,
          label: acc.label,
          service: acc.service,
          partition: acc.partition,
          group: acc.group || '',
          status: 'action',
          statusLabel: 'Action Needed',
          statusClass: 'status-action',
          badgeIcon: '🔴',
          readyState: probeData.readyState,
          currentUrl: currentUrl,
          pingMs,
          reason: `Session expired or sign-in wall encountered on ${acc.label}`,
          actionSuggestion: 'Click "⚡ Reconnect via Chrome" to re-authenticate seamlessly',
            lastChecked: Date.now()
        };
      }

      // Loading / In-Progress State
      if (probeData.readyState === 'loading') {
        return {
          accountId: acc.id,
          label: acc.label,
          service: acc.service,
          partition: acc.partition,
          group: acc.group || '',
          status: 'stalled',
          statusLabel: 'Connecting / Stalled',
          statusClass: 'status-stalled',
          badgeIcon: '🟡',
          readyState: 'loading',
          currentUrl: currentUrl,
          pingMs,
          reason: 'Page currently connecting / transferring assets',
          actionSuggestion: 'Wait for load or click "🔄 Soft Reload"',
            lastChecked: Date.now()
        };
      }

      // Healthy & Online!
      return {
        accountId: acc.id,
        label: acc.label,
        service: acc.service,
        partition: acc.partition,
        group: acc.group || '',
        status: 'healthy',
        statusLabel: 'Healthy / Online',
        statusClass: 'status-healthy',
        badgeIcon: '🟢',
        readyState: probeData.readyState,
        currentUrl: currentUrl,
        pingMs,
        reason: 'Webview loaded, session active, responses nominal',
        actionSuggestion: null,
        lastChecked: Date.now()
      };
    }

    // If probing threw or timed out:
    if (isCurrentlyLoading || probeError === 'Probe timed out') {
      return {
        accountId: acc.id,
        label: acc.label,
        service: acc.service,
        partition: acc.partition,
        group: acc.group || '',
        status: 'stalled',
        statusLabel: 'Connecting / Stalled',
        statusClass: 'status-stalled',
        badgeIcon: '🟡',
        readyState: isCurrentlyLoading ? 'loading' : 'slow-response',
        currentUrl: currentUrl,
        pingMs,
        reason: 'Webview load in progress or hanging connection',
        actionSuggestion: 'Wait or click "🔄 Soft Reload"',
        lastChecked: Date.now()
      };
    }

    // Fallback URL inspection if script injection was suppressed
    const isKnownAuthUrl = Boolean(
      currentUrl.includes('accounts.google.com') ||
      currentUrl.includes('google.com/signin') ||
      currentUrl.includes('claude.ai/login') ||
      currentUrl.includes('chatgpt.com/auth') ||
      currentUrl.includes('challenges.cloudflare.com')
    );

    if (isKnownAuthUrl) {
      return {
        accountId: acc.id,
        label: acc.label,
        service: acc.service,
        partition: acc.partition,
        group: acc.group || '',
        status: 'action',
        statusLabel: 'Action Needed',
        statusClass: 'status-action',
        badgeIcon: '🔴',
        readyState: 'auth-endpoint',
        currentUrl: currentUrl,
        pingMs,
        reason: 'Stuck on authentication / challenge endpoint',
        actionSuggestion: 'Click "⚡ Reconnect via Chrome"',
        lastChecked: Date.now()
      };
    }

    return {
      accountId: acc.id,
      label: acc.label,
      service: acc.service,
      partition: acc.partition,
      group: acc.group || '',
      status: 'healthy',
      statusLabel: 'Healthy / Online',
      statusClass: 'status-healthy',
      badgeIcon: '🟢',
      readyState: 'ready',
      currentUrl: currentUrl,
      pingMs,
      reason: 'Webview alive and responding',
      actionSuggestion: null,
      lastChecked: Date.now()
    };
  }

  async function runDiagnostics(accountId) {
    const accs = getAccounts();
    const acc = accs.find(a => a.id === accountId);
    if (!acc) return null;

    const res = await probeAccount(acc);
    healthCache.set(acc.id, res);
    updateSidebarIndicator();
    if (isDashboardOpen) renderDashboardUI();
    return res;
  }

  async function runAllDiagnostics() {
    const accs = getAccounts();
    if (accs.length === 0) {
      updateSidebarIndicator();
      return [];
    }

    // Run probes concurrently across all accounts
    const promises = accs.map(acc => probeAccount(acc));
    const results = await Promise.all(promises);

    results.forEach(res => {
      healthCache.set(res.accountId, res);
    });

    updateSidebarIndicator();
    if (isDashboardOpen) renderDashboardUI();
    return results;
  }

  function getAccountHealth(accountId) {
    return healthCache.get(accountId) || null;
  }

  function getAllHealthStates() {
    return Array.from(healthCache.values());
  }

  // ---------------------------------------------------------------------------
  // Quick Fix Actions
  // ---------------------------------------------------------------------------

  async function softReload(accountId) {
    const wv = getWebview(accountId);
    if (wv) {
      loadingStartTimes.set(accountId, Date.now());
      wv.reload();
      showHubToast(`🔄 Soft reloading tab…`, 2500);
      setTimeout(() => runDiagnostics(accountId), 1600);
    }
  }

  async function hardReloadAndClearBotGuard(accountId) {
    const acc = getAccounts().find(a => a.id === accountId);
    if (!acc) return;

    showHubToast(`🧹 Clearing BotGuard cache & cookies for ${acc.label}…`, 3000);

    // Clear Google cookies and authentication block cache in main process
    if (global.hub && typeof global.hub.clearGoogleCookies === 'function') {
      await global.hub.clearGoogleCookies(acc.partition).catch(() => null);
    }

    const wv = getWebview(accountId);
    if (wv) {
      loadingStartTimes.set(accountId, Date.now());
      if (typeof wv.reloadIgnoringCache === 'function') {
        wv.reloadIgnoringCache();
      } else {
        wv.reload();
      }
    }

    showHubToast(`✅ Reset BotGuard cache & hard reloaded ${acc.label}!`, 3500);
    setTimeout(() => runDiagnostics(accountId), 2500);
  }

  async function reconnectViaChrome(accountId) {
    const acc = getAccounts().find(a => a.id === accountId);
    if (!acc) return;

    let targetUrl = 'https://accounts.google.com';
    if (acc.service === 'claude') targetUrl = 'https://claude.ai/login';
    else if (acc.service === 'gemini') targetUrl = 'https://gemini.google.com';
    else if (acc.service === 'chatgpt') targetUrl = 'https://chatgpt.com/auth/login';
    else if (acc.service === 'deepseek') targetUrl = 'https://chat.deepseek.com';
    else if (acc.url && acc.url.includes('notebook')) targetUrl = 'https://notebooklm.google.com';
    else if (acc.url && acc.url.startsWith('http')) targetUrl = acc.url;

    showHubToast(`⚡ Launching Chrome Bridge for ${acc.label}… Log in in Chrome to sync session!`, 6000);

    if (global.hub && typeof global.hub.connectViaChrome === 'function') {
      try {
        const res = await global.hub.connectViaChrome({
          partitionId: acc.partition,
          targetUrl
        });

        if (res && res.ok) {
          showHubToast(`🎉 Reconnected! Synced ${res.count || ''} cookies to ${acc.label}. Reloading…`, 4500);
          const wv = getWebview(accountId);
          if (wv) {
            setTimeout(() => {
              wv.loadURL(targetUrl);
            }, 500);
          }
          setTimeout(() => runDiagnostics(accountId), 3000);
        } else if (res && res.error) {
          showHubToast(`⚠️ Chrome Bridge note: ${res.error}`, 4500);
        }
      } catch (err) {
        showHubToast(`❌ Chrome Bridge error: ${err.message}`, 4500);
      }
    }
  }

  function switchToTab(accountId) {
    closeHealthDashboard();
    if (global.hubAPI && typeof global.hubAPI.switchTo === 'function') {
      global.hubAPI.switchTo(accountId);
    } else if (typeof global.switchTo === 'function') {
      global.switchTo(accountId);
    }
  }

  // ---------------------------------------------------------------------------
  // Export Full Workspace Diagnostic Report (JSON)
  // ---------------------------------------------------------------------------

  function exportDiagnosticReport() {
    const accs = getAccounts();
    const healthStates = getAllHealthStates();
    const snapshots = getSnapshots();

    let healthyCount = 0;
    let stalledCount = 0;
    let actionCount = 0;

    healthStates.forEach(s => {
      if (s.status === 'healthy') healthyCount++;
      else if (s.status === 'stalled') stalledCount++;
      else if (s.status === 'action') actionCount++;
    });

    const uniquePartitions = Array.from(new Set(accs.map(a => a.partition).filter(Boolean)));
    const webviewElements = document.querySelectorAll('#webview-host webview');

    // Memory estimation
    let memInfo = null;
    if (typeof performance !== 'undefined' && performance.memory) {
      memInfo = {
        jsHeapSizeLimit: performance.memory.jsHeapSizeLimit,
        totalJSHeapSize: performance.memory.totalJSHeapSize,
        usedJSHeapSize: performance.memory.usedJSHeapSize
      };
    }

    const report = {
      reportId: `multiai_diag_${Date.now()}`,
      generatedAt: new Date().toISOString(),
      platform: {
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        language: navigator.language
      },
      summary: {
        totalAccounts: accs.length,
        healthyCount,
        stalledCount,
        actionNeededCount: actionCount
      },
      partitions: {
        totalUniquePartitions: uniquePartitions.length,
        list: uniquePartitions
      },
      webviews: {
        domElementCount: webviewElements.length,
        activeTabId: (global.hubAPI && global.hubAPI.getActiveId) ? global.hubAPI.getActiveId() : null
      },
      memory: {
        perfMemory: memInfo
      },
      diagnostics: healthStates,
      backups: {
        totalSnapshots: snapshots.length,
        latestSnapshot: snapshots[0] ? { id: snapshots[0].id, title: snapshots[0].title, date: snapshots[0].dateFormatted } : null
      }
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(report, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `multiai-health-report-${Date.now()}.json`);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();

    showHubToast('📋 Exported full workspace diagnostic report (JSON)!', 4000);
  }

  // ---------------------------------------------------------------------------
  // Sidebar Indicator UI
  // ---------------------------------------------------------------------------

  function ensureSidebarIndicatorMounted() {
    if (document.getElementById('sidebar-health-indicator')) return;

    const sidebarFooter = document.getElementById('sidebar-footer');
    if (!sidebarFooter) return;

    const pill = document.createElement('div');
    pill.id = 'sidebar-health-indicator';
    pill.className = 'sidebar-health-pill';
    pill.title = 'Session Health Diagnostics (Click to view live status)';
    pill.innerHTML = `
      <span class="health-pulse-dot status-healthy"></span>
      <span class="health-pill-text">Checking health…</span>
      <span class="health-pill-badge">0/0</span>
    `;

    pill.addEventListener('click', openHealthDashboard);

    // Insert at the top of sidebar footer
    sidebarFooter.insertBefore(pill, sidebarFooter.firstChild);
  }

  function updateSidebarIndicator() {
    ensureSidebarIndicatorMounted();
    const pill = document.getElementById('sidebar-health-indicator');
    if (!pill) return;

    const dot = pill.querySelector('.health-pulse-dot');
    const text = pill.querySelector('.health-pill-text');
    const badge = pill.querySelector('.health-pill-badge');

    const accs = getAccounts();
    const total = accs.length;

    if (total === 0) {
      if (dot) dot.className = 'health-pulse-dot status-healthy';
      if (text) text.textContent = 'No accounts yet';
      if (badge) badge.textContent = '0';
      return;
    }

    let actionCount = 0;
    let stalledCount = 0;
    let healthyCount = 0;

    accs.forEach(acc => {
      const state = healthCache.get(acc.id);
      if (!state) {
        healthyCount++;
        return;
      }
      if (state.status === 'action') actionCount++;
      else if (state.status === 'stalled') stalledCount++;
      else healthyCount++;
    });

    if (actionCount > 0) {
      if (dot) dot.className = 'health-pulse-dot status-action';
      if (text) text.textContent = `${actionCount} session${actionCount > 1 ? 's' : ''} need action`;
      if (badge) badge.textContent = `🔴 ${actionCount}`;
      pill.style.borderColor = 'rgba(239, 68, 68, 0.4)';
    } else if (stalledCount > 0) {
      if (dot) dot.className = 'health-pulse-dot status-stalled';
      if (text) text.textContent = `${stalledCount} session${stalledCount > 1 ? 's' : ''} stalled`;
      if (badge) badge.textContent = `🟡 ${stalledCount}`;
      pill.style.borderColor = 'rgba(245, 158, 11, 0.4)';
    } else {
      if (dot) dot.className = 'health-pulse-dot status-healthy';
      if (text) text.textContent = `All ${total} sessions healthy`;
      if (badge) badge.textContent = `🟢 ${total}/${total}`;
      pill.style.borderColor = '';
    }
  }

  // ---------------------------------------------------------------------------
  // Diagnostic Modal DOM Construction & Rendering
  // ---------------------------------------------------------------------------

  function ensureModalMounted() {
    if (document.getElementById('session-health-backdrop')) return;

    const backdrop = document.createElement('div');
    backdrop.id = 'session-health-backdrop';
    backdrop.className = 'health-modal-backdrop hidden';
    backdrop.innerHTML = `
      <div id="session-health-modal" class="health-modal" role="dialog" aria-modal="true">
        <!-- Header -->
        <div class="health-modal-header">
          <div class="health-title-group">
            <div class="health-header-icon">🩺</div>
            <div>
              <h2 class="health-modal-title">Session Health & Diagnostics</h2>
              <p class="health-modal-subtitle">Live health telemetry, BotGuard reset, and configuration snapshots</p>
            </div>
          </div>
          <div class="health-header-actions">
            <button id="health-probe-all-btn" class="health-btn primary" title="Run diagnostic probes on all webviews">⚡ Probe All</button>
            <button id="health-new-snapshot-btn" class="health-btn accent" title="Snapshot account configs immediately">📸 Backup Now</button>
            <button id="health-export-report-btn" class="health-btn" title="Export full diagnostic report as JSON">📋 Export JSON</button>
            <button id="health-modal-close-btn" class="health-close-btn" title="Close (Esc)">✕</button>
          </div>
        </div>

        <!-- KPI Summary Cards -->
        <div class="health-kpi-bar">
          <div class="health-kpi-card healthy active" data-filter="healthy">
            <div class="health-kpi-icon">🟢</div>
            <div class="health-kpi-content">
              <span id="kpi-healthy-count" class="health-kpi-value">0</span>
              <span class="health-kpi-label">Healthy / Online</span>
            </div>
          </div>
          <div class="health-kpi-card stalled" data-filter="stalled">
            <div class="health-kpi-icon">🟡</div>
            <div class="health-kpi-content">
              <span id="kpi-stalled-count" class="health-kpi-value">0</span>
              <span class="health-kpi-label">Connecting / Stalled</span>
            </div>
          </div>
          <div class="health-kpi-card action" data-filter="action">
            <div class="health-kpi-icon">🔴</div>
            <div class="health-kpi-content">
              <span id="kpi-action-count" class="health-kpi-value">0</span>
              <span class="health-kpi-label">Action Needed</span>
            </div>
          </div>
        </div>

        <!-- Toolbar & Navigation -->
        <div class="health-toolbar">
          <div class="health-filters-group">
            <button class="health-filter-pill active" data-filter="all">All</button>
            <button class="health-filter-pill" data-filter="action">🔴 Action Needed</button>
            <button class="health-filter-pill" data-filter="stalled">🟡 Stalled</button>
            <button class="health-filter-pill" data-filter="healthy">🟢 Healthy</button>
          </div>

          <div class="health-search-wrap">
            <span class="health-search-icon">🔍</span>
            <input id="health-search-input" class="health-search-input" type="text" placeholder="Filter accounts…" />
          </div>

          <div class="health-view-toggle-group">
            <button id="health-view-cards-btn" class="health-btn primary" title="View live diagnostics cards">📋 Live Cards</button>
            <button id="health-view-backups-btn" class="health-btn" title="View saved snapshots & 1-click restore">📦 Snapshots (<span id="health-snapshots-count">0</span>)</button>
          </div>
        </div>

        <!-- Body View -->
        <div id="health-modal-body" class="health-modal-body">
          <div id="health-cards-grid" class="health-cards-grid"></div>
          <div id="health-backups-view" class="health-backups-container" style="display: none;"></div>
        </div>

        <!-- Footer -->
        <div class="health-modal-footer">
          <div class="health-footer-left">
            <span class="health-footer-tag">🛡️ BotGuard Recovery Active</span>
            <span class="health-footer-tag">💾 Auto-Backups: Daily &amp; On Edit</span>
            <span id="health-footer-timestamp" class="health-footer-tag">Last probed: Just now</span>
          </div>
          <button id="health-modal-close-footer-btn" class="health-btn">Close</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    // Event Listeners
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeHealthDashboard();
    });

    document.getElementById('health-modal-close-btn')?.addEventListener('click', closeHealthDashboard);
    document.getElementById('health-modal-close-footer-btn')?.addEventListener('click', closeHealthDashboard);

    document.getElementById('health-probe-all-btn')?.addEventListener('click', async () => {
      showHubToast('⚡ Probing all accounts…');
      await runAllDiagnostics();
      showHubToast('✅ Probed all accounts!');
    });

    document.getElementById('health-new-snapshot-btn')?.addEventListener('click', () => {
      const title = prompt('Enter a label for this snapshot backup:', 'Manual Snapshot');
      if (title !== null) {
        createSnapshot('manual', title.trim() || 'Manual Snapshot');
        showHubToast('📸 Snapshot created!');
        updateSnapshotsCount();
      }
    });

    document.getElementById('health-export-report-btn')?.addEventListener('click', exportDiagnosticReport);

    // Filter pills
    const filterPills = backdrop.querySelectorAll('.health-filter-pill');
    filterPills.forEach(pill => {
      pill.addEventListener('click', () => {
        filterPills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        currentFilter = pill.dataset.filter || 'all';
        renderDiagnosticsCards();
      });
    });

    // KPI cards click to filter
    const kpiCards = backdrop.querySelectorAll('.health-kpi-card');
    kpiCards.forEach(card => {
      card.addEventListener('click', () => {
        const filterVal = card.dataset.filter;
        currentFilter = filterVal;
        filterPills.forEach(p => {
          p.classList.toggle('active', p.dataset.filter === filterVal);
        });
        renderDiagnosticsCards();
      });
    });

    // Search input
    const searchInput = document.getElementById('health-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        currentSearchQuery = e.target.value.toLowerCase().trim();
        renderDiagnosticsCards();
      });
    }

    // View toggles
    const cardsBtn = document.getElementById('health-view-cards-btn');
    const backupsBtn = document.getElementById('health-view-backups-btn');
    const cardsGrid = document.getElementById('health-cards-grid');
    const backupsView = document.getElementById('health-backups-view');

    cardsBtn?.addEventListener('click', () => {
      activeTabMode = 'diagnostics';
      cardsBtn.className = 'health-btn primary';
      backupsBtn.className = 'health-btn';
      if (cardsGrid) cardsGrid.style.display = 'grid';
      if (backupsView) backupsView.style.display = 'none';
      renderDiagnosticsCards();
    });

    backupsBtn?.addEventListener('click', () => {
      activeTabMode = 'backups';
      backupsBtn.className = 'health-btn primary';
      cardsBtn.className = 'health-btn';
      if (cardsGrid) cardsGrid.style.display = 'none';
      if (backupsView) backupsView.style.display = 'flex';
      renderBackupsList();
    });

    // Esc key closes modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isDashboardOpen) {
        closeHealthDashboard();
      }
    });
  }

  function updateSnapshotsCount() {
    const el = document.getElementById('health-snapshots-count');
    if (el) {
      el.textContent = getSnapshots().length;
    }
  }

  function renderDiagnosticsCards() {
    const container = document.getElementById('health-cards-grid');
    if (!container) return;

    const accs = getAccounts();
    if (accs.length === 0) {
      container.innerHTML = `
        <div class="health-empty-state" style="grid-column: 1 / -1;">
          <div class="health-empty-icon">📂</div>
          <div class="health-empty-title">No Accounts Configured</div>
          <div class="health-empty-desc">Click "+ Add account" in the sidebar to configure AI chat accounts.</div>
        </div>
      `;
      return;
    }

    const filtered = accs.filter(acc => {
      const state = healthCache.get(acc.id) || {
        status: 'healthy'
      };

      if (currentFilter !== 'all' && state.status !== currentFilter) {
        return false;
      }

      if (currentSearchQuery) {
        const query = currentSearchQuery;
        const matchesLabel = (acc.label || '').toLowerCase().includes(query);
        const matchesService = (acc.service || '').toLowerCase().includes(query);
        const matchesGroup = (acc.group || '').toLowerCase().includes(query);
        const matchesUrl = (acc.url || '').toLowerCase().includes(query);
        if (!matchesLabel && !matchesService && !matchesGroup && !matchesUrl) {
          return false;
        }
      }

      return true;
    });

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="health-empty-state" style="grid-column: 1 / -1;">
          <div class="health-empty-icon">🔍</div>
          <div class="health-empty-title">No Matching Sessions</div>
          <div class="health-empty-desc">No accounts match the current filter "${currentFilter}".</div>
        </div>
      `;
      return;
    }

    container.innerHTML = '';

    filtered.forEach(acc => {
      const state = healthCache.get(acc.id) || {
        status: 'healthy',
        statusLabel: 'Healthy / Online',
        statusClass: 'status-healthy',
        badgeIcon: '🟢',
        readyState: 'complete',
        currentUrl: acc.url || '',
        pingMs: 0,
        reason: 'Session active',
        actionSuggestion: null
      };

      const card = document.createElement('div');
      card.className = `health-account-card ${state.status}`;
      card.dataset.id = acc.id;

      // Service color
      const services = (global.hubAPI && global.hubAPI.getServices) ? global.hubAPI.getServices() : {};
      const svcInfo = services[acc.service] || { label: acc.service, color: '#60a5fa' };

      card.innerHTML = `
        <div class="card-header-row">
          <div class="card-account-identity">
            <span class="card-service-dot" style="background: ${svcInfo.color || '#60a5fa'};"></span>
            <span class="card-account-label" title="${acc.label}">${acc.label}</span>
            ${acc.group ? `<span class="card-group-badge">${acc.group}</span>` : ''}
          </div>
          <span class="health-status-badge ${state.statusClass}">
            <span>${state.badgeIcon}</span>
            <span>${state.statusLabel}</span>
          </span>
        </div>

        <div class="card-telemetry-row">
          <div class="card-telemetry-item" title="Chromium Webview ReadyState">
            <span>DOM:</span>
            <strong>${state.readyState}</strong>
          </div>
          <span>·</span>
          <div class="card-telemetry-item" title="Diagnostic Ping Latency">
            <span>Ping:</span>
            <strong>${state.pingMs}ms</strong>
          </div>
          <span>·</span>
          <div class="card-telemetry-item" title="Session Partition">
            <span>Part:</span>
            <strong>${acc.partition ? acc.partition.slice(0, 10) : 'default'}</strong>
          </div>
        </div>

        <span class="card-url-snippet" title="${state.currentUrl || acc.url}">${state.currentUrl || acc.url}</span>

        <div class="card-notice-box notice-${state.status}">
          <div><strong>Diagnosis:</strong> ${state.reason}</div>
          ${state.actionSuggestion ? `<div style="margin-top: 3px; font-weight: 500;">➔ ${state.actionSuggestion}</div>` : ''}
        </div>

        <div class="card-actions-row">
          <button class="card-action-btn action-soft-reload" title="Reload page without clearing login cookies">🔄 Soft Reload</button>
          <button class="card-action-btn action-botguard btn-botguard" title="Clear Google BotGuard tracking cache and hard reload">🧹 BotGuard Reset</button>
          <button class="card-action-btn action-chrome btn-chrome" title="Trigger real Chrome Bridge authentication">⚡ Chrome Bridge</button>
          <button class="card-action-btn action-switch" style="margin-left: auto;" title="Switch active workspace tab to this session">↗ Switch</button>
        </div>
      `;

      // Quick fix action handlers
      card.querySelector('.action-soft-reload')?.addEventListener('click', (e) => {
        e.stopPropagation();
        softReload(acc.id);
      });

      card.querySelector('.action-botguard')?.addEventListener('click', (e) => {
        e.stopPropagation();
        hardReloadAndClearBotGuard(acc.id);
      });

      card.querySelector('.action-chrome')?.addEventListener('click', (e) => {
        e.stopPropagation();
        reconnectViaChrome(acc.id);
      });

      card.querySelector('.action-switch')?.addEventListener('click', (e) => {
        e.stopPropagation();
        switchToTab(acc.id);
      });

      container.appendChild(card);
    });
  }

  function renderBackupsList() {
    const container = document.getElementById('health-backups-view');
    if (!container) return;

    const snapshots = getSnapshots();
    updateSnapshotsCount();

    if (snapshots.length === 0) {
      container.innerHTML = `
        <div class="backups-header-banner">
          <div>
            <div class="backups-banner-title">No Snapshots Yet</div>
            <div class="backups-banner-desc">Auto-backup creates daily and edit snapshots. Click below to create your first manual snapshot.</div>
          </div>
          <button id="backups-create-empty-btn" class="health-btn accent">📸 Create First Snapshot</button>
        </div>
        <div class="health-empty-state">
          <div class="health-empty-icon">💾</div>
          <div class="health-empty-title">Clean Backup Ledger</div>
          <div class="health-empty-desc">Snapshots are stored in localStorage (multiai_backups) for instant 1-click restore.</div>
        </div>
      `;

      container.querySelector('#backups-create-empty-btn')?.addEventListener('click', () => {
        createSnapshot('manual', 'Manual Snapshot');
      });
      return;
    }

    container.innerHTML = `
      <div class="backups-header-banner">
        <div>
          <div class="backups-banner-title">Saved Workspace Snapshots (${snapshots.length})</div>
          <div class="backups-banner-desc">Restore full account lists and tab configurations with 1-click recovery.</div>
        </div>
        <button id="backups-create-new-btn" class="health-btn accent">📸 Create New Snapshot</button>
      </div>

      <div class="snapshots-list"></div>
    `;

    container.querySelector('#backups-create-new-btn')?.addEventListener('click', () => {
      const title = prompt('Enter a label for this snapshot backup:', 'Manual Snapshot');
      if (title !== null) {
        createSnapshot('manual', title.trim() || 'Manual Snapshot');
        showHubToast('📸 Snapshot created!');
      }
    });

    const listContainer = container.querySelector('.snapshots-list');

    snapshots.forEach((snap, idx) => {
      const item = document.createElement('div');
      item.className = 'snapshot-item-card';

      let triggerTag = 'Manual';
      if (snap.trigger === 'daily_auto') triggerTag = 'Daily Auto';
      else if (snap.trigger === 'accounts_change') triggerTag = 'Edit Auto';
      else if (snap.trigger === 'pre_restore') triggerTag = 'Pre-Restore Safety';

      const labelsPreview = Array.isArray(snap.accounts)
        ? snap.accounts.slice(0, 4).map(a => a.label).join(', ') + (snap.accounts.length > 4 ? ` +${snap.accounts.length - 4} more` : '')
        : '';

      item.innerHTML = `
        <div class="snapshot-info-left">
          <div class="snapshot-icon">${idx === 0 ? '⭐' : '📦'}</div>
          <div>
            <div class="snapshot-title-row">
              <span class="snapshot-title">${snap.title || `Snapshot #${idx + 1}`}</span>
              <span class="snapshot-trigger-pill">${triggerTag}</span>
            </div>
            <div class="snapshot-meta">
              <span>📅 ${snap.dateFormatted || new Date(snap.timestamp).toLocaleString()}</span>
              <span>·</span>
              <span>👥 ${snap.accountCount || (snap.accounts ? snap.accounts.length : 0)} accounts</span>
              ${labelsPreview ? `<span>·</span> <span style="color: #60a5fa;" title="${labelsPreview}">${labelsPreview}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="snapshot-actions-right">
          <button class="health-btn accent btn-restore" title="Restore workspace to this snapshot state">↺ Restore</button>
          <button class="health-btn btn-export" title="Export this snapshot JSON file">⬇ Export</button>
          <button class="health-btn danger btn-delete" title="Delete this snapshot">🗑</button>
        </div>
      `;

      item.querySelector('.btn-restore')?.addEventListener('click', () => restoreSnapshot(snap.id));
      item.querySelector('.btn-export')?.addEventListener('click', () => exportSnapshot(snap.id));
      item.querySelector('.btn-delete')?.addEventListener('click', () => deleteSnapshot(snap.id));

      listContainer.appendChild(item);
    });
  }

  function renderDashboardUI() {
    ensureModalMounted();

    // Update KPI counts
    const accs = getAccounts();
    let healthyCount = 0;
    let stalledCount = 0;
    let actionCount = 0;

    accs.forEach(acc => {
      const state = healthCache.get(acc.id);
      if (!state) {
        healthyCount++;
        return;
      }
      if (state.status === 'healthy') healthyCount++;
      else if (state.status === 'stalled') stalledCount++;
      else if (state.status === 'action') actionCount++;
    });

    const kpiHealthy = document.getElementById('kpi-healthy-count');
    const kpiStalled = document.getElementById('kpi-stalled-count');
    const kpiAction = document.getElementById('kpi-action-count');

    if (kpiHealthy) kpiHealthy.textContent = healthyCount;
    if (kpiStalled) kpiStalled.textContent = stalledCount;
    if (kpiAction) kpiAction.textContent = actionCount;

    const timeEl = document.getElementById('health-footer-timestamp');
    if (timeEl) {
      timeEl.textContent = `Last probed: ${new Date().toLocaleTimeString()}`;
    }

    updateSnapshotsCount();

    if (activeTabMode === 'diagnostics') {
      renderDiagnosticsCards();
    } else {
      renderBackupsList();
    }
  }

  function openHealthDashboard() {
    ensureModalMounted();
    isDashboardOpen = true;

    const backdrop = document.getElementById('session-health-backdrop');
    if (backdrop) {
      backdrop.classList.remove('hidden');
    }

    renderDashboardUI();
    // Run live probe across all accounts immediately
    runAllDiagnostics().catch(() => null);
  }

  function closeHealthDashboard() {
    isDashboardOpen = false;
    const backdrop = document.getElementById('session-health-backdrop');
    if (backdrop) {
      backdrop.classList.add('hidden');
    }
  }

  // ---------------------------------------------------------------------------
  // Lifecycle & Webview Event Monitoring
  // ---------------------------------------------------------------------------

  function setupWebviewMonitoring() {
    // Watch webview-host for attached webviews
    const host = document.getElementById('webview-host');
    if (!host) return;

    function attachWebviewListeners(wv) {
      if (wv.__health_monitored) return;
      wv.__health_monitored = true;

      const accountId = wv.dataset.id;
      if (!accountId) return;

      wv.addEventListener('did-start-loading', () => {
        loadingStartTimes.set(accountId, Date.now());
      });

      wv.addEventListener('did-stop-loading', () => {
        loadingStartTimes.delete(accountId);
      });

      wv.addEventListener('did-finish-load', () => {
        loadingStartTimes.delete(accountId);
        setTimeout(() => runDiagnostics(accountId), 400);
      });

      wv.addEventListener('did-fail-load', (e) => {
        loadingStartTimes.delete(accountId);
        if (e.errorCode !== -3) { // ignore ABORTED (e.g. navigation redirects)
          const state = {
            accountId,
            label: wv.dataset.id,
            status: 'action',
            statusLabel: 'Action Needed',
            statusClass: 'status-action',
            badgeIcon: '🔴',
            readyState: 'fail-load',
            currentUrl: wv.getURL ? wv.getURL() : '',
            pingMs: 0,
            reason: `Navigation failed: ${e.errorDescription || 'Connection error'} (${e.errorCode})`,
            actionSuggestion: 'Click "🔄 Soft Reload"',
                lastChecked: Date.now()
          };
          healthCache.set(accountId, state);
          updateSidebarIndicator();
          if (isDashboardOpen) renderDashboardUI();
        }
      });

      wv.addEventListener('crashed', () => {
        const state = {
          accountId,
          label: wv.dataset.id,
          status: 'action',
          statusLabel: 'Action Needed',
          statusClass: 'status-action',
          badgeIcon: '🔴',
          readyState: 'crashed',
          currentUrl: '',
          pingMs: 0,
          reason: 'Chromium render process crashed',
          actionSuggestion: 'Click "🔄 Soft Reload" to revive tab',
            lastChecked: Date.now()
        };
        healthCache.set(accountId, state);
        updateSidebarIndicator();
        if (isDashboardOpen) renderDashboardUI();
      });
    }

    // Attach to existing webviews
    host.querySelectorAll('webview').forEach(attachWebviewListeners);

    // Observe newly added webviews
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mut) => {
        mut.addedNodes.forEach((node) => {
          if (node.tagName === 'WEBVIEW') {
            attachWebviewListeners(node);
          }
        });
      });
    });
    observer.observe(host, { childList: true });
  }

  // ---------------------------------------------------------------------------
  // Initialization
  // ---------------------------------------------------------------------------

  function init() {
    ensureSidebarIndicatorMounted();
    ensureModalMounted();
    setupWebviewMonitoring();

    // Check daily backup
    checkDailyAutoBackup();

    // Initial diagnostics run after short delay to let webviews mount
    setTimeout(() => {
      runAllDiagnostics().catch(() => null);
    }, 1800);

    // Periodic auto-probe in the background
    if (autoProbeTimer) clearInterval(autoProbeTimer);
    autoProbeTimer = setInterval(() => {
      runAllDiagnostics().catch(() => null);
    }, AUTO_PROBE_INTERVAL_MS);

    console.log('[SessionHealth] Session Health & Diagnostics initialized.');
  }

  // Expose API on window.SessionHealth
  const SessionHealth = {
    init,
    openHealthDashboard,
    closeHealthDashboard,
    runDiagnostics,
    runAllDiagnostics,
    getAccountHealth,
    getAllHealthStates,
    softReload,
    hardReloadAndClearBotGuard,
    reconnectViaChrome,
    createSnapshot,
    getSnapshots,
    restoreSnapshot,
    deleteSnapshot,
    exportSnapshot,
    exportDiagnosticReport,
    onAccountsChanged
  };

  global.SessionHealth = SessionHealth;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // If DOM is already ready, initialize
    setTimeout(init, 100);
  }

})(typeof window !== 'undefined' ? window : this);
