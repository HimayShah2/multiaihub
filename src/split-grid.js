/**
 * MultiAI Hub — Advanced Split Grid & Synchronized Scrolling Engine
 * =============================================================================
 * Provides multi-pane comparison layouts (Dual 50/50, Trio 3-column, Quad 2x2),
 * synchronized proportional scrolling across webviews, subtle floating header
 * pills with 1-click model selector dropdowns, and interactive draggable dividers
 * with subtle hover resize cues.
 *
 * Exposes API on `window.SplitGrid`:
 * - SplitGrid.setGridMode('dual' | 'trio' | 'quad' | 'single')
 * - SplitGrid.getGridMode()
 * - SplitGrid.toggleSyncScroll()
 * - SplitGrid.isSyncScrollEnabled()
 * - SplitGrid.getPaneAccounts()
 * - SplitGrid.setPaneAccount(paneIndex, accountId)
 * - SplitGrid.renderPaneHeaders()
 * - SplitGrid.resetDividers()
 * - SplitGrid.init()
 * =============================================================================
 */

(function (global) {
  'use strict';

  // Constants & Storage Keys
  const STORAGE_GRID_MODE = 'multiai_split_grid_mode';
  const STORAGE_SYNC_SCROLL = 'multiai_sync_scroll_enabled';
  const STORAGE_PANE_ASSIGNMENTS = 'multiai_split_pane_assignments';
  const STORAGE_SPLIT_RATIOS = 'multiai_split_grid_ratios';

  // Fallback service brand colors matching MultiAI Hub
  const SERVICE_COLORS = {
    claude: '#D97757',
    gemini: '#4E8FF7',
    deepseek: '#3FBF8F',
    chatgpt: '#8FD9C4',
    perplexity: '#22B8CD',
    grok: '#E5E7EB',
    mistral: '#F59E0B',
    custom: '#8A8D98'
  };

  // State
  const state = {
    currentMode: 'single', // 'single' | 'dual' | 'trio' | 'quad'
    syncScrollEnabled: false,
    paneAccountIds: [null, null, null, null], // pane 0..3
    activeDropdownPane: null,
    isSyncingScroll: false,
    scrollCooldownTimer: null,
    isInitialized: false,

    // Divider Ratios
    dualRatio: 50, // % left
    trioRatios: [33.333, 33.333, 33.334], // % cols
    quadRatios: { x: 50, y: 50 } // % x, % y
  };

  // Injected In-Webview Synchronized Scrolling Script
  const SYNC_SCROLL_INJECTION_SCRIPT = `
(function() {
  if (window.__multiaiSyncScrollInstalled) return;
  window.__multiaiSyncScrollInstalled = true;

  var isInternalSyncing = false;
  var lastBroadcastFraction = -1;
  var scrollDebounceTimer = null;

  function findPrimaryScrollContainer() {
    var doc = document.documentElement;
    var body = document.body;
    var winScrollable = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0) - window.innerHeight;

    var bestEl = null;
    var maxScrollDiff = winScrollable > 50 ? winScrollable : 0;

    var selectors = [
      'main',
      '[role="main"]',
      '[class*="conversation"]',
      '[class*="chat"]',
      '[class*="thread"]',
      '[class*="messages"]',
      '[class*="scrollable"]',
      '.overflow-y-auto',
      'div[tabindex="0"]'
    ];

    try {
      var found = document.querySelectorAll(selectors.join(','));
      for (var i = 0; i < found.length; i++) {
        var el = found[i];
        var diff = el.scrollHeight - el.clientHeight;
        if (diff > 50 && diff > maxScrollDiff) {
          var st = window.getComputedStyle(el);
          var oy = st.overflowY || st.overflow;
          if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') {
            maxScrollDiff = diff;
            bestEl = el;
          }
        }
      }
    } catch (e) {}

    return { el: bestEl, maxDiff: maxScrollDiff };
  }

  function computeFraction() {
    var info = findPrimaryScrollContainer();
    if (info.maxDiff <= 0) return 0;
    var currentTop = info.el ? info.el.scrollTop : (window.pageYOffset || (document.documentElement ? document.documentElement.scrollTop : 0));
    var frac = currentTop / info.maxDiff;
    if (frac < 0) frac = 0;
    if (frac > 1) frac = 1;
    return frac;
  }

  window.__multiaiSetScrollFraction = function(fraction) {
    if (typeof fraction !== 'number' || isNaN(fraction)) return;
    isInternalSyncing = true;
    try {
      var info = findPrimaryScrollContainer();
      if (info.maxDiff > 0) {
        var targetY = fraction * info.maxDiff;
        if (info.el) {
          info.el.scrollTop = targetY;
        } else {
          window.scrollTo(0, targetY);
        }
      }
    } catch (e) {}
    setTimeout(function() {
      isInternalSyncing = false;
    }, 70);
  };

  function handleScrollEvent() {
    if (isInternalSyncing) return;
    if (scrollDebounceTimer) return;
    scrollDebounceTimer = setTimeout(function() {
      scrollDebounceTimer = null;
      if (isInternalSyncing) return;
      var frac = computeFraction();
      if (Math.abs(frac - lastBroadcastFraction) > 0.002) {
        lastBroadcastFraction = frac;
        console.log('__MULTIAI_SYNC_SCROLL__:' + frac.toFixed(4));
      }
    }, 20);
  }

  window.addEventListener('scroll', handleScrollEvent, { passive: true, capture: true });
  document.addEventListener('scroll', handleScrollEvent, { passive: true, capture: true });
})();
`;

  // =========================================================================
  // Helper Accessors
  // =========================================================================

  function getAccounts() {
    if (typeof window.getAccountsList === 'function') {
      return window.getAccountsList() || [];
    }
    if (window.hubAPI && typeof window.hubAPI.getAccounts === 'function') {
      return window.hubAPI.getAccounts() || [];
    }
    return [];
  }

  function getActiveTabId() {
    if (typeof window.getActiveId === 'function') {
      return window.getActiveId();
    }
    if (window.hubAPI && typeof window.hubAPI.getActiveId === 'function') {
      return window.hubAPI.getActiveId();
    }
    return null;
  }

  function getWebviewElement(id) {
    if (!id) return null;
    if (typeof window.getWebview === 'function') {
      return window.getWebview(id);
    }
    return document.querySelector(`#webview-host webview[data-id="${id}"]`);
  }

  function getServiceInfo(acc) {
    if (!acc) return { label: 'AI Chat', color: '#8A8D98' };
    let services = {};
    if (window.hubAPI && typeof window.hubAPI.getServices === 'function') {
      services = window.hubAPI.getServices() || {};
    }
    const info = services[acc.service] || {};
    return {
      label: info.label || acc.service || 'AI Chat',
      color: info.color || SERVICE_COLORS[acc.service] || SERVICE_COLORS.custom
    };
  }

  function notifyUser(message) {
    if (typeof window.showToast === 'function') {
      window.showToast(message);
    } else if (window.hubAPI && typeof window.hubAPI.showToast === 'function') {
      window.hubAPI.showToast(message);
    }
  }

  // =========================================================================
  // State Persistence
  // =========================================================================

  function loadSavedState() {
    try {
      const savedMode = localStorage.getItem(STORAGE_GRID_MODE);
      if (savedMode && ['dual', 'trio', 'quad'].includes(savedMode)) {
        // Saved mode will be used when entering split view
        state.lastSavedMode = savedMode;
      }

      const savedSync = localStorage.getItem(STORAGE_SYNC_SCROLL);
      if (savedSync !== null) {
        state.syncScrollEnabled = savedSync === 'true';
      }

      const savedAssignments = localStorage.getItem(STORAGE_PANE_ASSIGNMENTS);
      if (savedAssignments) {
        const parsed = JSON.parse(savedAssignments);
        if (Array.isArray(parsed)) {
          state.paneAccountIds = [parsed[0] || null, parsed[1] || null, parsed[2] || null, parsed[3] || null];
        }
      }

      const savedRatios = localStorage.getItem(STORAGE_SPLIT_RATIOS);
      if (savedRatios) {
        const parsed = JSON.parse(savedRatios);
        if (typeof parsed.dual === 'number') state.dualRatio = parsed.dual;
        if (Array.isArray(parsed.trio)) state.trioRatios = parsed.trio;
        if (parsed.quad && typeof parsed.quad.x === 'number') state.quadRatios = parsed.quad;
      }
    } catch (e) {
      console.warn('[SplitGrid] Failed to parse saved state from localStorage:', e);
    }
  }

  function saveState() {
    try {
      if (state.currentMode !== 'single') {
        localStorage.setItem(STORAGE_GRID_MODE, state.currentMode);
      }
      localStorage.setItem(STORAGE_SYNC_SCROLL, String(state.syncScrollEnabled));
      localStorage.setItem(STORAGE_PANE_ASSIGNMENTS, JSON.stringify(state.paneAccountIds));
      localStorage.setItem(
        STORAGE_SPLIT_RATIOS,
        JSON.stringify({
          dual: state.dualRatio,
          trio: state.trioRatios,
          quad: state.quadRatios
        })
      );
    } catch (e) {
      console.warn('[SplitGrid] Failed to persist state:', e);
    }
  }

  // =========================================================================
  // Pane Account Allocation & Resolution
  // =========================================================================

  function getRequiredPaneCount(mode) {
    if (mode === 'dual') return 2;
    if (mode === 'trio') return 3;
    if (mode === 'quad') return 4;
    return 1;
  }

  function resolvePaneAssignments(mode) {
    const paneCount = getRequiredPaneCount(mode);
    const allAccounts = getAccounts();
    if (allAccounts.length === 0) return;

    const currentActiveId = getActiveTabId() || allAccounts[0].id;

    // Ensure pane 0 defaults to current active tab if not set or invalid
    if (!state.paneAccountIds[0] || !allAccounts.some(a => a.id === state.paneAccountIds[0])) {
      state.paneAccountIds[0] = currentActiveId;
    }

    // Pinned accounts take priority for remaining panes
    const pinnedAccounts = allAccounts.filter(a => a.pinnedSplit);

    for (let i = 1; i < paneCount; i++) {
      const existingId = state.paneAccountIds[i];
      const isExistingValid = existingId && allAccounts.some(a => a.id === existingId);
      const isDuplicate = state.paneAccountIds.slice(0, i).includes(existingId);

      if (!isExistingValid || isDuplicate) {
        // Find an unassigned pinned account
        const availablePinned = pinnedAccounts.find(
          a => !state.paneAccountIds.slice(0, i).includes(a.id)
        );
        if (availablePinned) {
          state.paneAccountIds[i] = availablePinned.id;
        } else {
          // Find any unassigned account
          const availableAccount = allAccounts.find(
            a => !state.paneAccountIds.slice(0, i).includes(a.id)
          );
          if (availableAccount) {
            state.paneAccountIds[i] = availableAccount.id;
          } else {
            // Fallback if fewer accounts than panes
            state.paneAccountIds[i] = allAccounts[i % allAccounts.length].id;
          }
        }
      }
    }

    saveState();
  }

  // =========================================================================
  // Grid Layout Application & Webview Positioning
  // =========================================================================

  function applyGridLayout(mode) {
    const hostEl = document.getElementById('webview-host');
    if (!hostEl) return;

    state.currentMode = mode;
    saveState();

    if (mode === 'single') {
      exitSplitView();
      return;
    }

    const paneCount = getRequiredPaneCount(mode);
    resolvePaneAssignments(mode);

    // Configure Host Classes
    hostEl.classList.add('split-mode');
    hostEl.classList.remove('split-grid-dual', 'split-grid-trio', 'split-grid-quad');
    hostEl.classList.add(`split-grid-${mode}`);

    // Set Grid Template Columns & Rows based on mode and divider ratios
    if (mode === 'dual') {
      hostEl.style.gridTemplateColumns = `${state.dualRatio}% calc(${100 - state.dualRatio}% - 2px)`;
      hostEl.style.gridTemplateRows = '1fr';
    } else if (mode === 'trio') {
      const r = state.trioRatios;
      hostEl.style.gridTemplateColumns = `${r[0]}% ${r[1]}% calc(${r[2]}% - 4px)`;
      hostEl.style.gridTemplateRows = '1fr';
    } else if (mode === 'quad') {
      hostEl.style.gridTemplateColumns = `${state.quadRatios.x}% calc(${100 - state.quadRatios.x}% - 2px)`;
      hostEl.style.gridTemplateRows = `${state.quadRatios.y}% calc(${100 - state.quadRatios.y}% - 2px)`;
    }

    // Position each active webview without DOM re-parenting (Seamless & Zero Reload!)
    const activeIds = state.paneAccountIds.slice(0, paneCount);

    document.querySelectorAll('#webview-host webview').forEach(wv => {
      const accId = wv.dataset.id;
      const paneIdx = activeIds.indexOf(accId);

      if (paneIdx !== -1) {
        wv.classList.add('split-active');
        wv.classList.remove('active');

        // Explicit grid cell placement ensures correct quadrant regardless of DOM order
        if (mode === 'dual') {
          wv.style.gridColumn = String(paneIdx + 1);
          wv.style.gridRow = '1';
        } else if (mode === 'trio') {
          wv.style.gridColumn = String(paneIdx + 1);
          wv.style.gridRow = '1';
        } else if (mode === 'quad') {
          const col = (paneIdx % 2) + 1;
          const row = Math.floor(paneIdx / 2) + 1;
          wv.style.gridColumn = String(col);
          wv.style.gridRow = String(row);
        }

        // Attach sync scroll listeners to this webview
        attachScrollListenerToWebview(wv, paneIdx);
      } else {
        wv.classList.remove('split-active');
        wv.style.gridColumn = '';
        wv.style.gridRow = '';
      }
    });

    // Update Ribbon button states
    const splitBtn = document.getElementById('split-view-btn');
    if (splitBtn) splitBtn.classList.add('toggled');

    const syncBtn = document.getElementById('sync-scroll-btn');
    if (syncBtn) {
      syncBtn.classList.remove('hidden');
      syncBtn.classList.toggle('active', state.syncScrollEnabled);
    }

    // Update Active Label in top ribbon
    const activeLabelEl = document.getElementById('active-label');
    if (activeLabelEl) {
      const modeName = mode === 'dual' ? 'Dual' : mode === 'trio' ? 'Trio' : 'Quad';
      activeLabelEl.textContent = `Split Grid (${modeName}) — ${paneCount} models`;
    }

    // Re-render Overlay (Pane Header Pills + Draggable Dividers)
    renderOverlay(mode);

    // If Sync Scroll is enabled, inject scroll sync scripts
    if (state.syncScrollEnabled) {
      injectSyncScrollIntoAllPanes();
    }

    updateMenuRadios();
  }

  function exitSplitView() {
    const hostEl = document.getElementById('webview-host');
    if (!hostEl) return;

    state.currentMode = 'single';
    hostEl.classList.remove('split-mode', 'split-grid-dual', 'split-grid-trio', 'split-grid-quad');
    hostEl.style.gridTemplateColumns = '';
    hostEl.style.gridTemplateRows = '';

    // Clear overlay
    removeOverlay();

    // Reset webviews
    document.querySelectorAll('#webview-host webview').forEach(wv => {
      wv.classList.remove('split-active');
      wv.style.gridColumn = '';
      wv.style.gridRow = '';
    });

    const splitBtn = document.getElementById('split-view-btn');
    if (splitBtn) splitBtn.classList.remove('toggled');

    const syncBtn = document.getElementById('sync-scroll-btn');
    if (syncBtn) syncBtn.classList.add('hidden');

    // Restore single active tab
    const targetId = state.paneAccountIds[0] || getActiveTabId() || getAccounts()[0]?.id;
    if (targetId && typeof window.switchTo === 'function') {
      window.switchTo(targetId);
    }

    updateMenuRadios();
  }

  // =========================================================================
  // Pane Header Pills & Dropdown Menus
  // =========================================================================

  function renderOverlay(mode) {
    let overlayEl = document.getElementById('split-grid-overlay');
    const hostEl = document.getElementById('webview-host');
    if (!hostEl) return;

    if (!overlayEl) {
      overlayEl = document.createElement('div');
      overlayEl.id = 'split-grid-overlay';
      overlayEl.className = 'split-grid-overlay';
      hostEl.appendChild(overlayEl);
    }

    overlayEl.className = `split-grid-overlay split-grid-${mode}`;
    overlayEl.innerHTML = '';

    // Copy template columns & rows from host
    overlayEl.style.gridTemplateColumns = hostEl.style.gridTemplateColumns;
    overlayEl.style.gridTemplateRows = hostEl.style.gridTemplateRows;

    const paneCount = getRequiredPaneCount(mode);
    const allAccounts = getAccounts();

    // Render Pane Slots & Floating Header Pills
    for (let i = 0; i < paneCount; i++) {
      const accId = state.paneAccountIds[i];
      const acc = allAccounts.find(a => a.id === accId) || null;
      const serviceInfo = getServiceInfo(acc);

      const slot = document.createElement('div');
      slot.className = 'split-pane-slot';
      slot.dataset.pane = String(i);

      if (mode === 'dual') {
        slot.style.gridColumn = String(i + 1);
        slot.style.gridRow = '1';
      } else if (mode === 'trio') {
        slot.style.gridColumn = String(i + 1);
        slot.style.gridRow = '1';
      } else if (mode === 'quad') {
        slot.style.gridColumn = String((i % 2) + 1);
        slot.style.gridRow = String(Math.floor(i / 2) + 1);
      }

      const pill = document.createElement('div');
      pill.className = 'split-pane-pill';
      pill.dataset.pane = String(i);
      pill.title = 'Click to swap model for this pane';

      const dot = document.createElement('span');
      dot.className = 'split-pane-dot';
      dot.style.backgroundColor = serviceInfo.color;
      dot.style.color = serviceInfo.color;

      const badge = document.createElement('span');
      badge.className = 'split-pane-badge';
      badge.textContent = `P${i + 1}`;

      const title = document.createElement('span');
      title.className = 'split-pane-title';
      title.textContent = acc ? acc.label : 'Select Model';

      const arrow = document.createElement('span');
      arrow.className = 'split-pane-arrow';
      arrow.textContent = '▾';

      pill.appendChild(dot);
      pill.appendChild(badge);
      pill.appendChild(title);
      pill.appendChild(arrow);

      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePaneDropdown(i);
      });

      slot.appendChild(pill);

      // Pane Dropdown
      const dropdown = document.createElement('div');
      dropdown.className = 'split-pane-dropdown hidden';
      dropdown.id = `split-pane-dropdown-${i}`;
      dropdown.dataset.pane = String(i);

      renderDropdownContent(dropdown, i);
      slot.appendChild(dropdown);

      overlayEl.appendChild(slot);
    }

    // Render Draggable Dividers
    renderDividers(overlayEl, mode);
  }

  function renderDropdownContent(dropdownEl, paneIndex) {
    dropdownEl.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'split-pane-dropdown-header';
    header.innerHTML = `<span>Swap Model (Pane ${paneIndex + 1})</span>`;
    dropdownEl.appendChild(header);

    const list = document.createElement('div');
    list.className = 'split-pane-dropdown-list';

    const allAccounts = getAccounts();
    const currentPaneAccId = state.paneAccountIds[paneIndex];

    allAccounts.forEach(acc => {
      const sInfo = getServiceInfo(acc);
      const isSelected = acc.id === currentPaneAccId;
      const otherPaneIndex = state.paneAccountIds.indexOf(acc.id);

      const item = document.createElement('div');
      item.className = 'split-pane-model-item' + (isSelected ? ' selected' : '');

      const dot = document.createElement('span');
      dot.className = 'split-pane-dot';
      dot.style.backgroundColor = sInfo.color;
      dot.style.color = sInfo.color;

      const info = document.createElement('div');
      info.className = 'split-pane-model-info';

      const name = document.createElement('span');
      name.className = 'split-pane-model-name';
      name.textContent = acc.label;

      const sub = document.createElement('span');
      sub.className = 'split-pane-model-service';
      sub.textContent = `${sInfo.label}${acc.group ? ' • ' + acc.group : ''}`;

      info.appendChild(name);
      info.appendChild(sub);

      item.appendChild(dot);
      item.appendChild(info);

      if (isSelected) {
        const check = document.createElement('span');
        check.className = 'split-pane-model-check';
        check.textContent = '✓';
        item.appendChild(check);
      } else if (otherPaneIndex !== -1 && otherPaneIndex !== paneIndex) {
        const badge = document.createElement('span');
        badge.className = 'split-pane-model-badge';
        badge.textContent = `Pane ${otherPaneIndex + 1}`;
        item.appendChild(badge);
      }

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        setPaneAccount(paneIndex, acc.id);
        closeAllPaneDropdowns();
      });

      list.appendChild(item);
    });

    dropdownEl.appendChild(list);
  }

  function togglePaneDropdown(paneIndex) {
    const dropdown = document.getElementById(`split-pane-dropdown-${paneIndex}`);
    const pill = document.querySelector(`.split-pane-pill[data-pane="${paneIndex}"]`);
    if (!dropdown || !pill) return;

    const isCurrentlyOpen = !dropdown.classList.contains('hidden');
    closeAllPaneDropdowns();

    if (!isCurrentlyOpen) {
      dropdown.classList.remove('hidden');
      pill.classList.add('active');
      state.activeDropdownPane = paneIndex;
    }
  }

  function closeAllPaneDropdowns() {
    document.querySelectorAll('.split-pane-dropdown').forEach(d => d.classList.add('hidden'));
    document.querySelectorAll('.split-pane-pill').forEach(p => p.classList.remove('active'));
    state.activeDropdownPane = null;
  }

  function removeOverlay() {
    const overlay = document.getElementById('split-grid-overlay');
    if (overlay) overlay.remove();
    state.activeDropdownPane = null;
  }

  // =========================================================================
  // 1-Click Model Swap for Panes
  // =========================================================================

  function setPaneAccount(paneIndex, newAccountId) {
    if (paneIndex < 0 || paneIndex > 3 || !newAccountId) return;

    const allAccounts = getAccounts();
    const newAcc = allAccounts.find(a => a.id === newAccountId);
    if (!newAcc) return;

    const oldAccountId = state.paneAccountIds[paneIndex];
    if (oldAccountId === newAccountId) return;

    // Check if newAccountId was already assigned to another visible pane (swap them)
    const existingPaneIndex = state.paneAccountIds.indexOf(newAccountId);
    if (existingPaneIndex !== -1 && existingPaneIndex !== paneIndex) {
      state.paneAccountIds[existingPaneIndex] = oldAccountId;
    }

    state.paneAccountIds[paneIndex] = newAccountId;
    saveState();

    // Seamlessly re-apply layout & update webviews (No Reload!)
    applyGridLayout(state.currentMode);

    notifyUser(`Swapped Pane ${paneIndex + 1} to ${newAcc.label}`);
  }

  // =========================================================================
  // Interactive Crisp Grid Dividers with Subtle Hover Resize Cues
  // =========================================================================

  function renderDividers(overlayEl, mode) {
    if (mode === 'dual') {
      const divV = document.createElement('div');
      divV.className = 'split-divider-v';
      divV.style.left = `${state.dualRatio}%`;
      divV.title = 'Drag to resize split (Double-click to reset 50/50)';

      const grip = document.createElement('span');
      grip.className = 'split-divider-grip';
      divV.appendChild(grip);

      setupDividerDrag(divV, 'dual-v');
      divV.addEventListener('dblclick', () => {
        state.dualRatio = 50;
        applyGridLayout('dual');
        notifyUser('Grid split reset to 50/50');
      });

      overlayEl.appendChild(divV);
    } else if (mode === 'trio') {
      const r = state.trioRatios;
      // Divider 1 (between pane 0 and 1)
      const divV1 = document.createElement('div');
      divV1.className = 'split-divider-v';
      divV1.style.left = `${r[0]}%`;
      divV1.title = 'Drag to resize column (Double-click to reset 33/33/33)';
      const grip1 = document.createElement('span');
      grip1.className = 'split-divider-grip';
      divV1.appendChild(grip1);
      setupDividerDrag(divV1, 'trio-v1');
      divV1.addEventListener('dblclick', resetDividers);
      overlayEl.appendChild(divV1);

      // Divider 2 (between pane 1 and 2)
      const divV2 = document.createElement('div');
      divV2.className = 'split-divider-v';
      divV2.style.left = `${r[0] + r[1]}%`;
      divV2.title = 'Drag to resize column (Double-click to reset 33/33/33)';
      const grip2 = document.createElement('span');
      grip2.className = 'split-divider-grip';
      divV2.appendChild(grip2);
      setupDividerDrag(divV2, 'trio-v2');
      divV2.addEventListener('dblclick', resetDividers);
      overlayEl.appendChild(divV2);
    } else if (mode === 'quad') {
      const q = state.quadRatios;
      // Vertical divider
      const divV = document.createElement('div');
      divV.className = 'split-divider-v';
      divV.style.left = `${q.x}%`;
      divV.title = 'Drag to resize columns (Double-click to reset 2x2)';
      const gripV = document.createElement('span');
      gripV.className = 'split-divider-grip';
      divV.appendChild(gripV);
      setupDividerDrag(divV, 'quad-x');
      divV.addEventListener('dblclick', resetDividers);
      overlayEl.appendChild(divV);

      // Horizontal divider
      const divH = document.createElement('div');
      divH.className = 'split-divider-h';
      divH.style.top = `${q.y}%`;
      divH.title = 'Drag to resize rows (Double-click to reset 2x2)';
      const gripH = document.createElement('span');
      gripH.className = 'split-divider-grip';
      divH.appendChild(gripH);
      setupDividerDrag(divH, 'quad-y');
      divH.addEventListener('dblclick', resetDividers);
      overlayEl.appendChild(divH);

      // Center intersection grip
      const center = document.createElement('div');
      center.className = 'split-divider-center';
      center.style.left = `${q.x}%`;
      center.style.top = `${q.y}%`;
      center.title = 'Drag center to resize all quadrants';
      setupDividerDrag(center, 'quad-center');
      center.addEventListener('dblclick', resetDividers);
      overlayEl.appendChild(center);
    }
  }

  function setupDividerDrag(element, type) {
    element.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();

      const hostEl = document.getElementById('webview-host');
      if (!hostEl) return;

      const rect = hostEl.getBoundingClientRect();
      element.classList.add('dragging');
      hostEl.classList.add('split-resizing');

      function onMouseMove(moveEvent) {
        const mouseX = moveEvent.clientX - rect.left;
        const mouseY = moveEvent.clientY - rect.top;
        const pctX = Math.min(85, Math.max(15, (mouseX / rect.width) * 100));
        const pctY = Math.min(85, Math.max(15, (mouseY / rect.height) * 100));

        if (type === 'dual-v') {
          state.dualRatio = Math.round(pctX * 10) / 10;
          hostEl.style.gridTemplateColumns = `${state.dualRatio}% calc(${100 - state.dualRatio}% - 2px)`;
          element.style.left = `${state.dualRatio}%`;
        } else if (type === 'trio-v1') {
          const newCol0 = Math.min(60, Math.max(15, Math.round(pctX * 10) / 10));
          const remaining = 100 - newCol0;
          const col1 = remaining / 2;
          const col2 = remaining / 2;
          state.trioRatios = [newCol0, col1, col2];
          applyGridLayout('trio');
        } else if (type === 'trio-v2') {
          const totalLeft = Math.min(85, Math.max(30, Math.round(pctX * 10) / 10));
          const col0 = state.trioRatios[0];
          const col1 = Math.max(15, totalLeft - col0);
          const col2 = 100 - (col0 + col1);
          state.trioRatios = [col0, col1, col2];
          applyGridLayout('trio');
        } else if (type === 'quad-x') {
          state.quadRatios.x = Math.round(pctX * 10) / 10;
          applyGridLayout('quad');
        } else if (type === 'quad-y') {
          state.quadRatios.y = Math.round(pctY * 10) / 10;
          applyGridLayout('quad');
        } else if (type === 'quad-center') {
          state.quadRatios.x = Math.round(pctX * 10) / 10;
          state.quadRatios.y = Math.round(pctY * 10) / 10;
          applyGridLayout('quad');
        }
      }

      function onMouseUp() {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        element.classList.remove('dragging');
        hostEl.classList.remove('split-resizing');
        saveState();
      }

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });
  }

  function resetDividers() {
    state.dualRatio = 50;
    state.trioRatios = [33.333, 33.333, 33.334];
    state.quadRatios = { x: 50, y: 50 };
    saveState();
    if (state.currentMode !== 'single') {
      applyGridLayout(state.currentMode);
    }
    notifyUser('Split grid dividers reset to equal proportions');
  }

  // =========================================================================
  // Synchronized Scrolling Engine
  // =========================================================================

  function toggleSyncScroll() {
    state.syncScrollEnabled = !state.syncScrollEnabled;
    saveState();

    const syncBtn = document.getElementById('sync-scroll-btn');
    if (syncBtn) {
      syncBtn.classList.toggle('active', state.syncScrollEnabled);
    }

    const badge = document.getElementById('split-menu-sync-badge');
    if (badge) {
      badge.textContent = state.syncScrollEnabled ? 'ON' : 'OFF';
    }

    if (state.syncScrollEnabled) {
      injectSyncScrollIntoAllPanes();
      notifyUser('🔗 Synchronized scrolling active across panes');
    } else {
      notifyUser('Synchronized scrolling disabled');
    }

    return state.syncScrollEnabled;
  }

  function isSyncScrollEnabled() {
    return state.syncScrollEnabled;
  }

  function attachScrollListenerToWebview(wv, paneIndex) {
    if (!wv || wv.__multiaiScrollHooked) return;
    wv.__multiaiScrollHooked = true;

    wv.addEventListener('console-message', (e) => {
      if (!state.syncScrollEnabled || state.currentMode === 'single') return;
      if (e.message && e.message.startsWith('__MULTIAI_SYNC_SCROLL__:')) {
        const frac = parseFloat(e.message.slice(24));
        if (!isNaN(frac)) {
          broadcastScrollPosition(paneIndex, frac);
        }
      }
    });

    // Auto re-inject when page reloads or navigates
    const reinject = () => {
      if (state.syncScrollEnabled && state.currentMode !== 'single') {
        try {
          wv.executeJavaScript(SYNC_SCROLL_INJECTION_SCRIPT);
        } catch (err) {}
      }
    };
    wv.addEventListener('did-finish-load', reinject);
    wv.addEventListener('dom-ready', reinject);
  }

  function injectSyncScrollIntoAllPanes() {
    if (state.currentMode === 'single') return;
    const paneCount = getRequiredPaneCount(state.currentMode);

    for (let i = 0; i < paneCount; i++) {
      const accId = state.paneAccountIds[i];
      const wv = getWebviewElement(accId);
      if (wv && typeof wv.executeJavaScript === 'function') {
        try {
          wv.executeJavaScript(SYNC_SCROLL_INJECTION_SCRIPT);
        } catch (e) {}
      }
    }
  }

  function broadcastScrollPosition(sourcePaneIndex, fraction) {
    if (!state.syncScrollEnabled || state.isSyncingScroll) return;
    state.isSyncingScroll = true;

    const paneCount = getRequiredPaneCount(state.currentMode);
    const scrollCommand = `window.__multiaiSetScrollFraction && window.__multiaiSetScrollFraction(${fraction});`;

    for (let i = 0; i < paneCount; i++) {
      if (i === sourcePaneIndex) continue;
      const accId = state.paneAccountIds[i];
      const wv = getWebviewElement(accId);
      if (wv && typeof wv.executeJavaScript === 'function') {
        try {
          wv.executeJavaScript(scrollCommand);
        } catch (e) {}
      }
    }

    clearTimeout(state.scrollCooldownTimer);
    state.scrollCooldownTimer = setTimeout(() => {
      state.isSyncingScroll = false;
    }, 60);
  }

  // =========================================================================
  // DOM & Ribbon UI Integration
  // =========================================================================

  function setupRibbonControls() {
    const existingSplitBtn = document.getElementById('split-view-btn');
    if (!existingSplitBtn) return;

    // Check if ribbon group is already built
    if (document.getElementById('split-ribbon-group')) return;

    const parent = existingSplitBtn.parentElement;
    if (!parent) return;

    // Wrap split button in ribbon group
    const group = document.createElement('div');
    group.className = 'split-ribbon-group';
    group.id = 'split-ribbon-group';

    parent.insertBefore(group, existingSplitBtn);
    group.appendChild(existingSplitBtn);

    existingSplitBtn.classList.add('ribbon-btn-split-main');

    // Add arrow dropdown trigger button
    const arrowBtn = document.createElement('button');
    arrowBtn.className = 'ribbon-btn ribbon-btn-icon ribbon-btn-split-arrow';
    arrowBtn.id = 'split-menu-trigger-btn';
    arrowBtn.title = 'Split Grid Options (Dual, Trio, Quad, Sync Scroll)';
    arrowBtn.textContent = '▾';
    group.appendChild(arrowBtn);

    // Add dedicated 🔗 Sync Scroll button in the ribbon
    const syncBtn = document.createElement('button');
    syncBtn.className = 'ribbon-btn ribbon-btn-sync-scroll hidden';
    syncBtn.id = 'sync-scroll-btn';
    syncBtn.title = 'Toggle Synchronized Scrolling across visible split panes';
    syncBtn.innerHTML = '<span>🔗 Sync Scroll</span>';
    syncBtn.addEventListener('click', () => {
      toggleSyncScroll();
    });
    group.appendChild(syncBtn);

    // Create Split Options Dropdown Menu
    const dropdown = document.createElement('div');
    dropdown.className = 'split-options-dropdown hidden';
    dropdown.id = 'split-options-dropdown';

    dropdown.innerHTML = `
      <div class="split-options-heading">Grid Comparison Layout</div>
      <button class="split-options-item" data-mode="dual">
        <div class="split-options-left">
          <span class="split-options-icon">◫</span>
          <span>Dual Split (50/50)</span>
        </div>
        <span class="split-options-check hidden" data-check="dual">✓</span>
      </button>
      <button class="split-options-item" data-mode="trio">
        <div class="split-options-left">
          <span class="split-options-icon">▥</span>
          <span>Trio Columns (33/33/33)</span>
        </div>
        <span class="split-options-check hidden" data-check="trio">✓</span>
      </button>
      <button class="split-options-item" data-mode="quad">
        <div class="split-options-left">
          <span class="split-options-icon">⊞</span>
          <span>Quad Grid (2x2)</span>
        </div>
        <span class="split-options-check hidden" data-check="quad">✓</span>
      </button>
      <button class="split-options-item" data-mode="single">
        <div class="split-options-left">
          <span class="split-options-icon">✕</span>
          <span>Single Active Tab</span>
        </div>
      </button>

      <div class="menu-divider" style="height: 1px; background: var(--border, #2a2c36); margin: 4px 0;"></div>
      <div class="split-options-heading">Synchronized Scrolling</div>
      <button class="split-options-item" id="split-menu-sync-toggle">
        <div class="split-options-left">
          <span class="split-options-icon">🔗</span>
          <span>Sync Scroll</span>
        </div>
        <span class="split-options-badge" id="split-menu-sync-badge">${state.syncScrollEnabled ? 'ON' : 'OFF'}</span>
      </button>
      <button class="split-options-item" id="split-menu-reset-dividers">
        <div class="split-options-left">
          <span class="split-options-icon">↺</span>
          <span>Reset Grid Dividers</span>
        </div>
      </button>
    `;

    group.appendChild(dropdown);

    // Event handlers for dropdown
    arrowBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdown.classList.toggle('hidden');
      updateMenuRadios();
    });

    dropdown.querySelectorAll('[data-mode]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = btn.dataset.mode;
        setGridMode(mode);
        dropdown.classList.add('hidden');
      });
    });

    const syncToggleBtn = dropdown.querySelector('#split-menu-sync-toggle');
    if (syncToggleBtn) {
      syncToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSyncScroll();
      });
    }

    const resetBtn = dropdown.querySelector('#split-menu-reset-dividers');
    if (resetBtn) {
      resetBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        resetDividers();
        dropdown.classList.add('hidden');
      });
    }

    // Intercept main split button to cooperate with SplitGrid
    existingSplitBtn.addEventListener('click', () => {
      // Small timeout allows renderer.js's original toggle listener to update class
      setTimeout(() => {
        const isToggled = existingSplitBtn.classList.contains('toggled');
        if (isToggled && state.currentMode === 'single') {
          // Enter dual or last saved mode
          setGridMode(state.lastSavedMode || 'dual');
        } else if (!isToggled && state.currentMode !== 'single') {
          setGridMode('single');
        }
      }, 10);
    });

    // Close dropdown on outside click
    window.addEventListener('click', (e) => {
      if (!dropdown.contains(e.target) && e.target !== arrowBtn) {
        dropdown.classList.add('hidden');
      }
      closeAllPaneDropdowns();
    });
  }

  function updateMenuRadios() {
    document.querySelectorAll('[data-check]').forEach(checkEl => {
      const mode = checkEl.dataset.check;
      if (mode === state.currentMode) {
        checkEl.classList.remove('hidden');
        checkEl.closest('.split-options-item')?.classList.add('active');
      } else {
        checkEl.classList.add('hidden');
        checkEl.closest('.split-options-item')?.classList.remove('active');
      }
    });

    const badge = document.getElementById('split-menu-sync-badge');
    if (badge) {
      badge.textContent = state.syncScrollEnabled ? 'ON' : 'OFF';
      badge.style.background = state.syncScrollEnabled ? 'var(--accent, #6e6bff)' : '';
      badge.style.color = state.syncScrollEnabled ? '#ffffff' : '';
    }
  }

  // =========================================================================
  // Mutation Observer for Host Deactivation (e.g. from switchTo())
  // =========================================================================

  function observeHostMutations() {
    const hostEl = document.getElementById('webview-host');
    if (!hostEl) return;

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
          const hasSplitMode = hostEl.classList.contains('split-mode');
          if (!hasSplitMode && state.currentMode !== 'single') {
            state.currentMode = 'single';
            removeOverlay();
            const syncBtn = document.getElementById('sync-scroll-btn');
            if (syncBtn) syncBtn.classList.add('hidden');
            updateMenuRadios();
          }
        }
      });
    });

    observer.observe(hostEl, { attributes: true });
  }

  // =========================================================================
  // Public API Implementation
  // =========================================================================

  function setGridMode(mode) {
    if (!['single', 'dual', 'trio', 'quad'].includes(mode)) {
      console.warn(`[SplitGrid] Unknown mode "${mode}", fallback to 'dual'`);
      mode = 'dual';
    }

    if (mode === 'single') {
      exitSplitView();
    } else {
      applyGridLayout(mode);
    }
  }

  function getGridMode() {
    return state.currentMode;
  }

  function getPaneAccounts() {
    const count = getRequiredPaneCount(state.currentMode);
    const all = getAccounts();
    return state.paneAccountIds.slice(0, count).map(id => all.find(a => a.id === id) || null);
  }

  function renderPaneHeaders() {
    if (state.currentMode !== 'single') {
      renderOverlay(state.currentMode);
    }
  }

  function init() {
    if (state.isInitialized) return;
    state.isInitialized = true;

    loadSavedState();
    setupRibbonControls();
    observeHostMutations();

    // Check if app loaded directly in split mode
    const hostEl = document.getElementById('webview-host');
    if (hostEl && hostEl.classList.contains('split-mode')) {
      applyGridLayout(state.lastSavedMode || 'dual');
    }
  }

  // Expose API on window.SplitGrid
  const SplitGrid = {
    setGridMode,
    getGridMode,
    toggleSyncScroll,
    isSyncScrollEnabled,
    getPaneAccounts,
    setPaneAccount,
    renderPaneHeaders,
    resetDividers,
    init,
    refresh: () => {
      if (state.currentMode !== 'single') {
        applyGridLayout(state.currentMode);
      }
    }
  };

  global.SplitGrid = SplitGrid;

  // Auto-initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // Run on next tick
    setTimeout(init, 50);
  }

})(typeof window !== 'undefined' ? window : globalThis);
