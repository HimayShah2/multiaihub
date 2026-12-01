const { contextBridge, ipcRenderer } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const WEBVIEW_PRELOAD_URL = pathToFileURL(path.join(__dirname, 'webview-preload.js')).href;
const PLATFORM_UA_TOKEN = process.platform === 'linux'
  ? 'X11; Linux x86_64'
  : process.platform === 'darwin'
    ? 'Macintosh; Intel Mac OS X 10_15_7'
    : 'Windows NT 10.0; Win64; x64';

contextBridge.exposeInMainWorld('hub', {
  // Webview Preload URL & User-Agent
  webviewPreloadUrl: WEBVIEW_PRELOAD_URL,
  chromeUserAgent: `Mozilla/5.0 (${PLATFORM_UA_TOKEN}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.205 Safari/537.36`,

  // Accounts
  getAccounts: () => ipcRenderer.invoke('accounts:get'),
  saveAccounts: (accounts) => ipcRenderer.invoke('accounts:save', accounts),
  wipeSession: (partitionId) => ipcRenderer.invoke('accounts:wipe-session', partitionId),
  exportAccounts: (accounts) => ipcRenderer.invoke('accounts:export', accounts),
  importAccounts: () => ipcRenderer.invoke('accounts:import'),
  exportChatMarkdown: (content, suggestedName) => ipcRenderer.invoke('chat:export-markdown', { content, suggestedName }),

  // Capsule Hub
  getCapsules: () => ipcRenderer.invoke('capsules:get'),
  saveCapsules: (capsules) => ipcRenderer.invoke('capsules:save', capsules),
  exportCapsules: (capsules) => ipcRenderer.invoke('capsules:export', capsules),
  importCapsules: () => ipcRenderer.invoke('capsules:import'),

  // Chrome Extensions & Trackers
  getExtensions: () => ipcRenderer.invoke('extensions:list'),
  loadPartitionExtensions: (partitionId) => ipcRenderer.invoke('extensions:load-partition', partitionId),
  getClaudeTrackerScript: () => ipcRenderer.invoke('tracker:get-claude-script'),
  getUnifiedTrackerScript: () => ipcRenderer.invoke('tracker:get-unified-script'),

  // Secure Google Auth Bridge
  openGoogleLogin: (data) => ipcRenderer.invoke('auth:open-google-login', data),
  connectViaChrome: (data) => ipcRenderer.invoke('auth:connect-via-chrome', data),
  importCookies: (data) => ipcRenderer.invoke('auth:import-cookies', data),
  clearGoogleCookies: (partitionId) => ipcRenderer.invoke('auth:clear-google-cookies', partitionId)
});
