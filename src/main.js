const { app, BrowserWindow, ipcMain, session, Menu, Tray, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const cp = require('child_process');
const WS = require('ws');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let isQuittingInProgress = false;

// Anti-bot & security bypass switches (Google Sign-In, Cloudflare, BotGuard)
// MUST be set before app is ready to prevent "This browser or app may not be secure"
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
app.commandLine.appendSwitch('disable-features', 'WidgetLayering,TrackingProtection3pcd,BlockThirdPartyCookies,CookieDeprecationFacilitator');

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.exit(0);
  return;
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true);
      mainWindow.focus();
      mainWindow.setAlwaysOnTop(false);
      mainWindow.flashFrame(true);
    } else {
      createWindow();
    }
  });
}

const STORE_PATH = path.join(app.getPath('userData'), 'accounts.json');
const STORE_CAPSULES_PATH = path.join(app.getPath('userData'), 'capsules.json');
const ICON_PATH = process.platform === 'win32'
  ? path.join(__dirname, '..', 'assets', 'app-icon.ico')
  : path.join(__dirname, '..', 'assets', 'app-icon.png');
const TRAY_ICON_PATH = path.join(__dirname, '..', 'assets', 'app-icon.png');

function loadAccounts() {
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch (e) {
    return [];
  }
}

function saveAccounts(accounts) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(accounts, null, 2), 'utf-8');
}

// ---- Capsule Hub Data Management ----

const DEFAULT_CAPSULES = [
  {
    id: 'cap_starter_arch',
    title: 'Architecture & Continuity',
    goal: 'Continue implementation of the current task while strictly maintaining existing interfaces, project paradigms, and data flow.',
    constraints: 'Preserve existing function signatures; avoid introducing unnecessary external dependencies; adhere strictly to clean code standards.',
    context: 'Working within a multi-AI session desktop workspace. Modular vanilla JS codebase with local JSON persistence.',
    tags: ['Architecture', 'Continuity'],
    sourceService: 'system',
    sourceLabel: 'MultiAI Hub Preset',
    createdAt: Date.now() - 3600000,
    updatedAt: Date.now() - 3600000
  },
  {
    id: 'cap_starter_review',
    title: 'Critical Code & Security Review',
    goal: 'Conduct an in-depth security, edge-case, and performance audit on the provided code or architecture.',
    constraints: 'Categorize findings by Severity (High / Medium / Low). Provide concrete fix snippets. Be concise and direct without fluff.',
    context: 'Look specifically for input validation, concurrency race conditions, memory leaks, and DOM injection vectors.',
    tags: ['Review', 'Security'],
    sourceService: 'system',
    sourceLabel: 'MultiAI Hub Preset',
    createdAt: Date.now() - 7200000,
    updatedAt: Date.now() - 7200000
  },
  {
    id: 'cap_starter_summary',
    title: 'Executive Synthesis & Action Plan',
    goal: 'Synthesize the ongoing discussion into clear conclusions, key decisions, and an actionable prioritized execution checklist.',
    constraints: 'Max 350 words. Use bulleted lists. Highlight blockers and decisions requiring user input with priority levels (P0/P1).',
    context: 'Distill core conclusions from preceding conversation context and outline tangible next execution steps.',
    tags: ['Summary', 'Action'],
    sourceService: 'system',
    sourceLabel: 'MultiAI Hub Preset',
    createdAt: Date.now() - 10800000,
    updatedAt: Date.now() - 10800000
  }
];

function loadCapsules() {
  try {
    if (!fs.existsSync(STORE_CAPSULES_PATH)) {
      fs.writeFileSync(STORE_CAPSULES_PATH, JSON.stringify(DEFAULT_CAPSULES, null, 2), 'utf-8');
      return DEFAULT_CAPSULES;
    }
    const raw = fs.readFileSync(STORE_CAPSULES_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_CAPSULES;
  } catch (e) {
    return DEFAULT_CAPSULES;
  }
}

function saveCapsules(capsules) {
  fs.writeFileSync(STORE_CAPSULES_PATH, JSON.stringify(capsules, null, 2), 'utf-8');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#14151a',
    title: 'MultiAI Hub',
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  Menu.setApplicationMenu(null);

  mainWindow.on('close', () => {
    isQuitting = true;
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray() {
  if (tray) return;
  try {
    const icon = nativeImage.createFromPath(TRAY_ICON_PATH);
    tray = new Tray(icon.isEmpty() ? icon : icon.resize({ width: 16, height: 16 }));
    tray.setToolTip('MultiAI Hub');
  } catch (err) {
    console.warn('[Tray] Unavailable in this desktop environment:', err.message);
    tray = null;
    return;
  }

  const menu = Menu.buildFromTemplate([
    {
      label: 'Show MultiAI Hub',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
        } else {
          createWindow();
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        if (tray) {
          try { tray.destroy(); } catch (e) {}
          tray = null;
        }
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);

  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
      }
    } else {
      createWindow();
    }
  });
}

// Chrome 131 matches Electron 31-33 / Chromium 131 — keeps UA credible and platform-accurate
const PLATFORM_UA_TOKEN = process.platform === 'linux'
  ? 'X11; Linux x86_64'
  : process.platform === 'darwin'
    ? 'Macintosh; Intel Mac OS X 10_15_7'
    : 'Windows NT 10.0; Win64; x64';
const CH_UA_PLATFORM = process.platform === 'linux'
  ? '"Linux"'
  : process.platform === 'darwin'
    ? '"macOS"'
    : '"Windows"';
const CHROME_USER_AGENT = `Mozilla/5.0 (${PLATFORM_UA_TOKEN}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.205 Safari/537.36`;
const WEBVIEW_PRELOAD_PATH = path.join(__dirname, 'webview-preload.js');

// Global User-Agent mask matching exact underlying Chromium engine version
app.userAgentFallback = CHROME_USER_AGENT;

const EXTENSIONS_DIR = path.join(__dirname, '..', 'extensions');

// Configures genuine Chrome headers and cookie persistence for a session
function configureSession(ses) {
  if (!ses || ses.__multiai_configured) return;
  ses.__multiai_configured = true;

  ses.setUserAgent(CHROME_USER_AGENT);

  // Normalize request headers to perfectly match desktop Google Chrome
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders || {};

    headers['User-Agent'] = CHROME_USER_AGENT;
    headers['Sec-CH-UA'] = '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"';
    headers['Sec-CH-UA-Mobile'] = '?0';
    headers['Sec-CH-UA-Platform'] = CH_UA_PLATFORM;

    callback({ requestHeaders: headers });
  });

  // Automatically upgrade temporary session cookies to persistent cookies (30-day lifetime)
  // Prevents unexpected logouts from Claude, ChatGPT, and Gemini across app restarts.
  // Guard flag prevents infinite re-trigger when we set the expiry ourselves.
  let _persistingCookies = false;
  ses.cookies.on('changed', (_event, cookie, _cause, removed) => {
    // Only process new session cookies that are being added (not removed)
    if (!cookie.session || removed) return;
    // Prevent re-entrant loop from our own set() calls
    if (_persistingCookies) return;

    _persistingCookies = true;
    try {
      const domainClean = cookie.domain ? (cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain) : '';
      const protocol = cookie.secure ? 'https' : 'http';
      const url = `${protocol}://${domainClean}${cookie.path || '/'}`;

      const cookieOpts = {
        url: url,
        name: cookie.name,
        value: cookie.value,
        path: cookie.path || '/',
        secure: !!cookie.secure,
        httpOnly: !!cookie.httpOnly,
        sameSite: cookie.sameSite || 'unspecified',
        expirationDate: Math.floor(Date.now() / 1000) + (60 * 60 * 24 * 30) // 30 days
      };

      // RFC 6265bis: __Host- cookies MUST NOT have domain attribute
      if (!cookie.name.startsWith('__Host-') && cookie.domain) {
        cookieOpts.domain = cookie.domain;
      }

      ses.cookies.set(cookieOpts).catch(() => {}).finally(() => { _persistingCookies = false; });
    } catch (err) {
      _persistingCookies = false;
    }
  });

  // Flush cookie store to disk to ensure session cookies are preserved
  ses.cookies.flushStore().catch(() => {});
}

// Intercept all webContents (webviews & OAuth popups) to guarantee consistent Chrome UA and persistent session handling
app.on('web-contents-created', (_event, contents) => {
  if (contents.session) {
    configureSession(contents.session);
  }
  contents.setUserAgent(CHROME_USER_AGENT);

  if (contents.getType() === 'webview') {
    // Intercept window.open (e.g. Google Sign-In or OAuth popups)
    contents.setWindowOpenHandler(() => {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          webPreferences: {
            session: contents.session,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            preload: WEBVIEW_PRELOAD_PATH
          }
        }
      };
    });

    contents.on('did-create-window', (childWin) => {
      if (childWin && childWin.webContents) {
        childWin.webContents.setUserAgent(CHROME_USER_AGENT);
        if (childWin.webContents.session) {
          configureSession(childWin.webContents.session);
        }
      }
      childWin.on('closed', () => {
        if (contents.session && contents.session.cookies) {
          contents.session.cookies.flushStore().catch(() => {});
        }
      });
    });
  }
});

async function flushAllSessionCookies() {
  try {
    await session.defaultSession.cookies.flushStore().catch(() => {});
    const existingAccounts = loadAccounts();
    for (const acc of existingAccounts) {
      if (acc.partition) {
        const ses = session.fromPartition(`persist:${acc.partition}`);
        await ses.cookies.flushStore().catch(() => {});
      }
    }
  } catch (err) {}
}

async function loadExtensionsForSession(ses) {
  configureSession(ses);

  if (!fs.existsSync(EXTENSIONS_DIR)) return [];
  const entries = fs.readdirSync(EXTENSIONS_DIR, { withFileTypes: true });
  const loaded = [];
  const activeExtPaths = new Set(ses.getAllExtensions().map(e => e.path));

  for (const entry of entries) {
    if (entry.isDirectory()) {
      const extPath = path.join(EXTENSIONS_DIR, entry.name);
      const manifestPath = path.join(extPath, 'manifest.json');
      if (fs.existsSync(manifestPath) && !activeExtPaths.has(extPath)) {
        try {
          const ext = await ses.loadExtension(extPath, { allowFileAccess: true });
          loaded.push({ id: ext.id, name: ext.name, version: ext.version });
          console.log(`[Extensions] Loaded "${ext.name}" (v${ext.version})`);
        } catch (err) {
          console.warn(`[Extensions] Note for ${entry.name}:`, err.message);
        }
      }
    }
  }
  return loaded;
}

app.whenReady().then(async () => {
  createWindow();
  createTray();

  // Configure default session and all account partitions
  try {
    configureSession(session.defaultSession);
    await loadExtensionsForSession(session.defaultSession);
    const existingAccounts = loadAccounts();
    for (const acc of existingAccounts) {
      if (acc.partition) {
        const ses = session.fromPartition(`persist:${acc.partition}`);
        configureSession(ses);
        await loadExtensionsForSession(ses);
      }
    }
  } catch (err) {
    console.warn('[Extensions] Initial load error:', err.message);
  }

  // Periodic cookie flush every 45 seconds to guarantee zero session loss
  const cookieTimer = setInterval(flushAllSessionCookies, 45000);
  if (cookieTimer.unref) cookieTimer.unref();

  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) createWindow();
    else mainWindow.show();
  });
});

app.on('before-quit', (e) => {
  if (isQuittingInProgress) return;
  e.preventDefault();
  isQuittingInProgress = true;
  isQuitting = true;

  // Maximum 1.5s wait for flushStore so the app never hangs as a zombie process
  const forceExitTimer = setTimeout(() => {
    if (tray) {
      try { tray.destroy(); } catch (err) {}
      tray = null;
    }
    app.exit(0);
  }, 1500);
  if (forceExitTimer.unref) forceExitTimer.unref();

  flushAllSessionCookies().finally(() => {
    clearTimeout(forceExitTimer);
    if (tray) {
      try { tray.destroy(); } catch (err) {}
      tray = null;
    }
    app.exit(0);
  });
});

app.on('window-all-closed', () => {
  if (tray) {
    try { tray.destroy(); } catch (e) {}
    tray = null;
  }
  app.quit();
});

// ---- IPC Handlers ----

// Accounts
ipcMain.handle('accounts:get', () => {
  return loadAccounts();
});

ipcMain.handle('accounts:save', (_event, accounts) => {
  saveAccounts(accounts);
  return true;
});

ipcMain.handle('accounts:wipe-session', async (_event, partitionId) => {
  const ses = session.fromPartition(`persist:${partitionId}`);
  await ses.clearStorageData();
  await ses.clearCache();
  return true;
});

ipcMain.handle('accounts:export', async (_event, accounts) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Export MultiAI Hub accounts',
    defaultPath: 'multiai-hub-accounts.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (canceled || !filePath) return { ok: false };
  fs.writeFileSync(filePath, JSON.stringify(accounts, null, 2), 'utf-8');
  return { ok: true, filePath };
});

ipcMain.handle('accounts:import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Import MultiAI Hub accounts',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (canceled || filePaths.length === 0) return { ok: false };
  try {
    const raw = fs.readFileSync(filePaths[0], 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('File is not an accounts list');
    return { ok: true, accounts: parsed };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// Chat export
ipcMain.handle('chat:export-markdown', async (_event, { content, suggestedName }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Export chat as Markdown',
    defaultPath: suggestedName || 'chat-export.md',
    filters: [{ name: 'Markdown', extensions: ['md'] }]
  });
  if (canceled || !filePath) return { ok: false };
  fs.writeFileSync(filePath, content, 'utf-8');
  return { ok: true, filePath };
});

// Capsule Hub IPC
ipcMain.handle('capsules:get', () => {
  return loadCapsules();
});

ipcMain.handle('capsules:save', (_event, capsules) => {
  saveCapsules(capsules);
  return true;
});

ipcMain.handle('capsules:export', async (_event, capsules) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Capsule Hub Capsules',
    defaultPath: 'capsules-export.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (canceled || !filePath) return { ok: false };
  fs.writeFileSync(filePath, JSON.stringify(capsules, null, 2), 'utf-8');
  return { ok: true, filePath };
});

ipcMain.handle('capsules:import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Capsule Hub Capsules',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (canceled || filePaths.length === 0) return { ok: false };
  try {
    const raw = fs.readFileSync(filePaths[0], 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('File is not a valid capsules list');
    return { ok: true, capsules: parsed };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// Chrome Extensions Manager
ipcMain.handle('extensions:list', async (_event, partitionId) => {
  const ses = partitionId ? session.fromPartition(`persist:${partitionId}`) : session.defaultSession;
  return ses.getAllExtensions().map(e => ({ id: e.id, name: e.name, version: e.version, path: e.path }));
});

ipcMain.handle('extensions:load-partition', async (_event, partitionId) => {
  const ses = partitionId ? session.fromPartition(`persist:${partitionId}`) : session.defaultSession;
  return await loadExtensionsForSession(ses);
});

// Unified AI Usage Tracker script provider
ipcMain.handle('tracker:get-unified-script', async () => {
  try {
    const scriptPath = path.join(__dirname, 'ai-usage-tracker-inpage.js');
    if (fs.existsSync(scriptPath)) {
      return fs.readFileSync(scriptPath, 'utf8');
    }
    const legacyClaudePath = path.join(__dirname, 'claude-usage-tracker.js');
    return fs.readFileSync(legacyClaudePath, 'utf8');
  } catch (err) {
    return null;
  }
});
ipcMain.handle('tracker:get-claude-script', async () => {
  try {
    const scriptPath = path.join(__dirname, 'claude-usage-tracker.js');
    return fs.readFileSync(scriptPath, 'utf8');
  } catch (err) {
    return null;
  }
});

function getChromePath() {
  if (process.platform === 'linux') {
    const linuxCandidates = [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
      '/var/lib/flatpak/exports/bin/com.google.Chrome',
      '/usr/bin/brave-browser',
      '/usr/bin/microsoft-edge'
    ];
    for (const p of linuxCandidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  if (process.platform === 'darwin') {
    const macCandidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    ];
    for (const p of macCandidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// Helper to transfer cookies into an Electron session partition
async function transferCookiesToSession(ses, cookies) {
  let count = 0;
  for (const c of cookies) {
    const domainClean = c.domain ? (c.domain.startsWith('.') ? c.domain.slice(1) : c.domain) : 'google.com';
    const protocol = c.secure ? 'https' : 'http';
    const url = `${protocol}://${domainClean}${c.path || '/'}`;

    let sameSite = 'unspecified';
    if (c.sameSite) {
      const ss = c.sameSite.toLowerCase();
      if (ss === 'none' || ss === 'no_restriction') sameSite = 'no_restriction';
      else if (ss === 'lax') sameSite = 'lax';
      else if (ss === 'strict') sameSite = 'strict';
    }

    const cookieDetails = {
      url,
      name: c.name,
      value: c.value,
      path: c.path || '/',
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
      sameSite,
      expirationDate: (c.expires && c.expires > 0) ? c.expires : Math.floor(Date.now() / 1000) + (86400 * 30)
    };

    // RFC 6265bis: __Host- prefix cookies MUST NOT have domain attribute
    if (!c.name.startsWith('__Host-') && c.domain) {
      cookieDetails.domain = c.domain;
    }

    try {
      await ses.cookies.set(cookieDetails);
      count++;
    } catch (e) {
      // Fallback: try setting without domain if setting with domain was rejected
      try {
        delete cookieDetails.domain;
        await ses.cookies.set(cookieDetails);
        count++;
      } catch (e2) {}
    }
  }
  await ses.cookies.flushStore().catch(() => {});
  return count;
}

// Launches real desktop Chrome via CDP to authenticate without any embedded browser restrictions
async function connectGoogleViaChrome(sessionOrPartitionId, targetUrl = 'https://accounts.google.com') {
  const chromePath = getChromePath();
  if (!chromePath) {
    return { ok: false, error: 'Google Chrome executable not found on this computer.' };
  }

  const ses = (typeof sessionOrPartitionId === 'object' && sessionOrPartitionId !== null)
    ? sessionOrPartitionId
    : (sessionOrPartitionId ? session.fromPartition(`persist:${sessionOrPartitionId}`) : session.defaultSession);
  configureSession(ses);

  const port = 9300 + Math.floor(Math.random() * 500);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'multiai-auth-'));

  const isClaudeTarget = targetUrl.includes('claude.ai');
  const isChatGPTTarget = targetUrl.includes('chatgpt.com');
  const isDeepSeekTarget = targetUrl.includes('deepseek.com');

  // Service-specific auth completion validator
  function isAuthComplete(cookies) {
    if (isClaudeTarget) {
      // For Claude, we MUST wait until Claude sets its sessionKey cookie!
      // Do NOT trigger prematurely on Google's SID, otherwise Chrome closes before the OAuth callback completes!
      return cookies.some(c => (c.name === 'sessionKey' || c.name === '_p_s') && c.domain.includes('claude.ai'));
    }
    if (isChatGPTTarget) {
      return cookies.some(c => c.name.includes('session-token') && c.domain.includes('chatgpt.com'));
    }
    if (isDeepSeekTarget) {
      return cookies.some(c => (c.name === 'userToken' || c.name === 'ds_session_id') && c.domain.includes('deepseek.com'));
    }
    // Default / Google target (Gemini, NotebookLM, accounts.google.com)
    return cookies.some(c => (c.name === '__Secure-1PSID' || c.name === '__Secure-3PSID' || c.name === 'SID') && c.domain.includes('google'));
  }

  const chromeProc = cp.spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${tempDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=TrackingProtection3pcd,BlockThirdPartyCookies,CookieDeprecationFacilitator',
    '--window-size=560,820',
    '--window-position=120,60',
    '--new-window',
    targetUrl
  ], { detached: false });

  return new Promise((resolve) => {
    let checkInterval = null;
    let ws = null;
    let resolved = false;
    let lastCookies = [];

    const cleanup = () => {
      if (checkInterval) clearInterval(checkInterval);
      if (ws) {
        try { ws.terminate(); } catch (e) {}
      }
      try {
        if (chromeProc.pid) {
          if (process.platform === 'win32') {
            cp.exec(`taskkill /pid ${chromeProc.pid} /t /f`, () => {});
          } else {
            chromeProc.kill('SIGTERM');
          }
        } else {
          chromeProc.kill();
        }
      } catch (e) {}
      setTimeout(() => {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) {}
      }, 3000);
    };

    chromeProc.on('exit', async () => {
      if (!resolved) {
        resolved = true;
        if (checkInterval) clearInterval(checkInterval);

        // Import all captured cookies into the partition
        if (lastCookies && lastCookies.length > 0) {
          const imported = await transferCookiesToSession(ses, lastCookies);
          cleanup();
          resolve({ ok: true, count: imported });
          return;
        }

        cleanup();
        resolve({ ok: false, error: 'Sign-in window closed before authentication completed.' });
      }
    });

    let attempts = 0;
    const connectWs = async () => {
      attempts++;
      try {
        // Use global fetch (available in Node 18+ / Electron 20+)
        const versionRes = await fetch(`http://127.0.0.1:${port}/json/version`).then(r => r.json());
        if (!versionRes || !versionRes.webSocketDebuggerUrl) throw new Error('No debugger url');

        ws = new WS(versionRes.webSocketDebuggerUrl);

        ws.on('open', () => {
          // Poll every 1000ms for auth cookies
          checkInterval = setInterval(() => {
            if (ws && ws.readyState === WS.OPEN) {
              ws.send(JSON.stringify({ id: 100, method: 'Storage.getCookies' }));
            }
          }, 1000);
        });

        ws.on('message', async (rawData) => {
          try {
            const data = JSON.parse(rawData.toString());
            if (data && data.result && Array.isArray(data.result.cookies)) {
              const cookies = data.result.cookies;
              lastCookies = cookies;

              // Check if authentication has truly completed for the target service
              const completed = isAuthComplete(cookies);

              if (completed && !resolved) {
                resolved = true;
                clearInterval(checkInterval);

                // Wait 2.5 seconds for redirects & final session tokens to settle
                setTimeout(async () => {
                  try {
                    // Final poll to grab any last-second cookies
                    if (ws && ws.readyState === WS.OPEN) {
                      ws.send(JSON.stringify({ id: 200, method: 'Storage.getCookies' }));
                      await new Promise(r => setTimeout(r, 600));
                    }
                  } catch (e) {}

                  const imported = await transferCookiesToSession(ses, lastCookies || cookies);
                  cleanup();
                  resolve({ ok: true, count: imported });
                }, 2500);
              }
            }
          } catch (e) {}
        });

        ws.on('error', () => {});
      } catch (err) {
        if (attempts < 30 && !resolved) {
          setTimeout(connectWs, 500);
        } else if (!resolved) {
          resolved = true;
          cleanup();
          resolve({ ok: false, error: 'Could not connect to Chrome helper. Is Chrome installed?' });
        }
      }
    };

    // Give Chrome 1 second to start before attempting CDP connection
    setTimeout(connectWs, 1000);
  });
}

// IPC Handlers for Authentication Bridge
ipcMain.handle('auth:connect-via-chrome', async (_event, { partitionId, targetUrl }) => {
  return await connectGoogleViaChrome(partitionId, targetUrl);
});

ipcMain.handle('auth:import-cookies', async (_event, { partitionId, cookiesText }) => {
  const ses = partitionId ? session.fromPartition(`persist:${partitionId}`) : session.defaultSession;
  try {
    let cookies = [];
    try {
      cookies = JSON.parse(cookiesText);
    } catch (e) {
      const parts = cookiesText.split(';');
      for (const p of parts) {
        const [k, ...v] = p.trim().split('=');
        if (k && v.length) {
          cookies.push({ name: k.trim(), value: v.join('=').trim(), domain: '.google.com' });
        }
      }
    }

    if (!Array.isArray(cookies) || cookies.length === 0) {
      return { ok: false, error: 'No valid cookies found in pasted text.' };
    }

    let imported = 0;
    for (const c of cookies) {
      const d = c.domain || '.google.com';
      const domainClean = d.startsWith('.') ? d.slice(1) : d;
      const url = `${c.secure !== false ? 'https' : 'http'}://${domainClean}${c.path || '/'}`;
      await ses.cookies.set({
        url,
        name: c.name,
        value: c.value,
        domain: c.domain || '.google.com',
        path: c.path || '/',
        secure: c.secure !== false,
        httpOnly: !!c.httpOnly,
        sameSite: 'unspecified',
        expirationDate: Math.floor(Date.now() / 1000) + (86400 * 30)
      }).catch(() => {});
      imported++;
    }

    await ses.cookies.flushStore().catch(() => {});
    return { ok: true, imported };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('auth:open-google-login', async (_event, { partitionId, loginUrl }) => {
  return await connectGoogleViaChrome(partitionId, loginUrl);
});

ipcMain.handle('auth:clear-google-cookies', async (_event, partitionId) => {
  const ses = partitionId ? session.fromPartition(`persist:${partitionId}`) : session.defaultSession;
  try {
    await ses.clearStorageData({
      storages: ['cookies', 'localstorage', 'indexdb', 'cachestorage', 'serviceworkers']
    }).catch(() => {});

    const all = await ses.cookies.get({});
    for (const c of all) {
      if (c.domain.includes('google') || c.domain.includes('gstatic')) {
        const domainClean = c.domain.startsWith('.') ? c.domain.slice(1) : c.domain;
        const protocol = c.secure ? 'https' : 'http';
        const url = `${protocol}://${domainClean}${c.path || '/'}`;
        await ses.cookies.remove(url, c.name).catch(() => {});
      }
    }
    await ses.cookies.flushStore().catch(() => {});
    return true;
  } catch (e) {
    return false;
  }
});
