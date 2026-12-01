// webview-preload.js - Runs before any page scripts load in webviews and popup windows
// Applies in both the ISOLATED and MAIN worlds for total stealth and compatibility.
(function() {
  'use strict';

  let webFrame = null;
  try {
    webFrame = require('electron').webFrame;
  } catch (e) {}

  const mainStealthCode = `(function() {
    try {
      // 1. Ensure navigator.webdriver is false (matches real desktop Chrome, not undefined/tampered)
      const navProto = Object.getPrototypeOf(navigator) || navigator;
      Object.defineProperty(navProto, 'webdriver', {
        get: () => false,
        configurable: true,
        enumerable: true
      });

      // 2. Supply genuine navigator.userAgentData (Chrome 131 matching host platform)
      const uaPlatform = navigator.userAgent.includes('Linux')
        ? 'Linux'
        : navigator.userAgent.includes('Mac')
          ? 'macOS'
          : 'Windows';
      if (!navigator.userAgentData) {
        const mockUaData = {
          brands: [
            { brand: 'Google Chrome', version: '131' },
            { brand: 'Chromium', version: '131' },
            { brand: 'Not_A Brand', version: '24' }
          ],
          mobile: false,
          platform: uaPlatform,
          getHighEntropyValues: async (hints) => ({
            architecture: 'x86',
            bitness: '64',
            brands: [
              { brand: 'Google Chrome', version: '131' },
              { brand: 'Chromium', version: '131' },
              { brand: 'Not_A Brand', version: '24' }
            ],
            mobile: false,
            model: '',
            platform: uaPlatform,
            platformVersion: uaPlatform === 'Windows' ? '15.0.0' : '6.0.0',
            uaFullVersion: '131.0.6778.205'
          })
        };
        Object.defineProperty(navProto, 'userAgentData', {
          get: () => mockUaData,
          configurable: true,
          enumerable: true
        });
      }

      // 3. Ensure window.chrome matches genuine desktop Chrome
      if (!window.chrome) window.chrome = {};
      if (!window.chrome.app) {
        window.chrome.app = {
          isInstalled: false,
          InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
          RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
          getDetails: function() { return null; },
          getIsInstalled: function() { return false; },
          installState: function() { return 'not_installed'; },
          runningState: function() { return 'cannot_run'; }
        };
      }
      if (!window.chrome.csi) {
        window.chrome.csi = function() {
          return { startE: Date.now() - 500, onloadT: Date.now(), pageT: 500, tran: 15 };
        };
      }
      if (!window.chrome.loadTimes) {
        window.chrome.loadTimes = function() {
          var now = (performance && performance.now) ? performance.now() / 1000 : Date.now() / 1000;
          return {
            commitLoadTime: now,
            connectionInfo: 'h2',
            finishDocumentLoadTime: now + 0.1,
            finishLoadTime: now + 0.2,
            firstPaintAfterLoadTime: 0,
            firstPaintTime: now + 0.05,
            navigationType: 'Other',
            npnNegotiatedProtocol: 'h2',
            requestTime: now - 0.2,
            startLoadTime: now - 0.1,
            wasAlternateProtocolAvailable: false,
            wasFetchedViaSpdy: true,
            wasNpnNegotiated: true
          };
        };
      }

      // 4. Ensure plugins list is non-empty
      if (!navigator.plugins || navigator.plugins.length === 0) {
        const mockPlugins = [
          { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format', length: 1 },
          { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format', length: 1 }
        ];
        try {
          Object.defineProperty(navigator, 'plugins', { get: () => mockPlugins, configurable: true });
        } catch (e) {}
      }

      // 5. Ensure languages array is populated
      if (!navigator.languages || navigator.languages.length === 0) {
        try {
          Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'], configurable: true });
        } catch (e) {}
      }
    } catch (e) {}
  })();`;

  // Inject into MAIN world (worldId: 0) - privileged Blink call, not blocked by CSP
  if (webFrame && webFrame.executeJavaScript) {
    try {
      webFrame.executeJavaScript(mainStealthCode);
    } catch (e) {}
  }
})();
