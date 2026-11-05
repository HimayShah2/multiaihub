/**
 * MultiAI Hub — Theme Customization Engine & Zen Focus Mode
 * Architect: UI Theme & Workspace Customization Architect
 *
 * Core capabilities:
 * - 5 Executive Presets: Obsidian Dark, OLED Pitch Black, Tokyo Midnight, Cyberpunk Emerald, Nordic Slate
 * - Dynamic Primary Accent System (Blue, Purple, Emerald, Rose, Amber, Cyan + Custom Hex)
 * - UI Density & Font Scaling (Compact, Comfortable, Spacious, 85%-125%)
 * - Collapsible "Zen / Focus Mode" (48px Icon-Only Bar / Hover Reveal, F11 / Esc toggles)
 * - Zero-FOUT startup pre-paint bootstrap and localStorage persistence
 */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'multiai_theme_settings';

  // ---------------------------------------------------------------------------
  // Theme Presets Catalog
  // ---------------------------------------------------------------------------
  const THEMES = {
    obsidian: {
      id: 'obsidian',
      name: 'Obsidian Dark',
      subtitle: 'Deep slate & navy canvas',
      badge: 'Default',
      bg: '#14151a',
      panel: '#181920',
      panelRaised: '#22242f',
      border: '#2a2c38',
      text: '#e8e8ed',
      textMuted: '#8a8d98',
      defaultAccent: 'blue',
      previewColors: ['#14151a', '#181920', '#2a2c38', '#60a5fa']
    },
    oled: {
      id: 'oled',
      name: 'OLED Pitch Black',
      subtitle: 'Pure #000000, zero backlight bleed',
      badge: 'Zero Bleed',
      bg: '#000000',
      panel: '#050505',
      panelRaised: '#111111',
      border: '#262626',
      text: '#ffffff',
      textMuted: '#a1a1aa',
      defaultAccent: 'cyan',
      previewColors: ['#000000', '#0a0a0a', '#262626', '#38bdf8']
    },
    tokyo: {
      id: 'tokyo',
      name: 'Tokyo Midnight Indigo',
      subtitle: 'Dark violet-indigo backdrop',
      badge: 'Dark Violet',
      bg: '#10101a',
      panel: '#161626',
      panelRaised: '#1f1f36',
      border: '#2c2b48',
      text: '#ede9fe',
      textMuted: '#9490b8',
      defaultAccent: 'purple',
      previewColors: ['#10101a', '#161626', '#2c2b48', '#818cf8']
    },
    cyber: {
      id: 'cyber',
      name: 'Cyberpunk Emerald',
      subtitle: 'Sleek terminal dark & matrix green',
      badge: 'Matrix Green',
      bg: '#0d1310',
      panel: '#111a15',
      panelRaised: '#18261e',
      border: '#1f3328',
      text: '#e6f4ea',
      textMuted: '#7da58b',
      defaultAccent: 'emerald',
      previewColors: ['#0d1310', '#111a15', '#1f3328', '#34d399']
    },
    nord: {
      id: 'nord',
      name: 'Nordic Slate',
      subtitle: 'Scandinavian charcoal & ice-blue',
      badge: 'Ice Blue',
      bg: '#181c24',
      panel: '#222834',
      panelRaised: '#2c3444',
      border: '#364154',
      text: '#f1f5f9',
      textMuted: '#94a3b8',
      defaultAccent: 'blue',
      previewColors: ['#181c24', '#222834', '#364154', '#38bdf8']
    }
  };

  // ---------------------------------------------------------------------------
  // Accent Highlights Catalog
  // ---------------------------------------------------------------------------
  const ACCENTS = {
    blue: { id: 'blue', name: 'Blue', color: '#60a5fa', dim: 'rgba(96, 165, 250, 0.2)' },
    purple: { id: 'purple', name: 'Purple', color: '#a855f7', dim: 'rgba(168, 85, 247, 0.2)' },
    emerald: { id: 'emerald', name: 'Emerald', color: '#34d399', dim: 'rgba(52, 211, 153, 0.2)' },
    rose: { id: 'rose', name: 'Rose', color: '#f43f5e', dim: 'rgba(244, 63, 94, 0.2)' },
    amber: { id: 'amber', name: 'Amber', color: '#f59e0b', dim: 'rgba(245, 158, 11, 0.2)' },
    cyan: { id: 'cyan', name: 'Cyan', color: '#06b6d4', dim: 'rgba(6, 182, 212, 0.2)' }
  };

  // ---------------------------------------------------------------------------
  // UI Densities
  // ---------------------------------------------------------------------------
  const DENSITIES = {
    compact: {
      id: 'compact',
      name: 'Compact',
      desc: 'Dense padding & smaller tabs for 15+ sessions'
    },
    comfortable: {
      id: 'comfortable',
      name: 'Comfortable',
      desc: 'Balanced touch targets and standard layout'
    },
    spacious: {
      id: 'spacious',
      name: 'Spacious',
      desc: 'Generous breathing room and enlarged typography'
    }
  };

  // Default configuration
  const DEFAULTS = {
    theme: 'obsidian',
    accent: 'blue',
    density: 'comfortable',
    fontScale: 100,
    zenMode: false,
    zenStyle: 'icon-bar' // 'icon-bar' | 'hover-edge'
  };

  // ---------------------------------------------------------------------------
  // Fast Startup Pre-Paint Bootstrap (Zero FOUT)
  // ---------------------------------------------------------------------------
  let currentSettings = Object.assign({}, DEFAULTS);

  function loadPersistedSettings() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return Object.assign({}, DEFAULTS, parsed);
        }
      }
    } catch (e) {
      console.warn('[ThemeEngine] Could not read localStorage:', e);
    }
    return Object.assign({}, DEFAULTS);
  }

  function bootstrapEarly() {
    if (typeof document === 'undefined') return;
    currentSettings = loadPersistedSettings();
    const docEl = document.documentElement;
    if (docEl) {
      docEl.setAttribute('data-theme', currentSettings.theme);
      docEl.setAttribute('data-density', currentSettings.density);
      if (currentSettings.fontScale && currentSettings.fontScale !== 100) {
        docEl.style.setProperty('--font-scale', currentSettings.fontScale / 100);
      }
      if (currentSettings.accent && currentSettings.accent.startsWith('#')) {
        docEl.style.setProperty('--accent', currentSettings.accent);
      }
    }
    if (document.body) {
      applyClassesToBody(document.body, currentSettings);
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        applyClassesToBody(document.body, currentSettings);
      });
    }
  }

  function hexToRgba(hex, alpha) {
    let clean = hex.replace('#', '');
    if (clean.length === 3) {
      clean = clean.split('').map(c => c + c).join('');
    }
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function applyClassesToBody(body, settings) {
    if (!body) return;

    // 1. Theme classes
    Object.keys(THEMES).forEach(k => body.classList.remove('theme-' + k));
    body.classList.add('theme-' + settings.theme);

    // 2. Accent classes
    Object.keys(ACCENTS).forEach(k => body.classList.remove('accent-' + k));
    if (settings.accent.startsWith('#')) {
      document.documentElement.style.setProperty('--accent', settings.accent);
      document.documentElement.style.setProperty('--accent-dim', hexToRgba(settings.accent, 0.2));
      document.documentElement.style.setProperty('--accent-glow', hexToRgba(settings.accent, 0.35));
    } else {
      body.classList.add('accent-' + settings.accent);
      document.documentElement.style.removeProperty('--accent');
      document.documentElement.style.removeProperty('--accent-dim');
      document.documentElement.style.removeProperty('--accent-glow');
    }

    // 3. Density classes
    Object.keys(DENSITIES).forEach(k => body.classList.remove('density-' + k));
    body.classList.add('density-' + settings.density);

    // 4. Zen mode classes
    const sidebar = document.getElementById('sidebar');
    const isZen = !!settings.zenMode;
    body.classList.toggle('zen-mode', isZen);
    body.classList.toggle('zen-hover-edge', isZen && settings.zenStyle === 'hover-edge');
    if (sidebar) {
      sidebar.classList.toggle('zen-mode-collapsed', isZen);
      sidebar.classList.toggle('zen-hover-edge', isZen && settings.zenStyle === 'hover-edge');
    }

    // 5. Update Ribbon button & exit pill
    updateZenUI(isZen);
  }

  // Execute bootstrap immediately
  bootstrapEarly();

  // ---------------------------------------------------------------------------
  // ThemeEngine Core Singleton Implementation
  // ---------------------------------------------------------------------------
  const ThemeEngine = {
    THEMES,
    ACCENTS,
    DENSITIES,

    /**
     * Retrieve current active theme and workspace settings
     */
    getSettings() {
      return Object.assign({}, currentSettings);
    },

    /**
     * Persist settings to localStorage
     */
    saveSettings(newSettings) {
      currentSettings = Object.assign({}, currentSettings, newSettings);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(currentSettings));
        }
      } catch (err) {
        console.warn('[ThemeEngine] Failed to save settings to localStorage:', err);
      }
      this.applySettings(currentSettings);
    },

    /**
     * Apply settings to the DOM with smooth transition
     */
    applySettings(settings, animate = true) {
      if (typeof document === 'undefined') return;

      const body = document.body;
      const docEl = document.documentElement;

      if (animate && body) {
        body.classList.add('theme-transitioning');
        setTimeout(() => body.classList.remove('theme-transitioning'), 300);
      }

      if (docEl) {
        docEl.setAttribute('data-theme', settings.theme);
        docEl.setAttribute('data-density', settings.density);
        if (settings.fontScale) {
          docEl.style.setProperty('--font-scale', settings.fontScale / 100);
        }
      }

      if (body) {
        applyClassesToBody(body, settings);
      }

      // Sync modal UI if currently visible
      this.syncModalState();
    },

    /**
     * Set active theme preset
     */
    setTheme(themeId) {
      if (!THEMES[themeId]) {
        console.warn(`[ThemeEngine] Unknown theme preset: "${themeId}"`);
        return;
      }
      this.saveSettings({ theme: themeId });
    },

    /**
     * Set active accent color (preset name or hex string)
     */
    setAccent(accentIdOrHex) {
      this.saveSettings({ accent: accentIdOrHex });
    },

    /**
     * Set UI Density (compact | comfortable | spacious)
     */
    setDensity(densityId) {
      if (!DENSITIES[densityId]) {
        console.warn(`[ThemeEngine] Unknown density setting: "${densityId}"`);
        return;
      }
      this.saveSettings({ density: densityId });
    },

    /**
     * Set Font Scale Percentage (e.g. 100, 110)
     */
    setFontScale(scalePercent) {
      const val = Math.max(80, Math.min(130, parseInt(scalePercent, 10) || 100));
      this.saveSettings({ fontScale: val });
    },

    /**
     * Set Zen Style ('icon-bar' or 'hover-edge')
     */
    setZenStyle(style) {
      const valid = style === 'hover-edge' ? 'hover-edge' : 'icon-bar';
      this.saveSettings({ zenStyle: valid });
    },

    /**
     * Toggle Zen Focus mode
     */
    toggleZenMode() {
      this.setZenMode(!currentSettings.zenMode);
    },

    /**
     * Set Zen Focus mode explicitly
     */
    setZenMode(active) {
      this.saveSettings({ zenMode: !!active });
    },

    /**
     * Check if Zen Focus mode is currently active
     */
    isZenMode() {
      return !!currentSettings.zenMode;
    },

    /**
     * Reset all settings to factory default
     */
    resetDefaults() {
      this.saveSettings(Object.assign({}, DEFAULTS));
    },

    /**
     * Open Theme & Workspace Customization Modal
     */
    openSettings() {
      let modalBackdrop = document.getElementById('theme-settings-backdrop');
      if (!modalBackdrop) {
        this.mountModal();
        modalBackdrop = document.getElementById('theme-settings-backdrop');
      }
      if (modalBackdrop) {
        modalBackdrop.classList.remove('hidden');
        this.syncModalState();
      }
    },

    /**
     * Close Theme & Workspace Customization Modal
     */
    closeSettings() {
      const modalBackdrop = document.getElementById('theme-settings-backdrop');
      if (modalBackdrop) {
        modalBackdrop.classList.add('hidden');
      }
    },

    /**
     * Toggle Theme & Workspace Customization Modal
     */
    toggleSettings() {
      const modalBackdrop = document.getElementById('theme-settings-backdrop');
      if (modalBackdrop && !modalBackdrop.classList.contains('hidden')) {
        this.closeSettings();
      } else {
        this.openSettings();
      }
    },

    /**
     * Initialize Theme Engine UI elements, buttons, and observers
     */
    init() {
      if (typeof document === 'undefined') return;

      currentSettings = loadPersistedSettings();
      this.applySettings(currentSettings, false);

      this.mountRibbonButtons();
      this.mountModal();
      this.mountZenExitPill();
      this.setupKeyboardShortcuts();
      this.setupSessionTooltipsObserver();

      console.log(`[ThemeEngine] Initialized with theme: "${currentSettings.theme}", accent: "${currentSettings.accent}", density: "${currentSettings.density}", zenMode: ${currentSettings.zenMode}`);
    },

    /**
     * Mount Zen Mode button and Theme button in the ribbon if missing
     */
    mountRibbonButtons() {
      const stageActions = document.getElementById('stage-actions');
      if (!stageActions) return;

      // 1. Zen Mode Button
      let zenBtn = document.getElementById('zen-mode-btn');
      if (!zenBtn) {
        zenBtn = document.createElement('button');
        zenBtn.id = 'zen-mode-btn';
        zenBtn.className = 'ribbon-btn';
        zenBtn.title = 'Toggle Zen Focus Mode (F11)';
        zenBtn.innerHTML = '<span class="zen-btn-indicator"></span><span class="btn-icon">⛶</span> <span class="ribbon-btn-text zen-btn-text">Zen</span>';
        zenBtn.addEventListener('click', () => this.toggleZenMode());
        // Insert right after split-view-btn or at start of stage-actions
        const splitBtn = document.getElementById('split-view-btn');
        if (splitBtn && splitBtn.nextSibling) {
          stageActions.insertBefore(zenBtn, splitBtn.nextSibling);
        } else {
          stageActions.prepend(zenBtn);
        }
      }

      // 2. Theme Settings Button
      let themeBtn = document.getElementById('theme-settings-btn');
      if (!themeBtn) {
        themeBtn = document.createElement('button');
        themeBtn.id = 'theme-settings-btn';
        themeBtn.className = 'ribbon-btn-icon';
        themeBtn.title = 'Themes & Workspace Customization';
        themeBtn.innerHTML = '🎨';
        themeBtn.addEventListener('click', () => this.openSettings());
        // Insert right before inspect-btn or overflow menu
        const moreWrap = stageActions.querySelector('.ribbon-dropdown-wrap');
        if (moreWrap) {
          stageActions.insertBefore(themeBtn, moreWrap);
        } else {
          stageActions.appendChild(themeBtn);
        }
      }

      // 3. Overflow dropdown menu items
      const moreMenu = document.getElementById('more-actions-menu');
      if (moreMenu) {
        let menuThemeBtn = document.getElementById('menu-theme-btn');
        if (!menuThemeBtn) {
          menuThemeBtn = document.createElement('button');
          menuThemeBtn.id = 'menu-theme-btn';
          menuThemeBtn.className = 'menu-item';
          menuThemeBtn.innerHTML = '<span class="menu-icon">🎨</span> Themes & Appearance';
          menuThemeBtn.addEventListener('click', () => this.openSettings());
          moreMenu.prepend(menuThemeBtn);
        }

        let menuZenBtn = document.getElementById('menu-zen-btn');
        if (!menuZenBtn) {
          menuZenBtn = document.createElement('button');
          menuZenBtn.id = 'menu-zen-btn';
          menuZenBtn.className = 'menu-item';
          menuZenBtn.innerHTML = '<span class="menu-icon">⛶</span> Zen Focus Mode (F11)';
          menuZenBtn.addEventListener('click', () => this.toggleZenMode());
          moreMenu.insertBefore(menuZenBtn, menuThemeBtn.nextSibling);
        }
      }

      updateZenUI(currentSettings.zenMode);
    },

    /**
     * Mount floating Zen Exit Pill for instant 1-click restore
     */
    mountZenExitPill() {
      let exitPill = document.getElementById('zen-exit-pill');
      if (!exitPill) {
        exitPill = document.createElement('div');
        exitPill.id = 'zen-exit-pill';
        exitPill.className = 'zen-exit-pill';
        exitPill.title = 'Click or press Esc / F11 to restore normal view';
        exitPill.innerHTML = '<span>⛶ Zen Mode Active</span> <span class="pill-key">Esc</span>';
        exitPill.addEventListener('click', () => this.setZenMode(false));
        document.body.appendChild(exitPill);
      }
    },

    /**
     * Construct floating theme picker modal in DOM
     */
    mountModal() {
      if (document.getElementById('theme-settings-backdrop')) return;

      const backdrop = document.createElement('div');
      backdrop.id = 'theme-settings-backdrop';
      backdrop.className = 'theme-modal-backdrop hidden';

      const modal = document.createElement('div');
      modal.id = 'theme-settings-modal';
      modal.className = 'theme-settings-modal';

      modal.innerHTML = `
        <div class="theme-modal-header">
          <div class="theme-modal-title-wrap">
            <span class="theme-modal-icon">🎨</span>
            <div>
              <h2 class="theme-modal-title">Theme &amp; Workspace Appearance</h2>
              <p class="theme-modal-subtitle">Personalize color palettes, accent highlights, density, and Zen mode</p>
            </div>
          </div>
          <button id="theme-modal-close-icon" class="theme-modal-close-btn" title="Close">✕</button>
        </div>

        <div class="theme-modal-body">
          <!-- Section 1: Executive Themes -->
          <div class="theme-section">
            <div class="theme-section-header">
              <span class="theme-section-title">Color Palette Presets</span>
              <span class="theme-section-hint">High-contrast, zero-bleed dark modes</span>
            </div>
            <div id="theme-presets-container" class="theme-presets-grid"></div>
          </div>

          <!-- Section 2: Accent Colors -->
          <div class="theme-section">
            <div class="theme-section-header">
              <span class="theme-section-title">Primary Accent Highlight</span>
              <span class="theme-section-hint">Used for active tabs, glows, and key actions</span>
            </div>
            <div class="accent-swatches-row">
              <div id="accent-swatches-container" class="accent-swatches-row" style="margin: 0; gap: 10px;"></div>
              <div class="accent-custom-wrap">
                <input id="theme-custom-accent" class="accent-custom-input" type="color" title="Pick custom accent color" />
                <span class="accent-custom-label">Custom Hex</span>
              </div>
            </div>
          </div>

          <!-- Section 3: UI Density -->
          <div class="theme-section">
            <div class="theme-section-header">
              <span class="theme-section-title">Workspace Density</span>
              <span class="theme-section-hint">Optimized for high tab counts or touchscreen</span>
            </div>
            <div id="density-options-container" class="density-segmented-control"></div>
          </div>

          <!-- Section 4: Font Scaling -->
          <div class="theme-section">
            <div class="theme-section-header">
              <span class="theme-section-title">Typography Scaling</span>
              <span class="theme-section-hint">Scales sidebar, ribbon, and headers</span>
            </div>
            <div class="font-scale-row">
              <input id="theme-font-scale-slider" class="font-scale-slider" type="range" min="85" max="125" step="5" value="100" />
              <span id="theme-font-scale-readout" class="font-scale-value">100%</span>
              <button id="theme-font-scale-reset" class="font-scale-reset-btn" title="Reset font scale to 100%">Reset</button>
            </div>
          </div>

          <!-- Section 5: Zen Mode Behavior -->
          <div class="theme-section">
            <div class="theme-section-header">
              <span class="theme-section-title">Zen Focus Mode</span>
              <span class="theme-section-hint">Maximize AI webview canvas real estate</span>
            </div>
            <div class="zen-prefs-box">
              <div class="zen-prefs-info">
                <div class="zen-prefs-title">Sidebar Collapse Style</div>
                <div class="zen-prefs-desc">Choose between ultra-thin 48px icon-only bar or hover-reveal edge</div>
              </div>
              <div class="zen-toggle-group">
                <select id="theme-zen-style-select" style="padding: 6px 10px; background: var(--panel); border: 1px solid var(--border); border-radius: 6px; color: var(--text); font-size: 11.5px;">
                  <option value="icon-bar">48px Icon-Only Bar</option>
                  <option value="hover-edge">Hover-Reveal Edge</option>
                </select>
                <button id="theme-modal-zen-toggle-btn" class="zen-action-btn">Toggle Zen (F11)</button>
              </div>
            </div>
          </div>
        </div>

        <div class="theme-modal-footer">
          <button id="theme-modal-reset-btn" class="theme-footer-btn-secondary">↺ Reset Defaults</button>
          <button id="theme-modal-done-btn" class="theme-footer-btn-primary">Done</button>
        </div>
      `;

      backdrop.appendChild(modal);
      document.body.appendChild(backdrop);

      // Bind events
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this.closeSettings();
      });

      const closeIcon = modal.querySelector('#theme-modal-close-icon');
      if (closeIcon) closeIcon.addEventListener('click', () => this.closeSettings());

      const doneBtn = modal.querySelector('#theme-modal-done-btn');
      if (doneBtn) doneBtn.addEventListener('click', () => this.closeSettings());

      const resetBtn = modal.querySelector('#theme-modal-reset-btn');
      if (resetBtn) resetBtn.addEventListener('click', () => this.resetDefaults());

      const zenToggleModalBtn = modal.querySelector('#theme-modal-zen-toggle-btn');
      if (zenToggleModalBtn) zenToggleModalBtn.addEventListener('click', () => this.toggleZenMode());

      const zenStyleSelect = modal.querySelector('#theme-zen-style-select');
      if (zenStyleSelect) {
        zenStyleSelect.addEventListener('change', (e) => this.setZenStyle(e.target.value));
      }

      // Font scale slider
      const slider = modal.querySelector('#theme-font-scale-slider');
      const readout = modal.querySelector('#theme-font-scale-readout');
      const resetFont = modal.querySelector('#theme-font-scale-reset');

      if (slider && readout) {
        slider.addEventListener('input', (e) => {
          readout.textContent = e.target.value + '%';
          this.setFontScale(e.target.value);
        });
      }
      if (resetFont && slider && readout) {
        resetFont.addEventListener('click', () => {
          slider.value = 100;
          readout.textContent = '100%';
          this.setFontScale(100);
        });
      }

      // Custom hex accent
      const customAccentInput = modal.querySelector('#theme-custom-accent');
      if (customAccentInput) {
        customAccentInput.addEventListener('input', (e) => {
          this.setAccent(e.target.value);
        });
      }

      // Render theme cards
      const presetsContainer = modal.querySelector('#theme-presets-container');
      if (presetsContainer) {
        Object.values(THEMES).forEach(thm => {
          const card = document.createElement('div');
          card.className = 'theme-preset-card' + (thm.id === currentSettings.theme ? ' active' : '');
          card.dataset.theme = thm.id;
          card.innerHTML = `
            <div class="preset-card-top">
              <span class="preset-card-name">${thm.name}</span>
              <span class="preset-card-badge">${thm.badge}</span>
            </div>
            <div class="preset-card-subtitle">${thm.subtitle}</div>
            <div class="preset-color-bars">
              ${thm.previewColors.map(c => `<div class="preset-color-segment" style="background:${c};"></div>`).join('')}
            </div>
          `;
          card.addEventListener('click', () => {
            this.setTheme(thm.id);
            // Also suggest preset accent if user hasn't chosen custom hex
            if (thm.defaultAccent && !currentSettings.accent.startsWith('#')) {
              this.setAccent(thm.defaultAccent);
            }
          });
          presetsContainer.appendChild(card);
        });
      }

      // Render accent swatches
      const accentsContainer = modal.querySelector('#accent-swatches-container');
      if (accentsContainer) {
        Object.values(ACCENTS).forEach(acc => {
          const swatch = document.createElement('div');
          swatch.className = 'accent-swatch' + (acc.id === currentSettings.accent ? ' active' : '');
          swatch.dataset.accent = acc.id;
          swatch.style.backgroundColor = acc.color;
          swatch.title = acc.name + ' (' + acc.color + ')';
          swatch.addEventListener('click', () => this.setAccent(acc.id));
          accentsContainer.appendChild(swatch);
        });
      }

      // Render density buttons
      const densityContainer = modal.querySelector('#density-options-container');
      if (densityContainer) {
        Object.values(DENSITIES).forEach(den => {
          const opt = document.createElement('div');
          opt.className = 'density-option-btn' + (den.id === currentSettings.density ? ' active' : '');
          opt.dataset.density = den.id;
          opt.innerHTML = `
            <div class="density-opt-title">${den.name}</div>
            <div class="density-opt-desc">${den.desc}</div>
          `;
          opt.addEventListener('click', () => this.setDensity(den.id));
          densityContainer.appendChild(opt);
        });
      }

      this.syncModalState();
    },

    /**
     * Synchronize modal visual state with active settings
     */
    syncModalState() {
      const modal = document.getElementById('theme-settings-modal');
      if (!modal) return;

      // Theme cards
      modal.querySelectorAll('.theme-preset-card').forEach(card => {
        card.classList.toggle('active', card.dataset.theme === currentSettings.theme);
      });

      // Accent swatches
      modal.querySelectorAll('.accent-swatch').forEach(swatch => {
        swatch.classList.toggle('active', swatch.dataset.accent === currentSettings.accent);
      });

      // Custom color picker
      const customAccent = modal.querySelector('#theme-custom-accent');
      if (customAccent) {
        if (currentSettings.accent.startsWith('#')) {
          customAccent.value = currentSettings.accent;
        }
      }

      // Density buttons
      modal.querySelectorAll('.density-option-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.density === currentSettings.density);
      });

      // Font scale
      const slider = modal.querySelector('#theme-font-scale-slider');
      const readout = modal.querySelector('#theme-font-scale-readout');
      if (slider && readout) {
        slider.value = currentSettings.fontScale || 100;
        readout.textContent = (currentSettings.fontScale || 100) + '%';
      }

      // Zen style
      const zenSelect = modal.querySelector('#theme-zen-style-select');
      if (zenSelect) {
        zenSelect.value = currentSettings.zenStyle || 'icon-bar';
      }

      const zenToggleModalBtn = modal.querySelector('#theme-modal-zen-toggle-btn');
      if (zenToggleModalBtn) {
        zenToggleModalBtn.textContent = currentSettings.zenMode ? 'Exit Zen Mode' : 'Toggle Zen (F11)';
      }
    },

    /**
     * Setup global keyboard shortcuts (F11 for Zen, Esc to exit or close modal)
     */
    setupKeyboardShortcuts() {
      window.addEventListener('keydown', (e) => {
        // F11: Zen Focus Mode Toggle
        if (e.key === 'F11') {
          e.preventDefault();
          this.toggleZenMode();
          return;
        }

        // Escape key handling
        if (e.key === 'Escape') {
          // If theme settings modal is open, dismiss it
          const modalBackdrop = document.getElementById('theme-settings-backdrop');
          if (modalBackdrop && !modalBackdrop.classList.contains('hidden')) {
            this.closeSettings();
            e.stopPropagation();
            return;
          }

          // If Zen Mode is active, exit Zen Mode
          if (this.isZenMode()) {
            this.setZenMode(false);
            e.stopPropagation();
            return;
          }
        }
      }, true);
    },

    /**
     * Setup observer to populate session items with tooltips for Zen mode
     */
    setupSessionTooltipsObserver() {
      const populateTooltips = () => {
        const items = document.querySelectorAll('#session-list .session-item');
        items.forEach(item => {
          const labelEl = item.querySelector('.session-label');
          const metaEl = item.querySelector('.session-meta');
          if (labelEl) {
            const label = labelEl.textContent.trim();
            const meta = metaEl ? metaEl.textContent.trim().replace(/^#\d+\s*·\s*/, '') : '';
            const tooltip = meta ? `${label} (${meta})` : label;
            item.setAttribute('data-tooltip', tooltip);
            item.setAttribute('title', tooltip);
          }
        });
      };

      populateTooltips();

      const sessionList = document.getElementById('session-list');
      if (sessionList && typeof MutationObserver !== 'undefined') {
        const obs = new MutationObserver(() => populateTooltips());
        obs.observe(sessionList, { childList: true, subtree: true });
      }
    }
  };

  // Helper to update Zen ribbon button and exit pill
  function updateZenUI(isZen) {
    const zenBtn = document.getElementById('zen-mode-btn');
    if (zenBtn) {
      zenBtn.classList.toggle('zen-active', isZen);
      const textSpan = zenBtn.querySelector('.zen-btn-text');
      if (textSpan) {
        textSpan.textContent = isZen ? '✕ Exit Zen' : '⛶ Zen Focus';
      }
      zenBtn.title = isZen ? 'Exit Zen Focus Mode (Esc or F11)' : 'Toggle Zen Focus Mode (F11)';
    }

    const menuZenBtn = document.getElementById('menu-zen-btn');
    if (menuZenBtn) {
      menuZenBtn.innerHTML = isZen
        ? '<span class="menu-icon">✕</span> Exit Zen Focus Mode'
        : '<span class="menu-icon">⛶</span> Zen Focus Mode (F11)';
    }

    const exitPill = document.getElementById('zen-exit-pill');
    if (exitPill) {
      exitPill.style.display = isZen ? 'flex' : 'none';
    }
  }

  // Auto-initialize when DOM is ready
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => ThemeEngine.init());
    } else {
      setTimeout(() => ThemeEngine.init(), 0);
    }
  }

  // Expose on global window
  if (typeof window !== 'undefined') {
    window.ThemeEngine = ThemeEngine;
  }

  // Export for node or modular loaders
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ThemeEngine;
  }

})(typeof window !== 'undefined' ? window : globalThis);
