// ================= Service presets =================
// Each service optionally lists candidate CSS selectors used for the
// broadcast / forward-context text-injection feature. These are best-effort:
// chat sites change their DOM regularly, so injection can silently fail on
// some of them. Generic fallbacks (any textarea / any contenteditable) are
// tried on every service regardless.
const SERVICES = {
  claude:      { label: 'Claude',          url: 'https://claude.ai',           color: '#D97757' },
  gemini:      { label: 'Gemini',          url: 'https://gemini.google.com',   color: '#4E8FF7' },
  deepseek:    { label: 'DeepSeek',        url: 'https://chat.deepseek.com',   color: '#3FBF8F' },
  chatgpt:     { label: 'ChatGPT',         url: 'https://chatgpt.com',         color: '#8FD9C4' },
  perplexity:  { label: 'Perplexity',      url: 'https://www.perplexity.ai',   color: '#2FB6A6' },
  mistral:     { label: 'Mistral Le Chat', url: 'https://chat.mistral.ai',     color: '#FF7B00' },
  poe:         { label: 'Poe',             url: 'https://poe.com',             color: '#B98CFF' },
  huggingchat: { label: 'HuggingChat',     url: 'https://huggingface.co/chat', color: '#FFD21E' },
  qwen:        { label: 'Qwen',            url: 'https://chat.qwen.ai',        color: '#7C6BFF' },
  custom:      { label: 'Custom URL',      url: '',                            color: '#8A8D98' }
};

// ================= State =================
let accounts = [];       // [{id, service, label, url, partition, group, zoom, forceDark, pinned, pinnedSplit, pinHash}]
let activeId = null;
let duplicateSourcePartition = null;
let splitMode = false;
let unlockedIds = new Set();     // accounts unlocked (PIN passed) this app session
let unreadIds = new Set();
let pendingContextInject = null; // { accountId, text }
let insertedCssKeys = {};        // accountId -> css key returned by insertCSS, for force-dark toggle

// ================= DOM refs =================
const sessionListEl = document.getElementById('session-list');
const webviewHostEl = document.getElementById('webview-host');
const emptyStateEl = document.getElementById('empty-state');
const activeLabelEl = document.getElementById('active-label');
const groupFilterEl = document.getElementById('group-filter');

const serviceSelectEl = document.getElementById('service-select');
const customUrlLabelEl = document.getElementById('custom-url-label');
const customUrlInputEl = document.getElementById('custom-url-input');
const labelInputEl = document.getElementById('label-input');
const groupInputEl = document.getElementById('group-input');

const modalBackdrop = document.getElementById('modal-backdrop');
const modalTitleEl = document.getElementById('modal-title');
const modalSubtitleEl = document.getElementById('modal-subtitle');
const modalConfirmEl = document.getElementById('modal-confirm');

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function activeAccount() {
  return accounts.find(a => a.id === activeId);
}

function getWebview(id) {
  return document.querySelector(`#webview-host webview[data-id="${id}"]`);
}

// ================= Init =================

async function init() {
  accounts = await window.hub.getAccounts();
  // Backfill defaults for accounts saved by older versions of the app
  accounts.forEach(a => {
    if (a.zoom === undefined) a.zoom = 1;
    if (a.forceDark === undefined) a.forceDark = false;
    if (a.pinnedSplit === undefined) a.pinnedSplit = false;
    if (a.group === undefined) a.group = '';
    if (a.pinHash === undefined) a.pinHash = null;
  });

  // Preload installed extensions (Claude Usage Tracker, Gemini Usage Monitor, etc.) for all partitions
  if (window.hub && window.hub.loadPartitionExtensions) {
    for (const a of accounts) {
      if (a.partition) {
        await window.hub.loadPartitionExtensions(a.partition).catch(() => null);
      }
    }
  }

  populateServiceSelect();
  accounts.forEach(createWebviewFor);
  renderGroupFilter();
  renderSidebar();

  if (accounts.length > 0) {
    emptyStateEl.classList.add('hidden');
    emptyStateEl.style.display = 'none';
    switchTo(accounts[0].id);
  } else {
    emptyStateEl.classList.remove('hidden');
    emptyStateEl.style.display = 'flex';
  }

  if (typeof initCapsuleHub === 'function') await initCapsuleHub();
  if (typeof initTokenMonitor === 'function') initTokenMonitor();
}

function populateServiceSelect() {
  serviceSelectEl.innerHTML = '';
  Object.entries(SERVICES).forEach(([key, svc]) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = svc.label;
    serviceSelectEl.appendChild(opt);
  });
}

// ================= Sidebar rendering =================

function renderGroupFilter() {
  const groups = Array.from(new Set(accounts.map(a => a.group).filter(Boolean))).sort();
  const current = groupFilterEl.value;
  groupFilterEl.innerHTML = '<option value="">All accounts</option>';
  groups.forEach(g => {
    const opt = document.createElement('option');
    opt.value = g;
    opt.textContent = g;
    groupFilterEl.appendChild(opt);
  });
  if (groups.includes(current)) groupFilterEl.value = current;
}

function renderSidebar() {
  sessionListEl.innerHTML = '';
  const filterGroup = groupFilterEl.value;

  accounts.forEach((acc, idx) => {
    if (filterGroup && acc.group !== filterGroup) return;

    const svc = SERVICES[acc.service] || SERVICES.custom;
    const item = document.createElement('div');
    item.className = 'session-item' + (acc.id === activeId ? ' active' : '');
    item.dataset.id = acc.id;
    item.draggable = true;

    const dot = document.createElement('span');
    dot.className = 'session-dot';
    dot.style.background = svc.color;
    dot.style.color = svc.color;

    const text = document.createElement('div');
    text.className = 'session-text';

    const label = document.createElement('span');
    label.className = 'session-label';
    label.textContent = acc.label;

    const meta = document.createElement('span');
    meta.className = 'session-meta';
    const groupSize = accounts.filter(a => a.partition === acc.partition).length;
    meta.textContent = `#${String(idx + 1).padStart(2, '0')} · ${svc.label}`;
    if (groupSize > 1) {
      const badge = document.createElement('span');
      badge.className = 'link-badge';
      badge.textContent = '⛓';
      badge.title = 'Shares its login with other tab(s) in this sidebar';
      meta.appendChild(badge);
    }

    text.appendChild(label);
    text.appendChild(meta);
    item.appendChild(dot);
    item.appendChild(text);

    if (acc.group) {
      const chip = document.createElement('span');
      chip.className = 'session-group-chip';
      chip.textContent = acc.group;
      item.appendChild(chip);
    }

    const icons = document.createElement('div');
    icons.className = 'session-icons';

    if (unreadIds.has(acc.id) && acc.id !== activeId) {
      const dotEl = document.createElement('span');
      dotEl.className = 'unread-dot';
      dotEl.title = 'Updated while in the background';
      icons.appendChild(dotEl);
    }

    const pin = document.createElement('span');
    pin.className = 'pin-toggle' + (acc.pinnedSplit ? ' active' : '');
    pin.textContent = '📌';
    pin.title = 'Pin to split view';
    pin.addEventListener('click', (e) => {
      e.stopPropagation();
      acc.pinnedSplit = !acc.pinnedSplit;
      persistAccounts();
      renderSidebar();
      if (splitMode) applySplitLayout();
    });
    icons.appendChild(pin);

    if (acc.pinHash) {
      const lock = document.createElement('span');
      lock.className = 'lock-indicator';
      lock.textContent = unlockedIds.has(acc.id) ? '🔓' : '🔒';
      lock.title = 'PIN-protected';
      icons.appendChild(lock);
    }

    item.appendChild(icons);

    item.addEventListener('click', () => switchTo(acc.id));

    // Drag to reorder
    item.addEventListener('dragstart', () => {
      item.classList.add('dragging');
      item.dataset.dragId = acc.id;
    });
    item.addEventListener('dragend', () => item.classList.remove('dragging'));
    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (document.querySelector('.capsule-card.dragging')) {
        item.classList.add('drag-target');
      } else {
        item.classList.add('drag-over');
      }
    });
    item.addEventListener('dragleave', () => {
      item.classList.remove('drag-over', 'drag-target');
    });
    item.addEventListener('drop', async (e) => {
      e.preventDefault();
      item.classList.remove('drag-over', 'drag-target');

      // Check if a capsule was dropped
      const capId = e.dataTransfer.getData('text/capsule-id');
      if (capId && typeof capsules !== 'undefined') {
        const cap = capsules.find(c => c.id === capId);
        if (cap) {
          await transferCapsule(cap, acc.id);
          showToast(`⚡ Dropped "${cap.title}" into ${acc.label}!`);
          return;
        }
      }

      // Tab reordering drop
      const draggedId = document.querySelector('.session-item.dragging')?.dataset.id;
      if (!draggedId || draggedId === acc.id) return;
      const fromIdx = accounts.findIndex(a => a.id === draggedId);
      const toIdx = accounts.findIndex(a => a.id === acc.id);
      const [moved] = accounts.splice(fromIdx, 1);
      accounts.splice(toIdx, 0, moved);
      persistAccounts();
      renderSidebar();
    });

    sessionListEl.appendChild(item);
  });

  if (typeof populateCapsuleDropdowns === 'function') {
    populateCapsuleDropdowns();
  }
}

groupFilterEl.addEventListener('change', renderSidebar);

// ================= Webview lifecycle =================

// In-Memory store for real-time webview telemetry
const tabUsageMap = new Map();

function createWebviewFor(acc) {
  if (window.hub && window.hub.loadPartitionExtensions) {
    window.hub.loadPartitionExtensions(acc.partition).catch(() => null);
  }

  const wv = document.createElement('webview');
  wv.setAttribute('data-id', acc.id);
  wv.setAttribute('partition', `persist:${acc.partition}`);
  wv.setAttribute('src', acc.url);
  wv.setAttribute('allowpopups', 'true');
  if (window.hub && window.hub.chromeUserAgent) {
    wv.setAttribute('useragent', window.hub.chromeUserAgent);
  }
  if (window.hub && window.hub.webviewPreloadUrl) {
    wv.setAttribute('preload', window.hub.webviewPreloadUrl);
  }
  webviewHostEl.appendChild(wv);

  wv.addEventListener('dom-ready', () => {
    if (acc.zoom && acc.zoom !== 1) wv.setZoomFactor(acc.zoom);
    if (acc.forceDark) applyForceDark(wv, acc, true);

    // Inject anti-bot stealth into the MAIN world via executeJavaScript.
    // This bypasses page Content-Security-Policy (which blocks inline <script> tags)
    // because Electron's executeJavaScript is privileged and not subject to CSP.
    const stealthScript = `(function(){
      try {
        // Clean webdriver flags without leaving own-property traces
        const np = Object.getPrototypeOf(navigator);
        if (np && 'webdriver' in np) { try { delete np.webdriver; } catch(e){} }
        if ('webdriver' in navigator) { try { delete navigator.webdriver; } catch(e){} }
        // Ensure window.chrome is fully populated (matches real Chrome 131)
        if (!window.chrome) window.chrome = {};
        if (!window.chrome.runtime) window.chrome.runtime = {
          connect:function(){}, sendMessage:function(){}, id:undefined,
          OnInstalledReason:{CHROME_UPDATE:'chrome_update',INSTALL:'install',UPDATE:'update'},
          PlatformOs:{WIN:'win',MAC:'mac',LINUX:'linux',ANDROID:'android',CROS:'cros'}
        };
        if (!window.chrome.app) window.chrome.app = {
          isInstalled:false,
          InstallState:{DISABLED:'disabled',INSTALLED:'installed',NOT_INSTALLED:'not_installed'},
          RunningState:{CANNOT_RUN:'cannot_run',READY_TO_RUN:'ready_to_run',RUNNING:'running'}
        };
        if (!window.chrome.loadTimes) window.chrome.loadTimes = function(){
          var n=(performance&&performance.now)?performance.now()/1000:Date.now()/1000;
          return {commitLoadTime:n,connectionInfo:'h2',finishDocumentLoadTime:n+0.1,
            finishLoadTime:n+0.2,firstPaintAfterLoadTime:0,firstPaintTime:n+0.05,
            navigationType:'Other',npnNegotiatedProtocol:'h2',requestTime:n-0.2,
            startLoadTime:n-0.1,wasAlternateProtocolAvailable:false,wasFetchedViaSpdy:true,wasNpnNegotiated:true};
        };
        if (!window.chrome.csi) window.chrome.csi = function(){
          return {startE:Date.now()-500,onloadT:Date.now(),pageT:500,tran:15};
        };
        // Ensure plugins list is non-empty (BotGuard checks this)
        if (!navigator.plugins || navigator.plugins.length === 0) {
          try { Object.defineProperty(navigator,'plugins',{get:()=>[
            {name:'PDF Viewer',filename:'internal-pdf-viewer',description:'Portable Document Format',length:1}
          ],configurable:true}); } catch(e){}
        }
        // Ensure languages
        if (!navigator.languages || navigator.languages.length === 0) {
          try { Object.defineProperty(navigator,'languages',{get:()=>['en-US','en'],configurable:true}); } catch(e){}
        }
      } catch(e){}
    })();`;
    wv.executeJavaScript(stealthScript).catch(() => null);

    // Auto-inject Unified AI Usage Monitor & HUD Overlay into the webview
    if (window.hub && window.hub.getUnifiedTrackerScript) {
      window.hub.getUnifiedTrackerScript().then(script => {
        if (script) {
          wv.executeJavaScript(script).catch(() => null);
        }
      }).catch(() => null);
    }

    if (pendingContextInject && pendingContextInject.accountId === acc.id) {
      const text = pendingContextInject.text;
      pendingContextInject = null;
      setTimeout(() => injectText(wv, text, false), 800);
    }
  });

  // Capture telemetry payload from in-page HUD overlay
  wv.addEventListener('console-message', (e) => {
    const msg = e.message || '';
    if (msg.startsWith('__AI_USAGE_PAYLOAD__:')) {
      try {
        const payload = JSON.parse(msg.slice('__AI_USAGE_PAYLOAD__:'.length));
        handleUsagePayloadFromWebview(acc.id, payload);
      } catch (err) {}
    } else if (msg.startsWith('__CLAUDE_USAGE_PAYLOAD__:')) {
      try {
        const payload = JSON.parse(msg.slice('__CLAUDE_USAGE_PAYLOAD__:'.length));
        handleUsagePayloadFromWebview(acc.id, { provider: 'claude', ...payload });
      } catch (err) {}
    }
  });

  wv.addEventListener('page-title-updated', () => {
    if (acc.id !== activeId) {
      unreadIds.add(acc.id);
      renderSidebar();
    }
  });

  const checkGoogleSecurityBlock = async () => {
    if (acc.id !== activeId) return;
    try {
      const url = wv.getURL ? wv.getURL() : '';
      const isAuthPage = Boolean(url && (
        url.includes('accounts.google.com') ||
        url.includes('google.com/signin') ||
        url.includes('google.com/accounts') ||
        url.includes('google.com/ServiceLogin') ||
        url.includes('google.com/device') ||
        url.includes('claude.ai/login')
      ));

      if (isAuthPage) {
        showGoogleAssistBanner(false);
      }

      // Check for security block page text on load
      setTimeout(async () => {
        try {
          const isBlocked = await wv.executeJavaScript(`
            Boolean(
              document.body && (
                document.body.innerText.includes('This browser or app may not be secure') ||
                document.body.innerText.includes("Couldn't sign you in") ||
                document.body.innerText.includes('Try using a different browser') ||
                document.body.innerText.includes('For your protection') ||
                document.body.innerText.includes('browser or app isn')
              )
            )
          `).catch(() => false);

          if (isBlocked) {
            showGoogleAssistBanner(true); // urgent (amber border)
          }
        } catch (e) {}
      }, 700);
    } catch (e) {}
  };

  wv.addEventListener('did-navigate', checkGoogleSecurityBlock);
  wv.addEventListener('did-finish-load', checkGoogleSecurityBlock);

  wv.addEventListener('did-navigate-in-page', () => {
    // Re-apply webdriver cleanup after SPA router pushState changes (e.g. React, Vue)
    wv.executeJavaScript(`(function(){try{const np=Object.getPrototypeOf(navigator);if(np&&'webdriver' in np){delete np.webdriver;}if('webdriver' in navigator){delete navigator.webdriver;}}catch(e){}})();`).catch(() => null);
    checkGoogleSecurityBlock();
  });
}

function switchTo(id) {
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;

  if (acc.pinHash && !unlockedIds.has(id)) {
    unlockAccount(acc).then(ok => { if (ok) switchTo(id); });
    return;
  }

  if (splitMode) {
    splitMode = false;
    webviewHostEl.classList.remove('split-mode');
    webviewHostEl.style.gridTemplateColumns = '';
    document.getElementById('split-view-btn').classList.remove('toggled');
  }

  activeId = id;
  unreadIds.delete(id);

  document.querySelectorAll('#webview-host webview').forEach(wv => {
    wv.classList.toggle('active', wv.dataset.id === id);
  });

  emptyStateEl.classList.add('hidden');
  emptyStateEl.style.display = 'none';
  activeLabelEl.textContent = `${acc.label} — ${(SERVICES[acc.service] || SERVICES.custom).label}`;

  const dotEl = document.getElementById('active-service-dot');
  if (dotEl) {
    dotEl.style.background = (SERVICES[acc.service] || SERVICES.custom).color || '#60a5fa';
  }

  if (typeof populateQuickTransferTargetSelect === 'function') {
    populateQuickTransferTargetSelect();
  }

  document.getElementById('dark-btn').classList.toggle('toggled', !!acc.forceDark);
  document.getElementById('lock-btn').classList.toggle('toggled', !!acc.pinHash);

  renderSidebar();
  persistAccounts();

  const activeWv = getWebview(id);
  if (activeWv) {
    try {
      activeWv.focus();
    } catch (e) {}
    const url = activeWv.getURL ? activeWv.getURL() : '';
    const isAuth = Boolean(url && (url.includes('accounts.google.com') || url.includes('google.com/signin') || url.includes('claude.ai/login')));
    if (isAuth) {
      showGoogleAssistBanner(false);
    } else {
      hideGoogleAssistBanner();
    }
  } else {
    hideGoogleAssistBanner();
  }

  if (tabUsageMap.has(id)) {
    syncTopRibbonBadge(tabUsageMap.get(id));
  } else if (typeof updateLiveTokenMonitor === 'function') {
    setTimeout(updateLiveTokenMonitor, 300);
  }
}

function persistAccounts() {
  window.hub.saveAccounts(accounts);
  renderGroupFilter();
  if (window.SessionHealth && typeof window.SessionHealth.onAccountsChanged === 'function') {
    window.SessionHealth.onAccountsChanged(accounts);
  }
}

// ================= Add / Duplicate modal =================

document.getElementById('add-account-btn').addEventListener('click', () => {
  duplicateSourcePartition = null;
  modalTitleEl.textContent = 'Add account';
  modalSubtitleEl.classList.add('hidden');
  modalConfirmEl.textContent = 'Add session';
  labelInputEl.value = '';
  customUrlInputEl.value = '';
  groupInputEl.value = '';
  serviceSelectEl.value = 'claude';
  toggleCustomUrlField();
  modalBackdrop.classList.remove('hidden');
  labelInputEl.focus();
});

// Empty state CTA wires to the same add-account flow
document.getElementById('empty-add-btn')?.addEventListener('click', () => {
  document.getElementById('add-account-btn').click();
});

document.getElementById('duplicate-btn').addEventListener('click', () => {
  const acc = activeAccount();
  if (!acc) return;

  duplicateSourcePartition = acc.partition;
  modalTitleEl.textContent = 'Duplicate session';
  modalSubtitleEl.textContent =
    `Reuses "${acc.label}"'s current login. Pick a different service below and, if it uses ` +
    `"Sign in with Google", it should pick up the same Google session automatically.`;
  modalSubtitleEl.classList.remove('hidden');
  modalConfirmEl.textContent = 'Create linked tab';

  const otherService = Object.keys(SERVICES).find(k => k !== acc.service && k !== 'custom') || acc.service;
  serviceSelectEl.value = otherService;
  toggleCustomUrlField();
  customUrlInputEl.value = '';
  labelInputEl.value = `${acc.label} → ${SERVICES[otherService].label}`;
  groupInputEl.value = acc.group || '';

  modalBackdrop.classList.remove('hidden');
  labelInputEl.focus();
  labelInputEl.select();
});

serviceSelectEl.addEventListener('change', toggleCustomUrlField);

function toggleCustomUrlField() {
  const isCustom = serviceSelectEl.value === 'custom';
  customUrlLabelEl.style.display = isCustom ? 'block' : 'none';
  customUrlInputEl.style.display = isCustom ? 'block' : 'none';
}

document.getElementById('modal-cancel').addEventListener('click', () => {
  duplicateSourcePartition = null;
  pendingContextInject = null;
  modalBackdrop.classList.add('hidden');
});

document.getElementById('modal-confirm').addEventListener('click', () => {
  const serviceKey = serviceSelectEl.value;
  const svc = SERVICES[serviceKey];
  const url = serviceKey === 'custom' ? customUrlInputEl.value.trim() : svc.url;
  const label = labelInputEl.value.trim() || svc.label;
  const group = groupInputEl.value.trim();

  if (!url) {
    customUrlInputEl.focus();
    return;
  }

  const id = uid();
  const partition = duplicateSourcePartition || id;
  const acc = { id, service: serviceKey, label, url, partition, group, zoom: 1, forceDark: false, pinnedSplit: false, pinHash: null };
  accounts.push(acc);
  createWebviewFor(acc);
  persistAccounts();
  duplicateSourcePartition = null;

  if (pendingContextInject) pendingContextInject.accountId = id;

  modalBackdrop.classList.add('hidden');
  switchTo(id);
});

// ================= Generic text-prompt modal (replaces window.prompt,
// which Electron's renderer does not support) =================

const textPromptBackdrop = document.getElementById('text-prompt-backdrop');
const textPromptTitle = document.getElementById('text-prompt-title');
const textPromptMessage = document.getElementById('text-prompt-message');
const textPromptInput = document.getElementById('text-prompt-input');
const textPromptConfirm = document.getElementById('text-prompt-confirm');
const textPromptCancel = document.getElementById('text-prompt-cancel');

function showTextPrompt({ title, message = '', placeholder = '', defaultValue = '', password = false }) {
  return new Promise((resolve) => {
    textPromptTitle.textContent = title;
    textPromptMessage.textContent = message;
    textPromptMessage.style.display = message ? 'block' : 'none';
    textPromptInput.type = password ? 'password' : 'text';
    textPromptInput.placeholder = placeholder;
    textPromptInput.value = defaultValue;
    textPromptBackdrop.classList.remove('hidden');
    textPromptInput.focus();
    textPromptInput.select();

    function cleanup(result) {
      textPromptBackdrop.classList.add('hidden');
      textPromptConfirm.removeEventListener('click', onConfirm);
      textPromptCancel.removeEventListener('click', onCancel);
      textPromptInput.removeEventListener('keydown', onKeydown);
      resolve(result);
    }
    function onConfirm() { cleanup(textPromptInput.value); }
    function onCancel() { cleanup(null); }
    function onKeydown(e) {
      if (e.key === 'Enter') onConfirm();
      if (e.key === 'Escape') onCancel();
    }
    textPromptConfirm.addEventListener('click', onConfirm);
    textPromptCancel.addEventListener('click', onCancel);
    textPromptInput.addEventListener('keydown', onKeydown);
  });
}

// ================= Stage actions =================

document.getElementById('reload-btn').addEventListener('click', () => {
  const wv = activeId && getWebview(activeId);
  if (wv) wv.reload();
});

document.getElementById('inspect-btn').addEventListener('click', () => {
  const wv = activeId && getWebview(activeId);
  if (wv) wv.openDevTools();
});

// More Actions Dropdown (•••)
const moreBtn = document.getElementById('more-actions-btn');
const moreMenu = document.getElementById('more-actions-menu');
const moreBackdrop = document.getElementById('more-actions-backdrop');

function openMoreActionsMenu() {
  const acc = activeAccount();
  if (acc) {
    document.getElementById('dark-btn')?.classList.toggle('toggled', !!acc.forceDark);
    document.getElementById('lock-btn')?.classList.toggle('toggled', !!acc.pinHash);
  }
  if (moreMenu) moreMenu.classList.remove('hidden');
  if (moreBackdrop) moreBackdrop.classList.remove('hidden');
  if (moreBtn) moreBtn.classList.add('toggled');
  document.querySelectorAll('webview').forEach(wv => {
    wv.style.pointerEvents = 'none';
  });
}

function closeMoreActionsMenu() {
  if (moreMenu) moreMenu.classList.add('hidden');
  if (moreBackdrop) moreBackdrop.classList.add('hidden');
  if (moreBtn) moreBtn.classList.remove('toggled');
  document.querySelectorAll('webview').forEach(wv => {
    wv.style.pointerEvents = '';
  });
}

function toggleMoreActionsMenu() {
  if (moreMenu && moreMenu.classList.contains('hidden')) {
    openMoreActionsMenu();
  } else {
    closeMoreActionsMenu();
  }
}

if (moreBtn && moreMenu) {
  moreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMoreActionsMenu();
  });

  if (moreBackdrop) {
    moreBackdrop.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      closeMoreActionsMenu();
    });
    moreBackdrop.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMoreActionsMenu();
    });
  }

  // Dismiss on click outside within parent document
  document.addEventListener('click', (e) => {
    if (!moreMenu.contains(e.target) && !moreBtn.contains(e.target)) {
      closeMoreActionsMenu();
    }
  });

  // Dismiss on Escape key
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !moreMenu.classList.contains('hidden')) {
      closeMoreActionsMenu();
    }
  });

  // Close when clicking any menu action (excluding zoom buttons so users can zoom multiple steps)
  moreMenu.querySelectorAll('.menu-item').forEach(btn => {
    btn.addEventListener('click', () => {
      closeMoreActionsMenu();
    });
  });
}

document.getElementById('rename-btn').addEventListener('click', async () => {
  const acc = activeAccount();
  if (!acc) return;
  const newLabel = await showTextPrompt({ title: 'Rename session', defaultValue: acc.label });
  if (newLabel && newLabel.trim()) {
    acc.label = newLabel.trim();
    persistAccounts();
    switchTo(acc.id);
  }
});

document.getElementById('wipe-btn').addEventListener('click', async () => {
  const acc = activeAccount();
  if (!acc) return;

  const linked = accounts.filter(a => a.partition === acc.partition);
  const warning = linked.length > 1
    ? `Sign out of "${acc.label}"? Since it's linked to ${linked.length - 1} other tab(s) ` +
      `(${linked.filter(a => a.id !== acc.id).map(a => a.label).join(', ')}), this signs all of them out too.`
    : `Sign out of "${acc.label}"? This clears its cookies and local storage so you'll need to log in again.`;

  const ok = confirm(warning);
  if (!ok) return;

  await window.hub.wipeSession(acc.partition);
  linked.forEach(a => {
    const wv = getWebview(a.id);
    if (wv) wv.reload();
  });
});

// ================= Google Sign-In Assistant UI =================

function toggleGoogleAssistUI(isGoogle) {
  if (isGoogle) {
    showGoogleAssistBanner(false);
  } else {
    hideGoogleAssistBanner();
  }
}

function showGoogleAssistBanner(isUrgent = false) {
  const bar = document.getElementById('google-assist-bar');
  if (bar) {
    bar.classList.remove('hidden');
    const textEl = bar.querySelector('.google-assist-text');
    if (textEl) {
      if (isUrgent) {
        textEl.innerHTML = '<strong>⚠️ Google Sign-In Blocked!</strong> Google blocks sign-in inside embedded apps (RFC 8252). Click <strong>⚡ Open Chrome &amp; Sign In</strong> to authenticate via real Chrome — it takes ~10 seconds!';
      } else {
        textEl.innerHTML = '<strong>Google Sign-In Assistant:</strong> Google blocks sign-in inside embedded apps. Use <strong>⚡ Open Chrome &amp; Sign In</strong> to log in safely via real Chrome.';
      }
    }
    if (isUrgent) {
      bar.style.borderBottomColor = '#f59e0b';
    } else {
      bar.style.borderBottomColor = '#3b82f6';
    }
  }
}

function hideGoogleAssistBanner() {
  const bar = document.getElementById('google-assist-bar');
  if (bar) bar.classList.add('hidden');
}

async function handleChromeLoginAction() {
  const acc = activeAccount();
  if (!acc) return;

  const wv = getWebview(acc.id);
  let currentUrl = '';
  try { currentUrl = wv ? wv.getURL() : ''; } catch (e) {}

  let targetUrl = 'https://accounts.google.com';
  if (acc.service === 'claude') {
    targetUrl = 'https://claude.ai/login';
  } else if (acc.service === 'gemini') {
    targetUrl = 'https://gemini.google.com';
  } else if (acc.service === 'chatgpt') {
    targetUrl = 'https://chatgpt.com/auth/login';
  } else if (acc.url && acc.url.includes('notebook')) {
    targetUrl = 'https://notebooklm.google.com';
  } else if (currentUrl && (currentUrl.includes('accounts.google.com') || currentUrl.includes('/login') || currentUrl.includes('/auth') || currentUrl.includes('/signin'))) {
    targetUrl = currentUrl;
  } else if (acc.url && acc.url.startsWith('http')) {
    targetUrl = acc.url;
  }

  showToast('⚡ Launching Chrome Sign-In Bridge… Log in via the Chrome window, then it will auto-sync and close!', 8000);

  const res = await window.hub.connectViaChrome({
    partitionId: acc.partition,
    targetUrl
  });

  if (res && res.ok) {
    showToast(`🎉 Signed in successfully! ${res.count || ''} session cookies synced. Opening app…`, 5000);
    hideGoogleAssistBanner();
    setTimeout(() => {
      if (wv) {
        if (acc.service === 'claude') {
          wv.loadURL('https://claude.ai/');
        } else if (acc.service === 'gemini') {
          wv.loadURL('https://gemini.google.com/');
        } else if (acc.service === 'chatgpt') {
          wv.loadURL('https://chatgpt.com/');
        } else {
          wv.reload();
        }
      }
    }, 600);
  } else if (res && res.error) {
    showToast(`⚠️ ${res.error}`, 5000);
  } else {
    showToast('Sign-in window closed. Loading app…', 4000);
    setTimeout(() => {
      if (wv) {
        if (acc.service === 'claude') {
          wv.loadURL('https://claude.ai/');
        } else {
          wv.reload();
        }
      }
    }, 600);
  }
}

async function handleClearGoogleBlockCache() {
  const acc = activeAccount();
  if (!acc) return;
  showToast('🧹 Clearing Google block cache & cookies…', 2500);
  await window.hub.clearGoogleCookies(acc.partition);
  const wv = getWebview(acc.id);
  if (wv) wv.reload();
  showToast('✅ Cleared block cache! Reloaded tab with fresh security state.', 3000);
}

document.getElementById('google-bridge-ribbon-btn')?.addEventListener('click', handleChromeLoginAction);
document.getElementById('google-assist-launch-btn')?.addEventListener('click', handleChromeLoginAction);
document.getElementById('google-assist-clear-btn')?.addEventListener('click', handleClearGoogleBlockCache);
document.getElementById('google-assist-dismiss-btn')?.addEventListener('click', hideGoogleAssistBanner);

document.getElementById('chrome-login-btn')?.addEventListener('click', async () => {
  closeMoreActionsMenu();
  await handleChromeLoginAction();
});

document.getElementById('clean-google-cache-btn')?.addEventListener('click', async () => {
  closeMoreActionsMenu();
  await handleClearGoogleBlockCache();
});

document.getElementById('session-health-menu-btn')?.addEventListener('click', () => {
  closeMoreActionsMenu();
  if (window.SessionHealth && typeof window.SessionHealth.openHealthDashboard === 'function') {
    window.SessionHealth.openHealthDashboard();
  }
});

document.getElementById('import-cookie-btn')?.addEventListener('click', async () => {
  closeMoreActionsMenu();
  const acc = activeAccount();
  if (!acc) return;
  const raw = await showTextPrompt({
    title: 'Import Cookies / Session',
    message: 'Paste cookies (JSON array from Cookie-Editor / EditThisCookie, or header string "SID=...; HSID=..."):',
    placeholder: 'Paste cookies here…'
  });
  if (!raw || !raw.trim()) return;
  showToast('Importing cookies…');
  const res = await window.hub.importCookies({
    partitionId: acc.partition,
    cookiesText: raw.trim()
  });
  if (res && res.ok) {
    showToast(`✅ Imported ${res.imported} cookies! Reloading tab…`, 3000);
    const wv = getWebview(acc.id);
    if (wv) wv.reload();
  } else {
    showToast(`⚠️ Failed to import cookies: ${res ? res.error : 'Invalid format'}`, 4000);
  }
});

document.getElementById('remove-btn').addEventListener('click', () => {
  const acc = activeAccount();
  if (!acc) return;
  const linkedCount = accounts.filter(a => a.partition === acc.partition).length - 1;
  const linkNote = linkedCount > 0 ? ` Tabs linked to the same session will be unaffected.` : '';
  const ok = confirm(`Remove "${acc.label}" from the sidebar? Its saved login will remain on disk unless you also sign out first.${linkNote}`);
  if (!ok) return;

  const wv = getWebview(acc.id);
  if (wv) wv.remove();

  accounts = accounts.filter(a => a.id !== acc.id);
  unreadIds.delete(acc.id);
  unlockedIds.delete(acc.id);
  persistAccounts();

  if (accounts.length > 0) {
    switchTo(accounts[0].id);
  } else {
    activeId = null;
    activeLabelEl.textContent = 'No session selected';
    emptyStateEl.style.display = 'flex';
    renderSidebar();
  }
});

// ---- Zoom ----

function setZoom(delta) {
  const acc = activeAccount();
  const wv = activeId && getWebview(activeId);
  if (!acc || !wv) return;
  acc.zoom = Math.min(2, Math.max(0.5, +(acc.zoom + delta).toFixed(2)));
  wv.setZoomFactor(acc.zoom);
  persistAccounts();
}
document.getElementById('zoom-in-btn').addEventListener('click', () => setZoom(0.1));
document.getElementById('zoom-out-btn').addEventListener('click', () => setZoom(-0.1));

// ---- Force dark ----

const DARK_CSS = `html { filter: invert(0.92) hue-rotate(180deg) !important; background: #111 !important; }
img, video, picture, svg, canvas, [style*="background-image"] { filter: invert(1) hue-rotate(180deg) !important; }`;

async function applyForceDark(wv, acc, silent) {
  if (acc.forceDark) {
    const key = await wv.insertCSS(DARK_CSS);
    insertedCssKeys[acc.id] = key;
  } else if (insertedCssKeys[acc.id]) {
    await wv.removeInsertedCSS(insertedCssKeys[acc.id]);
    delete insertedCssKeys[acc.id];
  }
  if (!silent) persistAccounts();
}

document.getElementById('dark-btn').addEventListener('click', () => {
  const acc = activeAccount();
  const wv = activeId && getWebview(activeId);
  if (!acc || !wv) return;
  acc.forceDark = !acc.forceDark;
  applyForceDark(wv, acc, false);
  document.getElementById('dark-btn').classList.toggle('toggled', acc.forceDark);
});

// ---- PIN lock ----

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function unlockAccount(acc) {
  const pin = await showTextPrompt({ title: `Enter PIN for "${acc.label}"`, password: true });
  if (pin === null) return false;
  const hash = await sha256(pin);
  if (hash === acc.pinHash) {
    unlockedIds.add(acc.id);
    renderSidebar();
    return true;
  }
  alert('Incorrect PIN.');
  return false;
}

document.getElementById('lock-btn').addEventListener('click', async () => {
  const acc = activeAccount();
  if (!acc) return;

  if (acc.pinHash) {
    const confirmClear = confirm(`Remove the PIN from "${acc.label}"?`);
    if (!confirmClear) return;
    acc.pinHash = null;
    unlockedIds.add(acc.id);
    persistAccounts();
    document.getElementById('lock-btn').classList.remove('toggled');
    renderSidebar();
    return;
  }

  const pin = await showTextPrompt({ title: `Set a PIN for "${acc.label}"`, message: 'Leave blank to cancel. This is a local deterrent, not strong security.', password: true });
  if (!pin) return;
  acc.pinHash = await sha256(pin);
  unlockedIds.add(acc.id); // already unlocked in this session since you just set it
  persistAccounts();
  document.getElementById('lock-btn').classList.add('toggled');
  renderSidebar();
});

// ================= Split view =================

document.getElementById('split-view-btn').addEventListener('click', () => {
  splitMode = !splitMode;
  document.getElementById('split-view-btn').classList.toggle('toggled', splitMode);
  if (splitMode) {
    webviewHostEl.classList.add('split-mode');
    applySplitLayout();
  } else {
    webviewHostEl.classList.remove('split-mode');
    webviewHostEl.style.gridTemplateColumns = '';
    if (activeId) switchTo(activeId);
  }
});

function applySplitLayout() {
  const pinned = accounts.filter(a => a.pinnedSplit);
  const shown = pinned.length > 0 ? pinned : accounts.slice(0, 4);

  document.querySelectorAll('#webview-host webview').forEach(wv => {
    wv.classList.toggle('split-active', shown.some(a => a.id === wv.dataset.id));
    wv.classList.remove('active');
  });

  const cols = shown.length <= 1 ? 1 : shown.length <= 4 ? 2 : 3;
  webviewHostEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;

  if (shown.length === 0) {
    emptyStateEl.style.display = 'flex';
  } else {
    emptyStateEl.style.display = 'none';
  }
  activeLabelEl.textContent = `Split view — ${shown.length} tab(s)`;
}

// ================= Text injection (broadcast + forward-context) =================
// Best-effort: tries a contenteditable box first (ProseMirror/Quill/Lexical-style
// editors used by Claude, ChatGPT, Gemini, etc.), then a plain <textarea>.
// Uses execCommand('insertText') for contenteditable and the native-setter
// trick for <textarea>, since both are commonly needed to satisfy React's
// controlled-input state. Optionally submits with a synthetic Enter keypress.

function buildInjectionScript(text, autoSubmit) {
  const encoded = JSON.stringify(text);
  const submit = autoSubmit ? 'true' : 'false';
  return `
(function() {
  const text = ${encoded};
  const autoSubmit = ${submit};

  function fireEnter(el) {
    ['keydown','keypress','keyup'].forEach(type => {
      el.dispatchEvent(new KeyboardEvent(type, {
        key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
        bubbles: true, cancelable: true
      }));
    });
  }

  const editable = document.querySelector('div[contenteditable="true"], [role="textbox"]');
  if (editable) {
    editable.focus();
    document.execCommand('selectAll', false, null);
    document.execCommand('insertText', false, text);
    editable.dispatchEvent(new Event('input', { bubbles: true }));
    if (autoSubmit) setTimeout(() => fireEnter(editable), 120);
    return 'contenteditable';
  }

  const textarea = document.querySelector('textarea');
  if (textarea) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    textarea.focus();
    setter.call(textarea, text);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    if (autoSubmit) setTimeout(() => fireEnter(textarea), 120);
    return 'textarea';
  }

  return null;
})();
`;
}

function injectText(wv, text, autoSubmit) {
  return wv.executeJavaScript(buildInjectionScript(text, autoSubmit)).catch(() => null);
}

// ---- Broadcast bar ----

const broadcastBar = document.getElementById('broadcast-bar');
document.getElementById('broadcast-toggle-btn').addEventListener('click', () => {
  broadcastBar.classList.toggle('hidden');
  document.getElementById('broadcast-toggle-btn').classList.toggle('toggled', !broadcastBar.classList.contains('hidden'));
  if (!broadcastBar.classList.contains('hidden')) document.getElementById('broadcast-input').focus();
});

async function sendBroadcast() {
  const input = document.getElementById('broadcast-input');
  const text = input.value.trim();
  if (!text) return;
  const autoSend = document.getElementById('broadcast-autosend').checked;
  const scopedToSplit = document.getElementById('broadcast-scope').checked;

  const targets = scopedToSplit
    ? accounts.filter(a => a.pinnedSplit)
    : accounts;

  const results = await Promise.all(targets.map(async a => {
    const wv = getWebview(a.id);
    if (!wv) return { label: a.label, ok: false };
    const result = await injectText(wv, text, autoSend);
    return { label: a.label, ok: !!result };
  }));

  const failed = results.filter(r => !r.ok).map(r => r.label);
  input.value = '';
  if (failed.length > 0) {
    alert(`Sent, but couldn't find a text box in: ${failed.join(', ')}. Those tabs may need the message pasted manually, or their layout isn't recognized yet.`);
  }
}

document.getElementById('broadcast-send-btn').addEventListener('click', sendBroadcast);
document.getElementById('broadcast-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendBroadcast();
});

// ---- Forward context ----

function buildExtractionScript() {
  return `
(function() {
  const candidates = ['main', 'article', 'body'];
  let text = '';
  for (const sel of candidates) {
    const el = document.querySelector(sel);
    if (el && el.innerText && el.innerText.trim().length > 200) { text = el.innerText; break; }
  }
  if (!text) text = document.body.innerText || '';
  return text.slice(-8000);
})();
`;
}

const forwardModalBackdrop = document.getElementById('forward-modal-backdrop');
const forwardTargetList = document.getElementById('forward-target-list');

document.getElementById('forward-context-btn').addEventListener('click', async () => {
  const acc = activeAccount();
  const wv = activeId && getWebview(activeId);
  if (!acc || !wv) return;

  const btn = document.getElementById('forward-context-btn');
  const originalText = btn.textContent;
  btn.textContent = '⇥ Reading…';
  btn.disabled = true;

  let transcript = '';
  try {
    transcript = await wv.executeJavaScript(buildExtractionScript());
  } catch (e) {
    transcript = '';
  } finally {
    btn.textContent = originalText;
    btn.disabled = false;
  }

  if (!transcript || transcript.trim().length < 20) {
    alert("Couldn't read this tab's conversation text to forward it. Try again once there's some conversation on screen.");
    return;
  }

  const preamble = `Continuing a conversation from another AI chat because the original was running low on context. Here is the recent transcript for background — please pick up from here:\n\n---\n`;
  const contextText = preamble + transcript.trim();

  openForwardPicker(acc, contextText);
});

function openForwardPicker(sourceAcc, contextText) {
  forwardTargetList.innerHTML = '';

  const newTabRow = document.createElement('div');
  newTabRow.className = 'forward-target-row new-tab';
  newTabRow.textContent = '+ Create a new tab';
  newTabRow.addEventListener('click', () => {
    forwardModalBackdrop.classList.add('hidden');
    openForwardCreateModal(sourceAcc, contextText);
  });
  forwardTargetList.appendChild(newTabRow);

  accounts.filter(a => a.id !== sourceAcc.id).forEach(a => {
    const svc = SERVICES[a.service] || SERVICES.custom;
    const row = document.createElement('div');
    row.className = 'forward-target-row';

    const dot = document.createElement('span');
    dot.className = 'session-dot';
    dot.style.background = svc.color;
    dot.style.color = svc.color;

    const label = document.createElement('span');
    label.textContent = a.label;

    const meta = document.createElement('span');
    meta.className = 'fwd-meta';
    meta.textContent = svc.label;

    row.appendChild(dot);
    row.appendChild(label);
    row.appendChild(meta);

    row.addEventListener('click', async () => {
      forwardModalBackdrop.classList.add('hidden');
      const targetWv = getWebview(a.id);
      if (!targetWv) return;
      const result = await injectText(targetWv, contextText, false);
      switchTo(a.id);
      if (!result) {
        alert(`Couldn't find a message box in "${a.label}" yet — if that tab hasn't finished loading, wait a moment and try Forward context again.`);
      }
    });

    forwardTargetList.appendChild(row);
  });

  if (accounts.length <= 1) {
    const hint = document.createElement('div');
    hint.className = 'search-empty';
    hint.textContent = 'No other open tabs yet — add one to forward context into it directly.';
    forwardTargetList.appendChild(hint);
  }

  forwardModalBackdrop.classList.remove('hidden');
}

document.getElementById('forward-modal-cancel').addEventListener('click', () => {
  forwardModalBackdrop.classList.add('hidden');
});

function openForwardCreateModal(sourceAcc, contextText) {
  pendingContextInject = { accountId: null, text: contextText };

  duplicateSourcePartition = null; // forwarding to a new tab starts a fresh, independent login by default
  modalTitleEl.textContent = 'Forward context to a new tab';
  modalSubtitleEl.textContent = `Copies this conversation's recent text into a new tab's message box (not auto-sent, so you can review it first). Pick where to continue:`;
  modalSubtitleEl.classList.remove('hidden');
  modalConfirmEl.textContent = 'Create tab & fill context';
  serviceSelectEl.value = sourceAcc.service === 'custom' ? 'claude' : sourceAcc.service;
  toggleCustomUrlField();
  customUrlInputEl.value = '';
  labelInputEl.value = `${sourceAcc.label} (continued)`;
  groupInputEl.value = sourceAcc.group || '';
  modalBackdrop.classList.remove('hidden');
  labelInputEl.focus();
  labelInputEl.select();
}

// ================= Export chat to Markdown =================
// Handles lazily-rendered / virtualized chat histories: repeatedly scrolls
// the conversation to the top, takes a "snapshot" of whatever messages are
// currently in the DOM after each scroll step, and merges snapshots into one
// ordered, de-duplicated transcript. This matters because virtualized lists
// (react-window style) unmount off-screen messages, so a single DOM read
// would only ever capture what's currently visible - scrolling and merging
// is what recovers the full history.

// Fast DOM-only chat extraction for instant Handoff and Capsule capture (no scrolling lag)
function buildFastChatExtractionScript() {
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
    }
    let n = el.parentElement;
    for (let i = 0; n && i < 2; i++, n = n.parentElement) {
      blob += ' ' + (n.className || '') + ' ' + (n.tagName || '');
    }
    blob = blob.toLowerCase();
    if (/\\buser\\b|\\bhuman\\b|\\byou\\b|\\bquery\\b/.test(blob)) return 'You';
    if (/\\bassistant\\b|\\bmodel\\b|\\bbot\\b|response|\\bclaude\\b|\\bgemini\\b|\\bchatgpt\\b|\\bai\\b/.test(blob)) return 'Assistant';
    return null;
  }

  function collectDeepFallback(container) {
    const all = Array.from((container || document).querySelectorAll('*'));
    let candidates = all.filter(el => {
      const txt = (el.innerText || '').trim();
      if (txt.length < 30) return false;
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
    '.font-user-message', '.font-claude-message'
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
          role: roleFor(el) || 'Unknown speaker',
          text: text,
          top: el.getBoundingClientRect().top
        });
      }
    }
  }

  results.sort((a, b) => a.top - b.top);
  return results;
})()
`;
}

function buildChatExtractionScript() {
  return `
(async function() {
  function findScrollContainer() {
    const candidates = Array.from(document.querySelectorAll('*')).filter(el => {
      const cs = getComputedStyle(el);
      return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 100;
    });
    if (candidates.length === 0) return document.scrollingElement || document.documentElement;
    candidates.sort((a, b) => b.scrollHeight - a.scrollHeight);
    return candidates[0];
  }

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
    }
    let n = el.parentElement;
    for (let i = 0; n && i < 2; i++, n = n.parentElement) {
      blob += ' ' + (n.className || '') + ' ' + (n.tagName || '');
    }
    blob = blob.toLowerCase();
    if (/\\buser\\b|\\bhuman\\b|\\byou\\b|\\bquery\\b/.test(blob)) return 'You';
    if (/\\bassistant\\b|\\bmodel\\b|\\bbot\\b|response|\\bclaude\\b|\\bgemini\\b|\\bchatgpt\\b|\\bai\\b/.test(blob)) return 'Assistant';
    return null;
  }

  function collectDeepFallback(container) {
    // Finds the smallest elements that fully "own" a block of text (i.e. a
    // single message bubble), rather than a shallow children-only scan,
    // since real chat UIs nest messages many levels deep inside the
    // scroll container.
    const all = Array.from(container.querySelectorAll('*'));
    let candidates = all.filter(el => {
      const txt = (el.innerText || '').trim();
      if (txt.length < 40) return false;
      const childTexts = Array.from(el.children).map(c => (c.innerText || '').trim().length);
      const maxChild = childTexts.length ? Math.max(...childTexts) : 0;
      return maxChild < txt.length * 0.85; // this element contributes text beyond any single child
    });
    // Keep only the outermost of any nested candidates (drop ancestors that
    // just wrap several sibling candidates together).
    candidates = candidates.filter(el => !candidates.some(other => other !== el && el.contains(other)));
    return candidates;
  }

  function collectSnapshot(container) {
    let nodes = Array.from(document.querySelectorAll([
      '[data-message-author-role]',
      '[data-testid*="turn"]',
      '[data-testid*="message"]',
      'user-query', 'model-response',
      '.font-user-message', '.font-claude-message'
    ].join(',')));
    if (nodes.length === 0) {
      nodes = collectDeepFallback(container);
    }
    return nodes
      .map(el => ({
        key: keyFor(el),
        role: roleFor(el) || 'Unknown speaker',
        text: (el.innerText || '').trim(),
        top: el.getBoundingClientRect().top
      }))
      .filter(m => m.text.length > 0);
  }

  function mergeSnapshot(global, local) {
    local.sort((a, b) => a.top - b.top);
    let pointer = 0;
    for (const item of local) {
      let foundIdx = -1;
      for (let i = pointer; i < global.length; i++) {
        if (global[i].key === item.key) { foundIdx = i; break; }
      }
      if (foundIdx >= 0) {
        pointer = foundIdx + 1;
      } else {
        global.splice(pointer, 0, item);
        pointer += 1;
      }
    }
  }

  const container = findScrollContainer();
  const originalScrollBehavior = container.style.scrollBehavior;
  container.style.scrollBehavior = 'auto';

  let global = [];
  mergeSnapshot(global, collectSnapshot(container));

  let lastHeight = container.scrollHeight;
  let stableCount = 0;
  const maxIterations = 100;

  for (let i = 0; i < maxIterations && stableCount < 3; i++) {
    container.scrollTop = 0;
    if (container === document.scrollingElement || container === document.documentElement) {
      window.scrollTo(0, 0);
    }
    await new Promise(r => setTimeout(r, 450));
    mergeSnapshot(global, collectSnapshot(container));
    const newHeight = container.scrollHeight;
    if (newHeight === lastHeight) stableCount++; else stableCount = 0;
    lastHeight = newHeight;
  }

  container.style.scrollBehavior = originalScrollBehavior;

  if (global.length === 0) {
    // Last resort: dump the container's raw text as one block so the export
    // is never completely empty, even on a totally unrecognized layout.
    const raw = (container.innerText || document.body.innerText || '').trim();
    if (raw.length > 0) {
      global.push({ key: 'raw', role: 'Unknown speaker (unstructured page text)', text: raw });
    }
  }

  return global;
})();
`;
}

function sanitizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, '-').trim().slice(0, 80) || 'chat-export';
}

function buildMarkdown(acc, messages) {
  const svc = SERVICES[acc.service] || SERVICES.custom;
  let md = `# ${acc.label} — ${svc.label} chat export\n\n`;
  md += `_Exported ${new Date().toLocaleString()} · ${messages.length} message(s)_\n\n---\n\n`;
  messages.forEach(m => {
    md += `### ${m.role}\n\n${m.text}\n\n`;
  });
  return md;
}

document.getElementById('export-chat-btn').addEventListener('click', async () => {
  const acc = activeAccount();
  const wv = activeId && getWebview(activeId);
  const btn = document.getElementById('export-chat-btn');
  if (!acc || !wv) return;

  const originalText = btn.textContent;
  btn.textContent = '⬇ Scanning…';
  btn.disabled = true;

  try {
    const messages = await wv.executeJavaScript(buildChatExtractionScript());
    if (!messages || messages.length === 0) {
      alert("Couldn't find any chat messages to export on this tab. The page layout may not be recognized yet.");
      return;
    }
    const md = buildMarkdown(acc, messages);
    const suggested = `${sanitizeFilename(acc.label)}-${new Date().toISOString().slice(0, 10)}.md`;
    const result = await window.hub.exportChatMarkdown(md, suggested);
    if (result.ok) {
      alert(`Exported ${messages.length} message(s) to:\n${result.filePath}`);
    }
  } catch (e) {
    console.error('Chat export failed:', e);
    alert('Export failed: ' + e.message + '\n\nOpen DevTools (Ctrl+Shift+I) and check the Console tab for more detail.');
  } finally {
    btn.textContent = originalText;
    btn.disabled = false;
  }
});

// ================= Global search across all accounts =================

const searchInput = document.getElementById('global-search-input');
const searchResults = document.getElementById('global-search-results');

let searchDebounce = null;
searchInput.addEventListener('input', () => {
  clearTimeout(searchDebounce);
  const q = searchInput.value.trim();
  if (!q) { searchResults.classList.add('hidden'); return; }
  searchDebounce = setTimeout(() => runGlobalSearch(q), 350);
});

searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { searchInput.value = ''; searchResults.classList.add('hidden'); }
});

async function runGlobalSearch(query) {
  searchResults.innerHTML = '<div class="search-empty">Searching…</div>';
  searchResults.classList.remove('hidden');

  const counts = await Promise.all(accounts.map(acc => new Promise((resolve) => {
    const wv = getWebview(acc.id);
    if (!wv) return resolve({ acc, count: 0 });

    let settled = false;
    const onFound = (e) => {
      if (settled) return;
      settled = true;
      wv.removeEventListener('found-in-page', onFound);
      resolve({ acc, count: e.result.matches || 0 });
    };
    wv.addEventListener('found-in-page', onFound);

    try {
      wv.findInPage(query);
    } catch (e) {
      settled = true;
      resolve({ acc, count: 0 });
    }

    setTimeout(() => {
      if (!settled) { settled = true; wv.removeEventListener('found-in-page', onFound); resolve({ acc, count: 0 }); }
    }, 2500);
  })));

  renderSearchResults(query, counts);
}

function renderSearchResults(query, counts) {
  searchResults.innerHTML = '';
  const withMatches = counts.filter(c => c.count > 0).sort((a, b) => b.count - a.count);
  const withoutMatches = counts.filter(c => c.count === 0);

  if (withMatches.length === 0) {
    searchResults.innerHTML = '<div class="search-empty">No matches in any open tab.</div>';
    return;
  }

  [...withMatches, ...withoutMatches].forEach(({ acc, count }) => {
    const row = document.createElement('div');
    row.className = 'search-result-row' + (count === 0 ? ' no-match' : '');
    const label = document.createElement('span');
    label.textContent = acc.label;
    const badge = document.createElement('span');
    badge.className = 'search-result-count';
    badge.textContent = count > 0 ? `${count} match${count > 1 ? 'es' : ''}` : '—';
    row.appendChild(label);
    row.appendChild(badge);
    if (count > 0) {
      row.addEventListener('click', () => {
        switchTo(acc.id);
        const wv = getWebview(acc.id);
        if (wv) setTimeout(() => wv.findInPage(query), 150);
        searchResults.classList.add('hidden');
      });
    }
    searchResults.appendChild(row);
  });
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('#global-search-wrap')) searchResults.classList.add('hidden');
});

// ================= Import / Export =================

document.getElementById('export-btn').addEventListener('click', async () => {
  const result = await window.hub.exportAccounts(accounts);
  if (result.ok) alert(`Exported account list (logins are not included) to:\n${result.filePath}`);
});

document.getElementById('import-btn').addEventListener('click', async () => {
  const result = await window.hub.importAccounts();
  if (!result.ok) {
    if (result.error) alert(`Import failed: ${result.error}`);
    return;
  }
  const incoming = result.accounts.filter(a => a && a.id && a.url);
  const existingIds = new Set(accounts.map(a => a.id));
  const toAdd = incoming.filter(a => !existingIds.has(a.id));
  toAdd.forEach(a => {
    if (a.zoom === undefined) a.zoom = 1;
    if (a.forceDark === undefined) a.forceDark = false;
    if (a.pinnedSplit === undefined) a.pinnedSplit = false;
    if (a.group === undefined) a.group = '';
    accounts.push(a);
    createWebviewFor(a);
  });
  persistAccounts();
  renderSidebar();
  alert(`Imported ${toAdd.length} account(s). You'll need to sign in to each again — logins aren't stored in the export file, only labels/URLs.`);
});

// ================= Keyboard shortcuts =================

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;

  if (e.key >= '1' && e.key <= '9') {
    const idx = parseInt(e.key, 10) - 1;
    if (accounts[idx]) { e.preventDefault(); switchTo(accounts[idx].id); }
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    if (accounts.length === 0) return;
    const idx = accounts.findIndex(a => a.id === activeId);
    const nextIdx = e.shiftKey
      ? (idx - 1 + accounts.length) % accounts.length
      : (idx + 1) % accounts.length;
    switchTo(accounts[nextIdx].id);
    return;
  }
  if (e.key === '=' || e.key === '+') { e.preventDefault(); setZoom(0.1); return; }
  if (e.key === '-') { e.preventDefault(); setZoom(-0.1); return; }
  if (e.key.toLowerCase() === 'f') { e.preventDefault(); searchInput.focus(); return; }
});

// ================= Tilantra-Style High-Efficiency Capsule Hub & Context Engine =================
let capsules = [];
let activeCapsuleTag = 'all';
let capsuleSearchQuery = '';
let editingCapsuleId = null;
let currentExtractedMessages = [];
let toastTimeout = null;

// Context window limits per service for safe usage monitoring
const CONTEXT_LIMITS = {
  claude: 200000,
  chatgpt: 128000,
  gemini: 1000000,
  deepseek: 64000,
  perplexity: 32000,
  mistral: 32000,
  poe: 32000,
  qwen: 128000
};

// DOM references
const capsuleHubBtn = document.getElementById('capsule-hub-btn');
const capsuleBadgeCount = document.getElementById('capsule-badge-count');
const quickCaptureBtn = document.getElementById('quick-capture-btn');
const drawerQuickCaptureBtn = document.getElementById('drawer-quick-capture-btn');
const drawerQuickTargetSelect = document.getElementById('drawer-quick-target-select');
const drawerQuickTransferBtn = document.getElementById('drawer-quick-transfer-btn');
const capsuleDrawer = document.getElementById('capsule-drawer');
const closeCapsuleDrawerBtn = document.getElementById('close-capsule-drawer-btn');
const newCapsuleBtn = document.getElementById('new-capsule-btn');
const drawerCaptureBtn = document.getElementById('drawer-capture-btn');
const drawerCaptureSourceSelect = document.getElementById('drawer-capture-source-select');
const importCapsulesBtn = document.getElementById('import-capsules-btn');
const exportCapsulesBtn = document.getElementById('export-capsules-btn');
const capsuleSearchInput = document.getElementById('capsule-search-input');
const capsuleTagFilters = document.getElementById('capsule-tag-filters');
const capsuleListEl = document.getElementById('capsule-list');
const tokenMonitorBadge = document.getElementById('token-monitor-badge');
const capsuleToast = document.getElementById('capsule-toast');

// Modal DOM references
const capsuleModalBackdrop = document.getElementById('capsule-modal-backdrop');
const capsuleModalTitle = document.getElementById('capsule-modal-title');
const capsuleModalCloseIcon = document.getElementById('capsule-modal-close-icon');
const capsuleSourceAccountSelect = document.getElementById('capsule-source-account-select');
const capsuleContextScopeSelect = document.getElementById('capsule-context-scope-select');
const capsuleMessageTurnSelect = document.getElementById('capsule-message-turn-select');
const capsuleFetchContextBtn = document.getElementById('capsule-fetch-context-btn');
const capsuleTitleInput = document.getElementById('capsule-title-input');
const capsuleTagsInput = document.getElementById('capsule-tags-input');
const capsuleSourceInput = document.getElementById('capsule-source-input');
const capsuleGoalInput = document.getElementById('capsule-goal-input');
const capsuleConstraintsInput = document.getElementById('capsule-constraints-input');
const capsuleContextInput = document.getElementById('capsule-context-input');
const capsuleModalTokens = document.getElementById('capsule-modal-tokens');
const capsuleModalChars = document.getElementById('capsule-modal-chars');
const capsuleModalTargetSelect = document.getElementById('capsule-modal-target-select');
const capsuleModalCancel = document.getElementById('capsule-modal-cancel');
const capsuleModalSave = document.getElementById('capsule-modal-save');
const capsuleModalSaveInject = document.getElementById('capsule-modal-save-inject');

// Toast notification helper
function showToast(message, duration = 2500) {
  if (!capsuleToast) return;
  capsuleToast.textContent = message;
  capsuleToast.classList.remove('hidden');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    capsuleToast.classList.add('hidden');
  }, duration);
}

// ================= Safe Native Live Token & Context Monitor =================

function formatCountdown(targetMs) {
  if (!targetMs) return 'Not set';
  const diff = targetMs - Date.now();
  if (diff <= 0) return 'Resetting…';
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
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

function getProgressColor(pct) {
  if (pct >= 85) return '#ef4444';
  if (pct >= 60) return '#f59e0b';
  return '#22c55e';
}

function handleUsagePayloadFromWebview(accountId, payload) {
  if (payload.event === 'auto_continued') {
    const acc = accounts.find(a => a.id === accountId);
    showToast(`🤖 Rate limit reset! Auto-continued conversation in "${acc ? acc.label : 'active tab'}"`);
    return;
  }
  tabUsageMap.set(accountId, payload);
  if (activeId === accountId) {
    syncTopRibbonBadge(payload);
  }
}

function syncTopRibbonBadge(payload) {
  if (!tokenMonitorBadge || !payload) return;
  const tokenMonitorText = document.getElementById('token-monitor-text');
  const indicatorDot = tokenMonitorBadge.querySelector('.hud-indicator-dot');

  const { provider, displayName, sessionPct, sessionResetMs, msgsRemaining, contextTokens, contextLimit, contextPct, model, turnCount, limitReached, limitResetMs, autoContinueArmed } = payload;

  if (limitReached) {
    tokenMonitorBadge.style.borderColor = '#ef4444';
    tokenMonitorBadge.style.color = '#fca5a5';
    if (indicatorDot) {
      indicatorDot.style.background = '#ef4444';
      indicatorDot.style.boxShadow = '0 0 8px #ef4444';
    }
    const resetTimeStr = limitResetMs ? formatShortCountdown(limitResetMs) : 'Hit';
    const txt = `⛔ Limit: ${resetTimeStr}`;
    if (tokenMonitorText) tokenMonitorText.textContent = txt;
    else tokenMonitorBadge.textContent = txt;
    tokenMonitorBadge.title = `Rate Limit Reached!\nResets in: ${limitResetMs ? formatCountdown(limitResetMs) : 'Pending'}\nAuto-Continue: ${autoContinueArmed ? 'ARMED (Will auto-send on reset)' : 'Disabled'}\nClick to view controls.`;
    return;
  }

  // Normal indicator
  if (indicatorDot) {
    indicatorDot.style.background = '#22c55e';
    indicatorDot.style.boxShadow = '0 0 6px rgba(34, 197, 94, 0.6)';
  }

  if (provider === 'claude' && sessionPct !== null) {
    const color = getProgressColor(sessionPct);
    tokenMonitorBadge.style.borderColor = color + '55';
    tokenMonitorBadge.style.color = color;
    const remainingText = msgsRemaining !== null ? `${msgsRemaining} left` : `${turnCount}t`;
    const txt = `⚡ 5h: ${sessionPct}% · ${remainingText}`;
    if (tokenMonitorText) tokenMonitorText.textContent = txt;
    else tokenMonitorBadge.textContent = txt;
    tokenMonitorBadge.title = `Claude 5-Hour Limit: ${sessionPct}% (Resets in ${formatCountdown(sessionResetMs)}).\nWeekly: ${payload.weeklyPct ?? '--'}%.\nContext: ~${contextTokens.toLocaleString()} tokens.\nModel: ${model}\nClick for full telemetry.`;
  } else if (provider === 'gemini') {
    const color = contextPct >= 75 ? '#ef4444' : '#4e8ff7';
    tokenMonitorBadge.style.borderColor = color + '55';
    tokenMonitorBadge.style.color = color;
    const txt = `✦ ${(contextTokens / 1000).toFixed(0)}k tok (${contextPct}%)`;
    if (tokenMonitorText) tokenMonitorText.textContent = txt;
    else tokenMonitorBadge.textContent = txt;
    tokenMonitorBadge.title = `Gemini Context: ~${contextTokens.toLocaleString()} tokens (${contextPct}% of ${(contextLimit / 1000).toFixed(0)}k limit).\nTurns: ${turnCount}.\nModel: ${model}\nClick for full breakdown.`;
  } else if (provider === 'chatgpt') {
    const color = contextPct >= 75 ? '#ef4444' : '#10a37f';
    tokenMonitorBadge.style.borderColor = color + '55';
    tokenMonitorBadge.style.color = color;
    const txt = `✺ ${(contextTokens / 1000).toFixed(0)}k tok (${contextPct}%)`;
    if (tokenMonitorText) tokenMonitorText.textContent = txt;
    else tokenMonitorBadge.textContent = txt;
    tokenMonitorBadge.title = `ChatGPT Context: ~${contextTokens.toLocaleString()} tokens (${contextPct}% of 128k).\nTurns: ${turnCount}.\nModel: ${model}\nClick for full breakdown.`;
  } else {
    const svc = SERVICES[payload.provider] || SERVICES.custom;
    const color = svc.color || '#60a5fa';
    tokenMonitorBadge.style.borderColor = color + '55';
    tokenMonitorBadge.style.color = color;
    const txt = `📊 ${(contextTokens / 1000).toFixed(1)}k tok`;
    if (tokenMonitorText) tokenMonitorText.textContent = txt;
    else tokenMonitorBadge.textContent = txt;
    tokenMonitorBadge.title = `${displayName} Usage: ~${contextTokens.toLocaleString()} tokens.\nClick for full breakdown.`;
  }
}

async function updateLiveTokenMonitor() {
  if (!tokenMonitorBadge) return;
  const acc = activeAccount();
  if (!acc) {
    const tokenMonitorText = document.getElementById('token-monitor-text');
    if (tokenMonitorText) tokenMonitorText.textContent = 'No session';
    return;
  }

  if (tabUsageMap.has(acc.id)) {
    syncTopRibbonBadge(tabUsageMap.get(acc.id));
    return;
  }

  const wv = getWebview(acc.id);
  if (!wv) return;

  try {
    const textLength = await wv.executeJavaScript(`(document.body ? document.body.innerText.length : 0)`).catch(() => 0);
    const estTokens = Math.ceil(textLength / 4);
    const maxLimit = CONTEXT_LIMITS[acc.service] || 128000;
    const pct = ((estTokens / maxLimit) * 100).toFixed(1);
    const svc = SERVICES[acc.service] || SERVICES.custom;

    let color = '#60a5fa';
    if (estTokens > maxLimit * 0.75) color = '#ef4444';
    else if (estTokens > maxLimit * 0.4) color = '#f59e0b';

    tokenMonitorBadge.style.borderColor = color + '55';
    tokenMonitorBadge.style.color = color;
    const txt = `${acc.service === 'claude' ? '⚡' : '📊'} ${svc.label}: ~${estTokens.toLocaleString()} tok (${pct}%)`;
    const tokenMonitorText = document.getElementById('token-monitor-text');
    if (tokenMonitorText) tokenMonitorText.textContent = txt;
    else tokenMonitorBadge.textContent = txt;
  } catch (e) {
    // Non-blocking
  }
}

// Top Ribbon Fast Handoff
function populateQuickTransferTargetSelect() {
  const sel = document.getElementById('quick-transfer-target-select');
  if (!sel) return;
  const currentVal = sel.value;
  sel.innerHTML = '';

  const candidates = accounts.filter(a => a.id !== activeId);
  if (candidates.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No other tabs';
    sel.appendChild(opt);
    return;
  }

  candidates.forEach(a => {
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.label} (${(SERVICES[a.service] || SERVICES.custom).label})`;
    sel.appendChild(opt);
  });

  if (candidates.some(c => c.id === currentVal)) {
    sel.value = currentVal;
  }
}

async function executeInstantHandoff() {
  const sourceAcc = activeAccount();
  if (!sourceAcc) return;
  const targetId = document.getElementById('quick-transfer-target-select')?.value;
  if (!targetId || targetId === sourceAcc.id) {
    showToast('⚠️ Select a target session to handoff context');
    return;
  }

  const sourceWv = getWebview(sourceAcc.id);
  const targetWv = getWebview(targetId);
  const targetAcc = accounts.find(a => a.id === targetId);
  if (!sourceWv || !targetWv || !targetAcc) return;

  const goBtn = document.getElementById('quick-transfer-go-btn');
  if (goBtn) {
    goBtn.textContent = '⚡ Handoff…';
    goBtn.disabled = true;
  }

  try {
    const messages = await sourceWv.executeJavaScript(buildFastChatExtractionScript()).catch(() => []);
    let goal = 'Continue work seamlessly from active conversation context.';
    let contextBody = '';

    if (Array.isArray(messages) && messages.length > 0) {
      const userMsgs = messages.filter(m => m.role === 'You');
      if (userMsgs.length > 0) {
        goal = userMsgs[userMsgs.length - 1].text.slice(0, 300);
      }
      contextBody = messages.slice(-6).map(m => `[${m.role}]:\n${m.text}`).join('\n\n');
    } else {
      const raw = await sourceWv.executeJavaScript(`document.body ? document.body.innerText.slice(-2500) : ''`).catch(() => '');
      contextBody = raw.trim();
    }

    const cookedPrompt = `📋 **Context Transfer from ${sourceAcc.label} (${(SERVICES[sourceAcc.service] || SERVICES.custom).label})**\n\n` +
      `**Objective / Goal:**\n${goal}\n\n` +
      `**Recent Context:**\n${contextBody}\n\n` +
      `---\nPlease continue seamlessly based on the context above.`;

    const cap = {
      id: 'cap_' + uid(),
      title: `${sourceAcc.label} ➔ ${targetAcc.label} Handoff`,
      goal: goal,
      constraints: '',
      context: contextBody,
      tags: ['handoff', sourceAcc.service],
      sourceService: sourceAcc.service,
      sourceLabel: sourceAcc.label,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    capsules.unshift(cap);
    persistCapsules();
    renderCapsuleCards();
    updateCapsuleBadge();

    switchTo(targetId);
    setTimeout(() => {
      injectText(targetWv, cookedPrompt, false);
      showToast(`✓ Context handed off to "${targetAcc.label}" in 0.1s!`);
    }, 150);
  } catch (err) {
    showToast('Failed to handoff context: ' + err.message);
  } finally {
    if (goBtn) {
      goBtn.textContent = '⚡ Handoff';
      goBtn.disabled = false;
    }
  }
}

// Modal Details Rendering
const usageModalBackdrop = document.getElementById('usage-monitor-modal-backdrop');
const usageModalCloseBtn = document.getElementById('usage-modal-close-btn');
const usageModalRefreshBtn = document.getElementById('usage-modal-refresh-btn');
const usageModalBody = document.getElementById('usage-modal-body');
const usageModalTitle = document.getElementById('usage-modal-title');
const usageModalSubtitle = document.getElementById('usage-modal-subtitle');
const usageModalIcon = document.getElementById('usage-modal-icon');

function openUsageMonitorModal() {
  const acc = activeAccount();
  if (!acc || !usageModalBackdrop) return;
  const svc = SERVICES[acc.service] || SERVICES.custom;
  const payload = tabUsageMap.get(acc.id);

  if (usageModalTitle) usageModalTitle.textContent = `${svc.label} Usage & Rate Limits`;
  if (usageModalSubtitle) usageModalSubtitle.textContent = `Session: "${acc.label}" • Live Telemetry`;
  if (usageModalIcon) {
    usageModalIcon.textContent = acc.service === 'claude' ? '⚡' : (acc.service === 'gemini' ? '✦' : (acc.service === 'chatgpt' ? '✺' : '📊'));
    usageModalIcon.style.color = svc.color || '#60a5fa';
  }

  renderUsageModalContent(acc, payload);
  usageModalBackdrop.classList.remove('hidden');
}

function closeUsageMonitorModal() {
  if (usageModalBackdrop) usageModalBackdrop.classList.add('hidden');
}

function renderUsageModalContent(acc, payload) {
  if (!usageModalBody) return;
  const svc = SERVICES[acc.service] || SERVICES.custom;

  const limitAlertHtml = payload && payload.limitReached ? `
    <div class="usage-metric-card" style="border-color: #ef4444; background: rgba(239, 68, 68, 0.12); margin-bottom: 12px; box-shadow: 0 0 14px rgba(239, 68, 68, 0.25);">
      <div class="usage-row-flex">
        <span class="usage-card-label" style="color: #fca5a5; font-weight: 700;">⛔ Rate Limit Active</span>
        <span class="usage-card-val" style="color: #fef08a; font-size: 13px;">Resets in: ${payload.limitResetMs ? formatCountdown(payload.limitResetMs) : 'Pending'}</span>
      </div>
      <div class="usage-hint-row" style="margin-top: 5px;">
        <span>Auto-continue status: <strong style="color: #86efac;">${payload.autoContinueArmed ? '✓ ARMED (Will auto-send on reset)' : 'Disabled'}</strong></span>
        <span>${payload.limitReason || 'Message limit reached'}</span>
      </div>
    </div>
  ` : '';

  if (acc.service === 'claude' && payload && payload.sessionPct !== null) {
    const pct = payload.sessionPct;
    const color = getProgressColor(pct);
    const resetStr = payload.sessionResetMs ? `${formatCountdown(payload.sessionResetMs)} (${formatClockTime(payload.sessionResetMs)})` : 'Normal (Rolling)';
    
    usageModalBody.innerHTML = `
      ${limitAlertHtml}
      <div class="usage-metric-card highlight">
        <div class="usage-row-flex">
          <span class="usage-card-label">⚡ 5-Hour Rolling Limit</span>
          <span class="usage-card-val" style="color: ${color};">${pct}%</span>
        </div>
        <div class="usage-progress-track">
          <div class="usage-progress-bar" style="width: ${Math.min(100, pct)}%; background: ${color};"></div>
        </div>
        <div class="usage-hint-row">
          <span>~${payload.msgsRemaining !== null ? payload.msgsRemaining : '--'} messages remaining</span>
          <span>Resets in: ${resetStr}</span>
        </div>
      </div>

      <div class="usage-metric-card">
        <div class="usage-row-flex">
          <span class="usage-card-label">📅 7-Day Weekly Limit</span>
          <span class="usage-card-val">${payload.weeklyPct ?? '--'}%</span>
        </div>
        <div class="usage-progress-track">
          <div class="usage-progress-bar" style="width: ${Math.min(100, payload.weeklyPct || 0)}%; background: ${getProgressColor(payload.weeklyPct || 0)};"></div>
        </div>
        <div class="usage-hint-row">
          <span>Weekly cap across all models</span>
          <span>Resets in: ${payload.weeklyResetMs ? formatCountdown(payload.weeklyResetMs) : 'Weekly cycle'}</span>
        </div>
      </div>

      ${payload.sonnetWeeklyPct !== null ? `
      <div class="usage-metric-card">
        <div class="usage-row-flex">
          <span class="usage-card-label">🤖 Sonnet Weekly Quota</span>
          <span class="usage-card-val">${payload.sonnetWeeklyPct}%</span>
        </div>
        <div class="usage-progress-track">
          <div class="usage-progress-bar" style="width: ${Math.min(100, payload.sonnetWeeklyPct)}%; background: ${getProgressColor(payload.sonnetWeeklyPct)};"></div>
        </div>
      </div>
      ` : ''}

      ${payload.extraUsage ? `
      <div class="usage-metric-card">
        <div class="usage-row-flex">
          <span class="usage-card-label">💳 Extra Usage / Spend</span>
          <span class="usage-card-val">$${payload.extraUsage.used} / $${payload.extraUsage.limit}</span>
        </div>
      </div>
      ` : ''}

      <div class="usage-metric-card">
        <div class="usage-row-flex">
          <span class="usage-card-label">Chat Context Length</span>
          <span class="usage-card-val">~${(payload.contextTokens || 0).toLocaleString()} tokens</span>
        </div>
        <div class="usage-hint-row">
          <span>Model: <strong>${payload.model}</strong></span>
          <span>Context window: 200,000 tokens</span>
        </div>
      </div>
    `;
  } else if (acc.service === 'gemini') {
    const tokens = payload?.contextTokens || 0;
    const limit = payload?.contextLimit || 1000000;
    const pct = ((tokens / limit) * 100).toFixed(1);
    const color = pct >= 75 ? '#ef4444' : '#4e8ff7';

    usageModalBody.innerHTML = `
      ${limitAlertHtml}
      <div class="usage-metric-card highlight" style="border-color: rgba(78, 143, 247, 0.3); background: rgba(78, 143, 247, 0.04);">
        <div class="usage-row-flex">
          <span class="usage-card-label">✦ Context Window Utilization</span>
          <span class="usage-card-val" style="color: ${color};">${pct}%</span>
        </div>
        <div class="usage-progress-track">
          <div class="usage-progress-bar" style="width: ${Math.min(100, pct)}%; background: ${color};"></div>
        </div>
        <div class="usage-hint-row">
          <span>~${tokens.toLocaleString()} / ${(limit / 1000).toFixed(0)}k max tokens</span>
          <span>${payload?.turnCount || 0} conversation turns</span>
        </div>
      </div>

      <div class="usage-metric-card">
        <div class="usage-row-flex">
          <span class="usage-card-label">Detected Model</span>
          <span class="usage-card-val">${payload?.model || 'Gemini 2.0 Flash'}</span>
        </div>
        <div class="usage-hint-row">
          <span>Window size: ${(limit / 1000000).toFixed(1)}M tokens</span>
          <span>Pacing: ${payload?.pacingMsgsPer10m || 0} prompts / 10 min</span>
        </div>
      </div>
    `;
  } else if (acc.service === 'chatgpt') {
    const tokens = payload?.contextTokens || 0;
    const limit = 128000;
    const pct = ((tokens / limit) * 100).toFixed(1);
    const color = pct >= 75 ? '#ef4444' : '#10a37f';

    usageModalBody.innerHTML = `
      ${limitAlertHtml}
      <div class="usage-metric-card highlight" style="border-color: rgba(16, 163, 127, 0.3); background: rgba(16, 163, 127, 0.04);">
        <div class="usage-row-flex">
          <span class="usage-card-label">✺ Window Utilization (128k)</span>
          <span class="usage-card-val" style="color: ${color};">${pct}%</span>
        </div>
        <div class="usage-progress-track">
          <div class="usage-progress-bar" style="width: ${Math.min(100, pct)}%; background: ${color};"></div>
        </div>
        <div class="usage-hint-row">
          <span>~${tokens.toLocaleString()} / 128,000 tokens</span>
          <span>${payload?.turnCount || 0} user turns</span>
        </div>
      </div>

      <div class="usage-metric-card">
        <div class="usage-row-flex">
          <span class="usage-card-label">Active Model</span>
          <span class="usage-card-val">${payload?.model || 'GPT-4o'}</span>
        </div>
        <div class="usage-hint-row">
          <span>Standard session limit</span>
          <span>Pacing: ${payload?.pacingMsgsPer10m || 0} prompts / 10 min</span>
        </div>
      </div>
    `;
  } else {
    const tokens = payload?.contextTokens || 0;
    const limit = CONTEXT_LIMITS[acc.service] || 64000;
    const pct = ((tokens / limit) * 100).toFixed(1);

    usageModalBody.innerHTML = `
      ${limitAlertHtml}
      <div class="usage-metric-card">
        <div class="usage-row-flex">
          <span class="usage-card-label">📊 Session Context</span>
          <span class="usage-card-val">${pct}%</span>
        </div>
        <div class="usage-progress-track">
          <div class="usage-progress-bar" style="width: ${Math.min(100, pct)}%; background: ${svc.color || '#60a5fa'};"></div>
        </div>
        <div class="usage-hint-row">
          <span>~${tokens.toLocaleString()} / ${(limit / 1000).toFixed(0)}k limit</span>
          <span>${payload?.turnCount || 0} turns</span>
        </div>
      </div>
    `;
  }
}

function initTokenMonitor() {
  if (tokenMonitorBadge) {
    tokenMonitorBadge.addEventListener('click', openUsageMonitorModal);
  }
  if (usageModalCloseBtn) usageModalCloseBtn.addEventListener('click', closeUsageMonitorModal);
  if (usageModalBackdrop) {
    usageModalBackdrop.addEventListener('click', (e) => {
      if (e.target === usageModalBackdrop) closeUsageMonitorModal();
    });
  }
  if (usageModalRefreshBtn) {
    usageModalRefreshBtn.addEventListener('click', async () => {
      const acc = activeAccount();
      if (!acc) return;
      const wv = getWebview(acc.id);
      if (wv) {
        usageModalRefreshBtn.textContent = '⟳…';
        await wv.executeJavaScript(`window.__AI_USAGE_MONITOR__ && window.__AI_USAGE_MONITOR__.refresh()`).catch(() => null);
        setTimeout(() => {
          usageModalRefreshBtn.textContent = '⟳';
          const fresh = tabUsageMap.get(acc.id);
          renderUsageModalContent(acc, fresh);
        }, 1200);
      }
    });
  }

  // Top Ribbon Handoff setup
  const handoffBtn = document.getElementById('quick-transfer-go-btn');
  if (handoffBtn) {
    handoffBtn.addEventListener('click', executeInstantHandoff);
  }

  setInterval(updateLiveTokenMonitor, 8000);
  setTimeout(updateLiveTokenMonitor, 1000);
}

// ================= Capsule Hub State & Init =================
async function initCapsuleHub() {
  try {
    capsules = await window.hub.getCapsules();
  } catch (e) {
    capsules = [];
  }
  updateCapsuleBadge();
  populateCapsuleDropdowns();
  renderCapsuleTags();
  renderCapsuleCards();
}

function updateCapsuleBadge() {
  if (capsuleBadgeCount) {
    capsuleBadgeCount.textContent = capsules.length;
  }
}

function persistCapsules() {
  updateCapsuleBadge();
  return window.hub.saveCapsules(capsules);
}

function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.trim().length / 4);
}

function updateCapsuleModalStats() {
  const allText = (capsuleTitleInput?.value || '') + ' ' +
                  (capsuleGoalInput?.value || '') + ' ' +
                  (capsuleConstraintsInput?.value || '') + ' ' +
                  (capsuleContextInput?.value || '');
  const chars = allText.length;
  const tokens = estimateTokens(allText);
  if (capsuleModalTokens) capsuleModalTokens.textContent = `Estimated tokens: ~${tokens}`;
  if (capsuleModalChars) capsuleModalChars.textContent = `${chars} characters`;
}

[capsuleTitleInput, capsuleGoalInput, capsuleConstraintsInput, capsuleContextInput].forEach(el => {
  if (el) el.addEventListener('input', updateCapsuleModalStats);
});

function toggleCapsuleDrawer(forceOpen) {
  if (!capsuleDrawer) return;
  const shouldOpen = forceOpen !== undefined ? forceOpen : capsuleDrawer.classList.contains('hidden');
  if (shouldOpen) {
    capsuleDrawer.classList.remove('hidden');
    if (capsuleHubBtn) capsuleHubBtn.classList.add('active');
    populateCapsuleDropdowns();
  } else {
    capsuleDrawer.classList.add('hidden');
    if (capsuleHubBtn) capsuleHubBtn.classList.remove('active');
  }
}

if (capsuleHubBtn) capsuleHubBtn.addEventListener('click', () => toggleCapsuleDrawer());
if (closeCapsuleDrawerBtn) closeCapsuleDrawerBtn.addEventListener('click', () => toggleCapsuleDrawer(false));

// ================= Dropdowns Population =================
function populateCapsuleDropdowns() {
  const activeAcc = activeAccount();

  // 1. Source Account Select (Modal)
  if (capsuleSourceAccountSelect) {
    const prev = capsuleSourceAccountSelect.value;
    capsuleSourceAccountSelect.innerHTML = '';

    const optActive = document.createElement('option');
    optActive.value = 'active';
    optActive.textContent = `🎯 Active Tab (${activeAcc ? activeAcc.label : 'None'})`;
    capsuleSourceAccountSelect.appendChild(optActive);

    accounts.forEach((acc, i) => {
      const opt = document.createElement('option');
      opt.value = acc.id;
      const svc = SERVICES[acc.service] || SERVICES.custom;
      opt.textContent = `#${i + 1} · ${acc.label} (${svc.label})`;
      capsuleSourceAccountSelect.appendChild(opt);
    });

    const optManual = document.createElement('option');
    optManual.value = 'manual';
    optManual.textContent = '✏️ Manual Entry / None';
    capsuleSourceAccountSelect.appendChild(optManual);

    if (prev && Array.from(capsuleSourceAccountSelect.options).some(o => o.value === prev)) {
      capsuleSourceAccountSelect.value = prev;
    }
  }

  // 2. Modal Target Transfer Select
  if (capsuleModalTargetSelect) {
    const prev = capsuleModalTargetSelect.value;
    capsuleModalTargetSelect.innerHTML = '';

    const optActive = document.createElement('option');
    optActive.value = 'active';
    optActive.textContent = '🎯 Active Tab';
    capsuleModalTargetSelect.appendChild(optActive);

    const optSplit = document.createElement('option');
    optSplit.value = 'split';
    optSplit.textContent = '⊞ All Split Tabs';
    capsuleModalTargetSelect.appendChild(optSplit);

    accounts.forEach((acc, i) => {
      const opt = document.createElement('option');
      opt.value = acc.id;
      const svc = SERVICES[acc.service] || SERVICES.custom;
      opt.textContent = `#${i + 1} · ${acc.label} (${svc.label})`;
      capsuleModalTargetSelect.appendChild(opt);
    });

    if (prev && Array.from(capsuleModalTargetSelect.options).some(o => o.value === prev)) {
      capsuleModalTargetSelect.value = prev;
    }
  }

  // 3. Quick Capture Source Select (Drawer)
  if (drawerCaptureSourceSelect) {
    const prev = drawerCaptureSourceSelect.value;
    drawerCaptureSourceSelect.innerHTML = '';

    const optActive = document.createElement('option');
    optActive.value = 'active';
    optActive.textContent = 'Active Tab';
    drawerCaptureSourceSelect.appendChild(optActive);

    accounts.forEach((acc, i) => {
      const opt = document.createElement('option');
      opt.value = acc.id;
      opt.textContent = `#${i + 1} · ${acc.label}`;
      drawerCaptureSourceSelect.appendChild(opt);
    });

    if (prev && Array.from(drawerCaptureSourceSelect.options).some(o => o.value === prev)) {
      drawerCaptureSourceSelect.value = prev;
    }
  }

  // 4. Quick Drop-in Target Select (Drawer Header)
  if (drawerQuickTargetSelect) {
    const prev = drawerQuickTargetSelect.value;
    drawerQuickTargetSelect.innerHTML = '';

    const optSplit = document.createElement('option');
    optSplit.value = 'split';
    optSplit.textContent = '⊞ All Split Tabs';
    drawerQuickTargetSelect.appendChild(optSplit);

    accounts.forEach((acc, i) => {
      const opt = document.createElement('option');
      opt.value = acc.id;
      const svc = SERVICES[acc.service] || SERVICES.custom;
      opt.textContent = `${acc.label} (${svc.label})`;
      drawerQuickTargetSelect.appendChild(opt);
    });

    if (prev && Array.from(drawerQuickTargetSelect.options).some(o => o.value === prev)) {
      drawerQuickTargetSelect.value = prev;
    } else if (accounts.length > 1) {
      // Pick second account if available (great for cross-model transfer)
      drawerQuickTargetSelect.value = accounts[1].id;
    }
  }
}

// ================= 1-Click Instant Zero-Friction Capture (Tilantra-style) =================
// Captures in milliseconds in the background without opening heavy blocking modal dialogs
async function quickCaptureActiveTab(sourceAccId = null) {
  let acc = sourceAccId && sourceAccId !== 'active' ? accounts.find(a => a.id === sourceAccId) : activeAccount();
  if (!acc && accounts.length > 0) acc = accounts[0];
  if (!acc) {
    showToast('⚠️ No chat session available to capture.');
    return;
  }

  const wv = getWebview(acc.id);
  if (!wv) {
    showToast(`⚠️ Tab "${acc.label}" is not loaded.`);
    return;
  }

  showToast(`⚡ Capturing ${acc.label}…`);

  try {
    const rawText = await wv.executeJavaScript(buildExtractionScript()).catch(() => '');
    const messages = await wv.executeJavaScript(buildFastChatExtractionScript()).catch(() => []);

    let detectedGoal = '';
    let detectedContext = '';
    let suggestedTitle = `${acc.label} Context`;

    if (Array.isArray(messages) && messages.length > 0) {
      const userMessages = messages.filter(m => m.role === 'You');
      if (userMessages.length > 0) {
        const lastUser = userMessages[userMessages.length - 1].text;
        detectedGoal = lastUser.slice(0, 300);
        suggestedTitle = lastUser.slice(0, 50).replace(/[\n\r]+/g, ' ');
      }
      const recent = messages.slice(-6);
      detectedContext = recent.map(m => `[${m.role}]:\n${m.text}`).join('\n\n');
    } else if (rawText && rawText.trim().length > 30) {
      detectedContext = rawText.trim().slice(-4000);
      detectedGoal = 'Continue previous task from captured session context.';
    }

    if (!detectedGoal && !detectedContext) {
      showToast('⚠️ No conversation text found on this tab yet.');
      return;
    }

    const svc = SERVICES[acc.service] || SERVICES.custom;
    const newCapsule = {
      id: 'cap_' + uid(),
      title: suggestedTitle,
      goal: detectedGoal,
      constraints: '',
      context: detectedContext,
      tags: [acc.service, 'chat'],
      sourceService: acc.service,
      sourceLabel: `${acc.label} (${svc.label})`,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    capsules.unshift(newCapsule);
    await persistCapsules();
    renderCapsuleTags();
    renderCapsuleCards();
    populateCapsuleDropdowns();

    const tok = estimateTokens(newCapsule.goal + ' ' + newCapsule.context);
    showToast(`✓ Capsule Captured: "${newCapsule.title}" (~${tok} tok)`);
  } catch (err) {
    showToast(`❌ Capture error: ${err.message}`);
  }
}

if (quickCaptureBtn) quickCaptureBtn.addEventListener('click', () => quickCaptureActiveTab());
if (drawerQuickCaptureBtn) drawerQuickCaptureBtn.addEventListener('click', () => quickCaptureActiveTab());
if (drawerCaptureBtn) {
  drawerCaptureBtn.addEventListener('click', () => {
    const src = drawerCaptureSourceSelect ? drawerCaptureSourceSelect.value : 'active';
    quickCaptureActiveTab(src);
  });
}

// 1-Click Drop-in Transfer from Drawer Header
if (drawerQuickTransferBtn) {
  drawerQuickTransferBtn.addEventListener('click', async () => {
    if (capsules.length === 0) {
      showToast('⚠️ No capsules saved yet to drop-in.');
      return;
    }
    const latestCapsule = capsules[0];
    const target = drawerQuickTargetSelect ? drawerQuickTargetSelect.value : 'active';
    const success = await transferCapsule(latestCapsule, target);
    if (success) {
      showToast(`⚡ Dropped "${latestCapsule.title}" into destination tab!`);
    }
  });
}

// ================= Prompt Formatting & "Cook Prompt" (Tilantra-Style) =================
function formatCapsulePrompt(c, cooked = false) {
  let parts = [];
  if (cooked) {
    parts.push(`### 🎯 CONTEXT CAPSULE: ${c.title || 'Task Instructions'}`);
    if (c.goal) parts.push(`**Goal & Objective:**\n${c.goal.trim()}`);
    if (c.constraints) parts.push(`**Constraints & Rules:**\n${c.constraints.trim()}`);
    if (c.context) parts.push(`**Active Decisions & Background Context:**\n${c.context.trim()}`);
    parts.push(`---\n*Context seamlessly transferred via Capsule Hub. Please acknowledge the goal and resume immediately from this state.*`);
  } else {
    parts.push(`[CONTEXT CAPSULE: ${c.title || 'Task Instructions'}]`);
    if (c.goal) parts.push(`🎯 GOAL:\n${c.goal.trim()}`);
    if (c.constraints) parts.push(`⚠️ CONSTRAINTS & GUIDELINES:\n${c.constraints.trim()}`);
    if (c.context) parts.push(`📌 BACKGROUND CONTEXT & MEMORY:\n${c.context.trim()}`);
    parts.push(`---\nPlease adopt the goal, adhere strictly to all constraints, and apply the background context above.`);
  }
  return parts.join('\n\n');
}

// ================= Context Transfer Execution =================
async function transferCapsule(capsule, targetValue = 'active', cooked = false) {
  if (!capsule) return false;
  const prompt = formatCapsulePrompt(capsule, cooked);

  if (targetValue === 'split') {
    const targets = accounts.filter(a => a.pinnedSplit);
    const pool = targets.length > 0 ? targets : accounts.slice(0, 4);
    let count = 0;
    for (const acc of pool) {
      const wv = getWebview(acc.id);
      if (wv) {
        const res = await injectText(wv, prompt, false);
        if (res) count++;
      }
    }
    return count > 0;
  }

  let targetAccId = targetValue === 'active' ? activeId : targetValue;
  if (!targetAccId && accounts.length > 0) targetAccId = accounts[0].id;

  const targetWv = getWebview(targetAccId);
  if (!targetWv) {
    alert('Target chat session not found or webview is not loaded.');
    return false;
  }

  const result = await injectText(targetWv, prompt, false);
  if (!result) {
    alert("Couldn't find the message box in the target tab. Wait for it to finish loading and try again.");
    return false;
  }

  // Smoothly switch to target tab
  switchTo(targetAccId);
  return true;
}

// ================= Card Rendering with Drag-and-Drop & Dropdown =================
function renderCapsuleTags() {
  if (!capsuleTagFilters) return;
  const tagSet = new Set();
  capsules.forEach(c => {
    if (Array.isArray(c.tags)) {
      c.tags.forEach(t => t && tagSet.add(t.trim()));
    }
  });

  const sortedTags = Array.from(tagSet).sort();
  capsuleTagFilters.innerHTML = '';

  const allPill = document.createElement('button');
  allPill.className = 'capsule-tag-pill' + (activeCapsuleTag === 'all' ? ' active' : '');
  allPill.dataset.tag = 'all';
  allPill.textContent = `All (${capsules.length})`;
  allPill.addEventListener('click', () => {
    activeCapsuleTag = 'all';
    renderCapsuleTags();
    renderCapsuleCards();
  });
  capsuleTagFilters.appendChild(allPill);

  sortedTags.forEach(tag => {
    const pill = document.createElement('button');
    pill.className = 'capsule-tag-pill' + (activeCapsuleTag === tag ? ' active' : '');
    pill.dataset.tag = tag;
    const count = capsules.filter(c => Array.isArray(c.tags) && c.tags.includes(tag)).length;
    pill.textContent = `#${tag} (${count})`;
    pill.addEventListener('click', () => {
      activeCapsuleTag = tag;
      renderCapsuleTags();
      renderCapsuleCards();
    });
    capsuleTagFilters.appendChild(pill);
  });
}

function renderCapsuleCards() {
  if (!capsuleListEl) return;
  capsuleListEl.innerHTML = '';

  const q = capsuleSearchQuery.trim().toLowerCase();
  const filtered = capsules.filter(c => {
    if (activeCapsuleTag !== 'all' && (!Array.isArray(c.tags) || !c.tags.includes(activeCapsuleTag))) {
      return false;
    }
    if (q) {
      const matchTitle = (c.title || '').toLowerCase().includes(q);
      const matchGoal = (c.goal || '').toLowerCase().includes(q);
      const matchContext = (c.context || '').toLowerCase().includes(q);
      const matchConstraints = (c.constraints || '').toLowerCase().includes(q);
      const matchTags = Array.isArray(c.tags) && c.tags.some(t => t.toLowerCase().includes(q));
      if (!matchTitle && !matchGoal && !matchContext && !matchConstraints && !matchTags) {
        return false;
      }
    }
    return true;
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'search-empty';
    empty.style.padding = '24px 12px';
    empty.style.textAlign = 'center';
    empty.style.color = 'var(--text-muted)';
    empty.style.fontSize = '12px';
    empty.innerHTML = `No capsules found.<br><span style="opacity:0.7">Click <strong>⚡ Instant Capture</strong> to save one!</span>`;
    capsuleListEl.appendChild(empty);
    return;
  }

  filtered.forEach(c => {
    const card = document.createElement('div');
    card.className = 'capsule-card';
    card.dataset.id = c.id;

    // Make card draggable (Tilantra-style drag & drop into tabs!)
    card.draggable = true;
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/capsule-id', c.id);
      e.dataTransfer.setData('text/plain', formatCapsulePrompt(c, true));
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
    });

    // Top row
    const topRow = document.createElement('div');
    topRow.className = 'capsule-card-top';

    const titleGroup = document.createElement('div');
    titleGroup.style.display = 'flex';
    titleGroup.style.alignItems = 'center';
    titleGroup.style.gap = '6px';

    const dragHandle = document.createElement('span');
    dragHandle.className = 'capsule-drag-handle';
    dragHandle.innerHTML = '⋮⋮';
    dragHandle.title = 'Drag & drop onto any sidebar tab to transfer context!';

    const titleEl = document.createElement('div');
    titleEl.className = 'capsule-card-title';
    titleEl.textContent = c.title || 'Untitled Capsule';

    titleGroup.appendChild(dragHandle);
    titleGroup.appendChild(titleEl);

    const metaWrap = document.createElement('div');
    metaWrap.className = 'capsule-card-meta';

    if (c.sourceLabel) {
      const srcChip = document.createElement('span');
      srcChip.className = 'capsule-source-chip';
      srcChip.textContent = c.sourceLabel;
      metaWrap.appendChild(srcChip);
    }

    const totalText = (c.title || '') + ' ' + (c.goal || '') + ' ' + (c.constraints || '') + ' ' + (c.context || '');
    const tokens = estimateTokens(totalText);
    const tokenChip = document.createElement('span');
    tokenChip.className = 'capsule-token-chip';
    tokenChip.textContent = `~${tokens} tok`;
    metaWrap.appendChild(tokenChip);

    topRow.appendChild(titleGroup);
    topRow.appendChild(metaWrap);
    card.appendChild(topRow);

    // Goal section
    if (c.goal) {
      const goalBlock = document.createElement('div');
      goalBlock.className = 'capsule-section-block goal-block';
      const label = document.createElement('div');
      label.className = 'capsule-section-label';
      label.innerHTML = '<span>🎯</span> GOAL';
      const body = document.createElement('div');
      body.textContent = c.goal;
      goalBlock.appendChild(label);
      goalBlock.appendChild(body);
      card.appendChild(goalBlock);
    }

    // Constraints section
    if (c.constraints) {
      const constrBlock = document.createElement('div');
      constrBlock.className = 'capsule-section-block constraints-block';
      const label = document.createElement('div');
      label.className = 'capsule-section-label';
      label.innerHTML = '<span>⚠️</span> CONSTRAINTS';
      const body = document.createElement('div');
      body.textContent = c.constraints;
      constrBlock.appendChild(label);
      constrBlock.appendChild(body);
      card.appendChild(constrBlock);
    }

    // Context section (collapsible)
    if (c.context) {
      const ctxBlock = document.createElement('div');
      ctxBlock.className = 'capsule-section-block context-block';
      const label = document.createElement('div');
      label.className = 'capsule-section-label';
      label.style.cursor = 'pointer';
      label.innerHTML = '<span>📌</span> CONTEXT <span style="font-size:9px; opacity:0.7; margin-left:auto;">(toggle)</span>';
      
      const body = document.createElement('div');
      body.style.whiteSpace = 'pre-wrap';
      body.style.maxHeight = '70px';
      body.style.overflow = 'hidden';
      body.style.textOverflow = 'ellipsis';
      body.textContent = c.context;

      let expanded = false;
      label.addEventListener('click', () => {
        expanded = !expanded;
        body.style.maxHeight = expanded ? 'none' : '70px';
      });

      ctxBlock.appendChild(label);
      ctxBlock.appendChild(body);
      card.appendChild(ctxBlock);
    }

    // Tags
    if (Array.isArray(c.tags) && c.tags.length > 0) {
      const tagsRow = document.createElement('div');
      tagsRow.className = 'capsule-card-tags';
      c.tags.forEach(t => {
        const chip = document.createElement('span');
        chip.className = 'capsule-mini-tag';
        chip.textContent = `#${t}`;
        tagsRow.appendChild(chip);
      });
      card.appendChild(tagsRow);
    }

    // Action Row with Destination Dropdown
    const actionsRow = document.createElement('div');
    actionsRow.className = 'capsule-card-actions';

    const transferRow = document.createElement('div');
    transferRow.className = 'capsule-card-transfer-row';

    const targetSelect = document.createElement('select');
    targetSelect.className = 'capsule-target-select';
    targetSelect.title = 'Select target chat to drop this context into';

    const optActive = document.createElement('option');
    optActive.value = 'active';
    optActive.textContent = '🎯 Active Tab';
    targetSelect.appendChild(optActive);

    const optSplit = document.createElement('option');
    optSplit.value = 'split';
    optSplit.textContent = '⊞ Split Tabs';
    targetSelect.appendChild(optSplit);

    accounts.forEach((acc, i) => {
      const opt = document.createElement('option');
      opt.value = acc.id;
      const svc = SERVICES[acc.service] || SERVICES.custom;
      opt.textContent = `${acc.label} (${svc.label})`;
      targetSelect.appendChild(opt);
    });

    const transferBtn = document.createElement('button');
    transferBtn.className = 'capsule-inject-btn';
    transferBtn.innerHTML = '⚡ Drop-in';
    transferBtn.title = 'Drop this capsule into the selected tab';
    transferBtn.addEventListener('click', async () => {
      const success = await transferCapsule(c, targetSelect.value, true);
      if (success) {
        transferBtn.textContent = '✓ Sent!';
        showToast(`⚡ Transferred "${c.title}" to destination!`);
        setTimeout(() => { transferBtn.innerHTML = '⚡ Drop-in'; }, 1500);
      }
    });

    transferRow.appendChild(targetSelect);
    transferRow.appendChild(transferBtn);

    const rightActions = document.createElement('div');
    rightActions.className = 'capsule-action-right';

    // "Cook Prompt" button (Tilantra-style prompt distillation)
    const cookBtn = document.createElement('button');
    cookBtn.className = 'capsule-cook-btn';
    cookBtn.innerHTML = '✨ Cook';
    cookBtn.title = 'Cook & distill this prompt into high-density brief';
    cookBtn.addEventListener('click', () => {
      const prompt = formatCapsulePrompt(c, true);
      navigator.clipboard.writeText(prompt);
      cookBtn.textContent = '✓ Copied';
      showToast('✨ Cooked prompt copied to clipboard!');
      setTimeout(() => { cookBtn.textContent = '✨ Cook'; }, 1500);
    });

    // Fork / Duplicate capsule
    const forkBtn = document.createElement('button');
    forkBtn.className = 'capsule-action-btn';
    forkBtn.textContent = '⧉';
    forkBtn.title = 'Fork / Duplicate capsule';
    forkBtn.addEventListener('click', () => {
      const forked = {
        ...c,
        id: 'cap_' + uid(),
        title: `${c.title} (Fork)`,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      capsules.unshift(forked);
      persistCapsules();
      renderCapsuleCards();
      showToast(`⧉ Forked "${c.title}"!`);
    });

    const editBtn = document.createElement('button');
    editBtn.className = 'capsule-action-btn';
    editBtn.textContent = '✎';
    editBtn.title = 'Edit capsule';
    editBtn.addEventListener('click', () => openCapsuleModal(c));

    const copyBtn = document.createElement('button');
    copyBtn.className = 'capsule-action-btn';
    copyBtn.textContent = '📋';
    copyBtn.title = 'Copy prompt to clipboard';
    copyBtn.addEventListener('click', () => {
      const prompt = formatCapsulePrompt(c, false);
      navigator.clipboard.writeText(prompt);
      copyBtn.textContent = '✓';
      showToast('📋 Copied capsule prompt to clipboard!');
      setTimeout(() => { copyBtn.textContent = '📋'; }, 1200);
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'capsule-action-btn delete-btn';
    delBtn.textContent = '🗑';
    delBtn.title = 'Delete capsule';
    delBtn.addEventListener('click', () => {
      if (confirm(`Delete capsule "${c.title}"?`)) {
        capsules = capsules.filter(item => item.id !== c.id);
        persistCapsules();
        renderCapsuleTags();
        renderCapsuleCards();
        showToast('🗑 Capsule deleted.');
      }
    });

    actionsRow.appendChild(transferRow);
    rightActions.appendChild(cookBtn);
    rightActions.appendChild(forkBtn);
    rightActions.appendChild(editBtn);
    rightActions.appendChild(copyBtn);
    rightActions.appendChild(delBtn);
    actionsRow.appendChild(rightActions);

    card.appendChild(actionsRow);
    capsuleListEl.appendChild(card);
  });
}

// Search
if (capsuleSearchInput) {
  capsuleSearchInput.addEventListener('input', (e) => {
    capsuleSearchQuery = e.target.value;
    renderCapsuleCards();
  });
}

// ================= Optional Modal Editor (When User Explicitly Wants to Edit) =================
function openCapsuleModal(capsule = null, sourceAccId = null) {
  populateCapsuleDropdowns();
  editingCapsuleId = capsule ? capsule.id : null;

  if (capsule) {
    if (capsuleModalTitle) capsuleModalTitle.textContent = 'Edit Context Capsule';
    if (capsuleTitleInput) capsuleTitleInput.value = capsule.title || '';
    if (capsuleTagsInput) capsuleTagsInput.value = (capsule.tags || []).join(', ');
    if (capsuleSourceInput) capsuleSourceInput.value = capsule.sourceLabel || '';
    if (capsuleGoalInput) capsuleGoalInput.value = capsule.goal || '';
    if (capsuleConstraintsInput) capsuleConstraintsInput.value = capsule.constraints || '';
    if (capsuleContextInput) capsuleContextInput.value = capsule.context || '';
    if (capsuleSourceAccountSelect) capsuleSourceAccountSelect.value = 'manual';
    if (capsuleMessageTurnSelect) {
      capsuleMessageTurnSelect.innerHTML = '<option value="all">Saved Capsule Data</option>';
    }
  } else {
    if (capsuleModalTitle) capsuleModalTitle.textContent = 'Create Context Capsule';
    if (capsuleTitleInput) capsuleTitleInput.value = '';
    if (capsuleTagsInput) capsuleTagsInput.value = '';
    if (capsuleGoalInput) capsuleGoalInput.value = '';
    if (capsuleConstraintsInput) capsuleConstraintsInput.value = '';
    if (capsuleContextInput) capsuleContextInput.value = '';

    const defaultSource = sourceAccId || drawerCaptureSourceSelect?.value || 'active';
    if (capsuleSourceAccountSelect) capsuleSourceAccountSelect.value = defaultSource;
    pullContextFromSelectedAccount(defaultSource);
  }

  updateCapsuleModalStats();
  if (capsuleModalBackdrop) capsuleModalBackdrop.classList.remove('hidden');
  if (capsuleTitleInput) capsuleTitleInput.focus();
}

function closeCapsuleModal() {
  if (capsuleModalBackdrop) capsuleModalBackdrop.classList.add('hidden');
  editingCapsuleId = null;
  currentExtractedMessages = [];
}

if (capsuleModalCancel) capsuleModalCancel.addEventListener('click', closeCapsuleModal);
if (capsuleModalCloseIcon) capsuleModalCloseIcon.addEventListener('click', closeCapsuleModal);
if (newCapsuleBtn) newCapsuleBtn.addEventListener('click', () => openCapsuleModal());

// Modal Context Pulling
async function pullContextFromSelectedAccount(targetAccId = null, scope = null) {
  const chosenId = targetAccId || capsuleSourceAccountSelect?.value || 'active';
  if (chosenId === 'manual') {
    if (capsuleMessageTurnSelect) {
      capsuleMessageTurnSelect.innerHTML = '<option value="all">Manual Mode (No turns)</option>';
    }
    return;
  }

  let acc = chosenId === 'active' ? activeAccount() : accounts.find(a => a.id === chosenId);
  if (!acc && accounts.length > 0) acc = accounts[0];
  if (!acc) return;

  const wv = getWebview(acc.id);
  if (!wv) return;

  const fetchBtn = capsuleFetchContextBtn;
  const originalBtnText = fetchBtn ? fetchBtn.textContent : '';
  if (fetchBtn) {
    fetchBtn.textContent = '⟳ Reading…';
    fetchBtn.disabled = true;
  }

  const currentScope = scope || capsuleContextScopeSelect?.value || 'recent';

  try {
    const rawText = await wv.executeJavaScript(buildExtractionScript()).catch(() => '');
    const messages = await wv.executeJavaScript(buildFastChatExtractionScript()).catch(() => []);
    currentExtractedMessages = Array.isArray(messages) ? messages : [];

    let detectedGoal = '';
    let detectedContext = '';
    let suggestedTitle = `${acc.label} Context`;

    if (currentExtractedMessages.length > 0) {
      const userMessages = currentExtractedMessages.filter(m => m.role === 'You');
      if (userMessages.length > 0) {
        const lastUser = userMessages[userMessages.length - 1].text;
        detectedGoal = lastUser.slice(0, 300);
        suggestedTitle = lastUser.slice(0, 50).replace(/[\n\r]+/g, ' ');
      }

      let selectedSubset = currentExtractedMessages;
      if (currentScope === 'recent') selectedSubset = currentExtractedMessages.slice(-6);
      else if (currentScope === 'last-turn') selectedSubset = currentExtractedMessages.slice(-2);
      else if (currentScope === 'user-goal') selectedSubset = userMessages.slice(-1);

      detectedContext = selectedSubset.map(m => `[${m.role}]:\n${m.text}`).join('\n\n');
    } else if (rawText && rawText.trim().length > 30) {
      detectedContext = rawText.trim().slice(-4000);
      detectedGoal = 'Continue previous task from captured session context.';
    }

    if (capsuleMessageTurnSelect) {
      capsuleMessageTurnSelect.innerHTML = '';
      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = `All Turns (${currentExtractedMessages.length} messages found)`;
      capsuleMessageTurnSelect.appendChild(allOpt);

      currentExtractedMessages.forEach((m, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        const snippet = (m.text || '').replace(/\s+/g, ' ').slice(0, 42);
        opt.textContent = `Turn ${idx + 1} [${m.role}]: ${snippet}…`;
        capsuleMessageTurnSelect.appendChild(opt);
      });
    }

    if (capsuleTitleInput && (!capsuleTitleInput.value || capsuleTitleInput.value.includes('Context'))) {
      capsuleTitleInput.value = suggestedTitle;
    }
    if (capsuleSourceInput) {
      capsuleSourceInput.value = `${acc.label} (${SERVICES[acc.service]?.label || acc.service})`;
    }
    if (capsuleGoalInput && (!capsuleGoalInput.value || chosenId !== 'active')) {
      capsuleGoalInput.value = detectedGoal;
    }
    if (capsuleContextInput) {
      capsuleContextInput.value = detectedContext;
    }
    if (capsuleTagsInput && !capsuleTagsInput.value) {
      capsuleTagsInput.value = `${acc.service}, chat`;
    }

    updateCapsuleModalStats();

    if (fetchBtn) {
      fetchBtn.textContent = '✓ Updated!';
      fetchBtn.disabled = false;
      setTimeout(() => { fetchBtn.textContent = originalBtnText || '⟳ Pull from Tab'; }, 1500);
    }
  } catch (err) {
    if (fetchBtn) {
      fetchBtn.textContent = originalBtnText || '⟳ Pull from Tab';
      fetchBtn.disabled = false;
    }
  }
}

if (capsuleSourceAccountSelect) {
  capsuleSourceAccountSelect.addEventListener('change', (e) => {
    pullContextFromSelectedAccount(e.target.value, capsuleContextScopeSelect?.value);
  });
}

if (capsuleContextScopeSelect) {
  capsuleContextScopeSelect.addEventListener('change', (e) => {
    pullContextFromSelectedAccount(capsuleSourceAccountSelect?.value, e.target.value);
  });
}

if (capsuleFetchContextBtn) {
  capsuleFetchContextBtn.addEventListener('click', (e) => {
    e.preventDefault();
    pullContextFromSelectedAccount(capsuleSourceAccountSelect?.value, capsuleContextScopeSelect?.value);
  });
}

if (capsuleMessageTurnSelect) {
  capsuleMessageTurnSelect.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val === 'all') {
      pullContextFromSelectedAccount(capsuleSourceAccountSelect?.value, capsuleContextScopeSelect?.value);
    } else {
      const idx = parseInt(val, 10);
      if (currentExtractedMessages[idx]) {
        const msg = currentExtractedMessages[idx];
        if (msg.role === 'You') {
          if (capsuleGoalInput) capsuleGoalInput.value = msg.text;
        } else {
          if (capsuleContextInput) capsuleContextInput.value = `[${msg.role}]:\n${msg.text}`;
        }
        updateCapsuleModalStats();
      }
    }
  });
}

async function saveCapsuleFromModal(andTransfer = false) {
  const title = (capsuleTitleInput?.value || '').trim();
  const goal = (capsuleGoalInput?.value || '').trim();
  const constraints = (capsuleConstraintsInput?.value || '').trim();
  const context = (capsuleContextInput?.value || '').trim();
  const tags = (capsuleTagsInput?.value || '')
    .split(',')
    .map(t => t.trim().replace(/^#/, ''))
    .filter(Boolean);
  const sourceLabel = (capsuleSourceInput?.value || '').trim() || 'Manual';

  if (!title) {
    alert('Please enter a Title for this capsule.');
    if (capsuleTitleInput) capsuleTitleInput.focus();
    return;
  }
  if (!goal && !context) {
    alert('Please enter at least a Goal or Background Context.');
    if (capsuleGoalInput) capsuleGoalInput.focus();
    return;
  }

  let capsule;
  if (editingCapsuleId) {
    capsule = capsules.find(c => c.id === editingCapsuleId);
    if (capsule) {
      capsule.title = title;
      capsule.goal = goal;
      capsule.constraints = constraints;
      capsule.context = context;
      capsule.tags = tags;
      capsule.sourceLabel = sourceLabel;
      capsule.updatedAt = Date.now();
    }
  } else {
    capsule = {
      id: 'cap_' + uid(),
      title,
      goal,
      constraints,
      context,
      tags,
      sourceService: activeAccount()?.service || 'custom',
      sourceLabel,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    capsules.unshift(capsule);
  }

  await persistCapsules();
  renderCapsuleTags();
  renderCapsuleCards();
  closeCapsuleModal();
  toggleCapsuleDrawer(true);
  showToast(`✓ Capsule "${capsule.title}" saved!`);

  if (andTransfer && capsule) {
    const dest = capsuleModalTargetSelect ? capsuleModalTargetSelect.value : 'active';
    await transferCapsule(capsule, dest, true);
  }
}

if (capsuleModalSave) capsuleModalSave.addEventListener('click', () => saveCapsuleFromModal(false));
if (capsuleModalSaveInject) capsuleModalSaveInject.addEventListener('click', () => saveCapsuleFromModal(true));

// Export & Import Capsules
if (exportCapsulesBtn) {
  exportCapsulesBtn.addEventListener('click', async () => {
    const res = await window.hub.exportCapsules(capsules);
    if (res && res.ok) {
      showToast(`Exported ${capsules.length} capsules!`);
    }
  });
}

if (importCapsulesBtn) {
  importCapsulesBtn.addEventListener('click', async () => {
    const res = await window.hub.importCapsules();
    if (!res || !res.ok) {
      if (res && res.error) alert(`Import failed: ${res.error}`);
      return;
    }
    const incoming = res.capsules.filter(c => c && c.title);
    const existingIds = new Set(capsules.map(c => c.id));
    let added = 0;
    incoming.forEach(c => {
      if (!c.id || existingIds.has(c.id)) c.id = 'cap_' + uid();
      capsules.push(c);
      added++;
    });
    await persistCapsules();
    renderCapsuleTags();
    renderCapsuleCards();
    showToast(`✓ Imported ${added} capsules!`);
  });
}

// ================= Hub API Exposure for Command Palette & Hotkey System =================
window.hubAPI = {
  getAccounts: () => accounts,
  getActiveId: () => activeId,
  getActiveAccount: () => activeAccount(),
  getServices: () => SERVICES,
  switchTo: (id) => switchTo(id),
  toggleSplitMode: () => {
    document.getElementById('split-view-btn')?.click();
  },
  toggleBroadcastBar: () => {
    document.getElementById('broadcast-toggle-btn')?.click();
  },
  openCapsuleDrawer: (forceOpen = true) => {
    if (typeof toggleCapsuleDrawer === 'function') {
      toggleCapsuleDrawer(forceOpen);
    } else {
      document.getElementById('capsule-hub-btn')?.click();
    }
  },
  quickCaptureActive: () => {
    if (typeof quickCaptureActiveTab === 'function') {
      quickCaptureActiveTab();
    } else {
      document.getElementById('quick-capture-btn')?.click();
    }
  },
  reloadActiveTab: () => {
    const wv = activeId && getWebview(activeId);
    if (wv) wv.reload();
  },
  hardReloadActiveTab: () => {
    const wv = activeId && getWebview(activeId);
    if (wv) {
      if (typeof wv.reloadIgnoringCache === 'function') {
        wv.reloadIgnoringCache();
      } else {
        wv.reload();
      }
    }
  },
  openDevTools: () => {
    const wv = activeId && getWebview(activeId);
    if (wv) wv.openDevTools();
  },
  toggleDarkMode: () => {
    document.getElementById('dark-btn')?.click();
  },
  togglePinLock: () => {
    document.getElementById('lock-btn')?.click();
  },
  exportChat: () => {
    document.getElementById('export-chat-btn')?.click();
  },
  duplicateSession: () => {
    document.getElementById('duplicate-btn')?.click();
  },
  renameSession: () => {
    document.getElementById('rename-btn')?.click();
  },
  addSession: () => {
    document.getElementById('add-account-btn')?.click();
  },
  clearGoogleCache: () => {
    if (typeof handleClearGoogleBlockCache === 'function') {
      handleClearGoogleBlockCache();
    } else {
      document.getElementById('clean-google-cache-btn')?.click();
    }
  },
  wipeSession: () => {
    document.getElementById('wipe-btn')?.click();
  },
  removeSession: () => {
    document.getElementById('remove-btn')?.click();
  },
  handleChromeLoginAction: () => {
    if (typeof handleChromeLoginAction === 'function') {
      handleChromeLoginAction();
    } else {
      document.getElementById('google-bridge-ribbon-btn')?.click();
    }
  },
  getWebview: (id) => getWebview(id),
  createWebviewFor: (acc) => createWebviewFor(acc),
  renderSidebar: () => renderSidebar(),
  showToast: (msg, dur) => showToast(msg, dur),
  isSplitMode: () => splitMode,
  getTabUsageMap: () => tabUsageMap,
  getUnreadIds: () => unreadIds,
  restoreAccounts: async (restoredAccounts) => {
    accounts.length = 0;
    restoredAccounts.forEach(a => accounts.push(a));
    webviewHostEl.innerHTML = '';
    accounts.forEach(createWebviewFor);
    renderGroupFilter();
    renderSidebar();
    persistAccounts();
    if (accounts.length > 0) {
      switchTo(accounts[0].id);
    } else {
      emptyStateEl.style.display = 'flex';
    }
  }
};

window.switchTo = switchTo;
window.handleChromeLoginAction = handleChromeLoginAction;
window.toggleSplitMode = window.hubAPI.toggleSplitMode;
window.toggleBroadcastBar = window.hubAPI.toggleBroadcastBar;
window.openCapsuleDrawer = window.hubAPI.openCapsuleDrawer;
window.quickCaptureActive = window.hubAPI.quickCaptureActive;

// Expose state accessors for system modules
window.getAccountsList = () => accounts;
window.getActiveId = () => activeId;
window.activeAccount = activeAccount;
window.isSplitMode = () => splitMode;
window.getTabUsageMap = () => tabUsageMap;
window.getUnreadIds = () => unreadIds;
window.getWebview = getWebview;
window.createWebviewFor = createWebviewFor;
window.renderSidebar = renderSidebar;
window.showToast = showToast;

// Smooth horizontal scrolling on mouse wheel for center ribbon
const centerRibbonEl = document.getElementById('stage-center-transfer');
if (centerRibbonEl) {
  centerRibbonEl.addEventListener('wheel', (e) => {
    if (e.deltaY !== 0 && centerRibbonEl.scrollWidth > centerRibbonEl.clientWidth) {
      e.preventDefault();
      centerRibbonEl.scrollLeft += e.deltaY;
    }
  }, { passive: false });
}

init();
