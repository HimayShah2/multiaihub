/**
 * MultiAI Hub — Inline Slash-Command & Prompt Macro Engine
 * 
 * Provides instant inline slash commands and quick macro chips directly within MultiAI Hub.
 * Features:
 * - Floating Macro Bar (#floating-macro-bar) with popular quick macros:
 *   ⚡ /refactor • 🐛 /fix • 📖 /explain • 🛡 /security • 🧪 /tests • 📝 /tldr • 🔄 /continue
 * - 1-Click prepending or injecting directly into the active AI chat input
 * - Fast autocomplete dropdown (Ctrl+/) with 1..9 shortcut key triggers
 * - Custom user macros saved in localStorage ('multiai_user_macros')
 * - Full dark theme styling matching MultiAI Hub
 */

(function () {
  'use strict';

  // =========================================================================
  // 1. Built-in Macros & Default Seed Data
  // =========================================================================

  const BUILTIN_MACROS = [
    {
      id: 'refactor',
      command: '/refactor',
      title: 'Refactor & Clean',
      icon: '⚡',
      category: 'Coding',
      pinned: true,
      description: 'Refactor for production-readiness, readability, modularity, and speed',
      keywords: ['refactor', 'clean', 'dry', 'modular', 'performance', 'code'],
      template: 'Review and refactor the following code with an emphasis on production-grade quality, clean code principles, modularity, readability, and performance:\n\n'
    },
    {
      id: 'fix',
      command: '/fix',
      title: 'Fix Bug & Root Cause',
      icon: '🐛',
      category: 'Debugging',
      pinned: true,
      description: 'Diagnose root cause, explain the issue, and provide a verified fix',
      keywords: ['fix', 'bug', 'error', 'debug', 'exception', 'crash', 'issue'],
      template: 'Analyze the following code, error trace, or unexpected behavior. Identify the root cause of the bug and provide a robust, clean fix with an explanation:\n\n'
    },
    {
      id: 'explain',
      command: '/explain',
      title: 'Explain Code & Architecture',
      icon: '📖',
      category: 'Learning',
      pinned: true,
      description: 'Detailed, step-by-step technical explanation with key trade-offs',
      keywords: ['explain', 'learn', 'understand', 'walkthrough', 'concept', 'how it works'],
      template: 'Explain how the following code or concept works in clear, step-by-step detail. Cover key components, data flow, edge cases, and architectural trade-offs:\n\n'
    },
    {
      id: 'security',
      command: '/security',
      title: 'Security Audit & Scan',
      icon: '🛡',
      category: 'Security',
      pinned: true,
      description: 'Check OWASP Top 10, sanitization, injection, and authorization vulnerabilities',
      keywords: ['security', 'audit', 'vuln', 'owasp', 'cwe', 'injection', 'auth', 'sanitize'],
      template: 'Perform a rigorous application security audit on the following code. Identify vulnerabilities (OWASP Top 10, sanitization, injection, authentication, authorization flaws) and provide secure mitigations:\n\n'
    },
    {
      id: 'tests',
      command: '/tests',
      title: 'Generate Unit Tests',
      icon: '🧪',
      category: 'Testing',
      pinned: true,
      description: 'Comprehensive test suite including happy path, boundary, and error cases',
      keywords: ['tests', 'unit', 'test', 'jest', 'vitest', 'pytest', 'tdd', 'coverage', 'edge cases'],
      template: 'Write a comprehensive, production-grade test suite for the following code, covering positive happy paths, edge cases, boundary conditions, and error states:\n\n'
    },
    {
      id: 'tldr',
      command: '/tldr',
      title: 'TL;DR Summary',
      icon: '📝',
      category: 'Writing',
      pinned: true,
      description: 'Concise executive summary with key takeaways and action points',
      keywords: ['tldr', 'summary', 'summarize', 'brief', 'executive', 'takeaways', 'action items'],
      template: 'Provide a concise TL;DR executive summary of the following text, conversation, or documentation, highlighting key decisions, takeaways, and action items:\n\n'
    },
    {
      id: 'continue',
      command: '/continue',
      title: 'Continue Generation',
      icon: '🔄',
      category: 'Workflow',
      pinned: true,
      description: 'Continue generation from where it stopped without repeating code',
      keywords: ['continue', 'proceed', 'go on', 'keep going', 'next'],
      template: 'Continue generating from where you left off. Maintain the exact same code structure, context, style, and formatting without repeating prior code.'
    },
    {
      id: 'optimize',
      command: '/optimize',
      title: 'Optimize & Accelerate',
      icon: '🚀',
      category: 'Performance',
      pinned: false,
      description: 'Optimize algorithms, memory allocation, and query execution',
      keywords: ['optimize', 'fast', 'speed', 'memory', 'perf', 'big-o', 'latency', 'cache'],
      template: 'Analyze and optimize the following code for maximum runtime performance, memory efficiency, and minimal algorithmic complexity (Big-O):\n\n'
    },
    {
      id: 'review',
      command: '/review',
      title: 'Senior Code Review',
      icon: '💬',
      category: 'Review',
      pinned: false,
      description: 'Senior architectural review with maintainability and edge case feedback',
      keywords: ['review', 'cr', 'pr', 'architecture', 'critique', 'feedback'],
      template: 'Conduct a thorough code review on the following code. Provide constructive feedback on architecture, maintainability, type safety, and edge-case handling:\n\n'
    },
    {
      id: 'format',
      command: '/format',
      title: 'Clean & Format',
      icon: '🎨',
      category: 'Formatting',
      pinned: false,
      description: 'Format according to standard idiomatic conventions and style guides',
      keywords: ['format', 'prettier', 'lint', 'style', 'clean', 'indent'],
      template: 'Clean up, reformat, and organize the following code according to idiomatic best practices and clean code conventions:\n\n'
    },
    {
      id: 'docs',
      command: '/docs',
      title: 'Generate Documentation',
      icon: '📋',
      category: 'Documentation',
      pinned: false,
      description: 'Generate JSDoc/docstrings, type definitions, and markdown docs',
      keywords: ['docs', 'documentation', 'jsdoc', 'docstring', 'readme', 'api'],
      template: 'Generate comprehensive documentation, type definitions, and detailed JSDoc/docstrings for all exported functions and types in the following code:\n\n'
    },
    {
      id: 'plan',
      command: '/plan',
      title: 'Implementation Plan',
      icon: '🎯',
      category: 'Planning',
      pinned: false,
      description: 'Step-by-step implementation roadmap with testing strategy',
      keywords: ['plan', 'roadmap', 'steps', 'architecture', 'implementation', 'spec'],
      template: 'Create a detailed, step-by-step implementation plan for the following feature or task, including architectural decisions, testing strategy, and risk mitigation:\n\n'
    }
  ];

  const DEFAULT_USER_MACROS = [
    {
      id: 'macro-my-stack',
      command: '/my-stack',
      title: 'My Tech Stack',
      icon: '📦',
      category: 'Custom',
      pinned: false,
      description: 'Standard tech stack & architecture requirements',
      keywords: ['stack', 'typescript', 'react', 'node', 'architecture'],
      template: 'Here is our tech stack: Node.js, TypeScript, PostgreSQL, React. Adhere to strict type safety, modular design, and clean architecture best practices.\n\n',
      isCustom: true,
      createdAt: Date.now()
    }
  ];

  // Storage keys
  const STORAGE_KEY_USER_MACROS = 'multiai_user_macros';
  const STORAGE_KEY_BAR_VISIBLE = 'multiai_macro_bar_visible';
  const STORAGE_KEY_BAR_COLLAPSED = 'multiai_macro_bar_collapsed';
  const STORAGE_KEY_BAR_POSITION = 'multiai_macro_bar_position';

  // State
  let userMacros = [];
  let isBarVisible = true;
  let isBarCollapsed = false;
  let barPosition = 'bottom'; // 'bottom' | 'top'
  let isDropdownOpen = false;
  let isEditorOpen = false;
  let searchQuery = '';
  let selectedIndex = 0;
  let currentFilteredList = [];
  let toastTimer = null;

  // DOM Elements
  let barEl = null;
  let chipsWrapEl = null;
  let dropdownBackdropEl = null;
  let dropdownModalEl = null;
  let dropdownSearchInputEl = null;
  let dropdownListEl = null;
  let editorBackdropEl = null;
  let editorFormEl = null;
  let toastEl = null;

  // =========================================================================
  // 2. Storage Helpers & ID Generation
  // =========================================================================

  function generateId() {
    return 'macro-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
  }

  function loadUserMacros() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_USER_MACROS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          userMacros = parsed;
          return;
        }
      }
    } catch (e) {
      console.warn('[PromptMacros] Failed to load user macros from storage:', e);
    }
    // Seed default if not yet initialized
    userMacros = [...DEFAULT_USER_MACROS];
    saveUserMacrosToStorage();
  }

  function saveUserMacrosToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY_USER_MACROS, JSON.stringify(userMacros));
    } catch (e) {
      console.error('[PromptMacros] Failed to save user macros:', e);
    }
  }

  function loadPreferences() {
    try {
      const visible = localStorage.getItem(STORAGE_KEY_BAR_VISIBLE);
      if (visible !== null) isBarVisible = visible !== 'false';

      const collapsed = localStorage.getItem(STORAGE_KEY_BAR_COLLAPSED);
      if (collapsed !== null) isBarCollapsed = collapsed === 'true';

      const pos = localStorage.getItem(STORAGE_KEY_BAR_POSITION);
      if (pos === 'top' || pos === 'bottom') barPosition = pos;
    } catch (_) {}
  }

  function savePreferences() {
    try {
      localStorage.setItem(STORAGE_KEY_BAR_VISIBLE, isBarVisible ? 'true' : 'false');
      localStorage.setItem(STORAGE_KEY_BAR_COLLAPSED, isBarCollapsed ? 'true' : 'false');
      localStorage.setItem(STORAGE_KEY_BAR_POSITION, barPosition);
    } catch (_) {}
  }

  function getAllMacros() {
    return [...BUILTIN_MACROS, ...userMacros];
  }

  // =========================================================================
  // 3. Webview Resolution & Robust DOM Text Injection
  // =========================================================================

  function getActiveWebview() {
    // 1. Check window.hubAPI if available
    if (window.hubAPI && typeof window.hubAPI.getActiveId === 'function') {
      try {
        const activeId = window.hubAPI.getActiveId();
        if (activeId) {
          const wv = document.querySelector(`#webview-host webview[data-id="${activeId}"]`);
          if (wv) return wv;
        }
      } catch (_) {}
    }

    // 2. Check window.activeId
    if (window.activeId) {
      const wv = document.querySelector(`#webview-host webview[data-id="${window.activeId}"]`);
      if (wv) return wv;
    }

    // 3. Active class on webview element
    const activeWv = document.querySelector('#webview-host webview.active');
    if (activeWv) return activeWv;

    // 4. First visible webview in host
    const allWebviews = document.querySelectorAll('#webview-host webview');
    for (let i = 0; i < allWebviews.length; i++) {
      const wv = allWebviews[i];
      if (wv.offsetParent !== null || wv.style.display !== 'none') {
        return wv;
      }
    }

    // 5. Any webview present
    return allWebviews[0] || null;
  }

  /**
   * Generates guest injection script that locates chat input
   * (ProseMirror, Lexical, Quill, Rich-Textarea, or standard Textarea)
   * and prepends or injects the instruction, then focuses and preserves React state.
   */
  function buildGuestInjectionScript(macroText) {
    const encoded = JSON.stringify(macroText);
    return `
(function() {
  const macro = ${encoded};

  function fireInputEvents(el) {
    try {
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    } catch (_) {}
  }

  function setCursorToEnd(el) {
    try {
      if (el.setSelectionRange && typeof el.value === 'string') {
        el.setSelectionRange(el.value.length, el.value.length);
      } else if (window.getSelection && document.createRange) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch (_) {}
  }

  // 1. ContentEditable elements (Claude, ChatGPT, Gemini, Lexical, ProseMirror)
  const editableSelectors = [
    'div.ProseMirror[contenteditable="true"]',
    '#prompt-textarea',
    'rich-textarea div[contenteditable="true"]',
    'div[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"]',
    '[role="textbox"]'
  ];

  for (let sel of editableSelectors) {
    const el = document.querySelector(sel);
    if (el) {
      el.focus();
      const existingText = (el.innerText || el.textContent || '').trim();
      let combined = macro;
      if (existingText && !existingText.startsWith(macro.trim())) {
        combined = macro.trimEnd() + '\\n\\n' + existingText;
      }

      let inserted = false;
      try {
        document.execCommand('selectAll', false, null);
        inserted = document.execCommand('insertText', false, combined);
      } catch (e) {}

      if (!inserted) {
        if (el.tagName && el.tagName.toLowerCase() === 'textarea') {
          el.value = combined;
        } else {
          el.innerText = combined;
        }
      }
      fireInputEvents(el);
      setCursorToEnd(el);
      return { success: true, target: 'contenteditable', mode: existingText ? 'prepended' : 'injected' };
    }
  }

  // 2. Textarea elements (DeepSeek, Perplexity, Mistral, Poe, HuggingChat, Qwen)
  const textarea = document.querySelector('textarea#chat-input, textarea');
  if (textarea) {
    textarea.focus();
    const existingText = (textarea.value || '').trim();
    let combined = macro;
    if (existingText && !existingText.startsWith(macro.trim())) {
      combined = macro.trimEnd() + '\\n\\n' + existingText;
    }
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
    if (setter) {
      setter.call(textarea, combined);
    } else {
      textarea.value = combined;
    }
    fireInputEvents(textarea);
    setCursorToEnd(textarea);
    return { success: true, target: 'textarea', mode: existingText ? 'prepended' : 'injected' };
  }

  return { success: false, reason: 'no_input_element_found' };
})();
`;
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch (e) {
      console.error('[PromptMacros] Clipboard copy failed:', e);
      return false;
    }
  }

  async function injectMacro(macroText, label = 'Macro') {
    const wv = getActiveWebview();

    if (!wv) {
      await copyToClipboard(macroText);
      showToast(`📋 Copied ${label} to clipboard!`);
      return false;
    }

    try {
      const script = buildGuestInjectionScript(macroText);
      const result = await wv.executeJavaScript(script).catch(() => null);

      if (result && result.success) {
        const actionWord = result.mode === 'prepended' ? 'Prepended' : 'Injected';
        showToast(`⚡ ${actionWord} ${label} into active chat!`);
        return true;
      }

      // Check fallback via window.PromptLibrary if available
      if (window.PromptLibrary && typeof window.PromptLibrary.injectTextIntoActiveChat === 'function') {
        const fallbackSuccess = await window.PromptLibrary.injectTextIntoActiveChat(macroText, label).catch(() => false);
        if (fallbackSuccess) return true;
      }

      // Fallback to clipboard
      await copyToClipboard(macroText);
      showToast(`⚠️ Chat box not found. Copied ${label} to clipboard!`);
      return false;
    } catch (err) {
      console.warn('[PromptMacros] Injection error, falling back to clipboard:', err);
      await copyToClipboard(macroText);
      showToast(`⚠️ Copied ${label} to clipboard!`);
      return false;
    }
  }

  function executeMacro(macroOrId) {
    let macro = null;
    if (typeof macroOrId === 'object' && macroOrId !== null) {
      macro = macroOrId;
    } else {
      const all = getAllMacros();
      const idOrCmd = String(macroOrId).trim().toLowerCase();
      macro = all.find(m => m.id.toLowerCase() === idOrCmd || m.command.toLowerCase() === idOrCmd);
    }

    if (!macro) {
      showToast(`⚠️ Command not found: ${macroOrId}`);
      return;
    }

    // Close dropdown if open
    closeDropdown();

    // Execute injection
    injectMacro(macro.template, macro.command);
  }

  // =========================================================================
  // 4. UI Construction & Toast Notifications
  // =========================================================================

  function showToast(message, duration = 2400) {
    // If hubAPI has showToast, also trigger it for unified theme
    if (window.hubAPI && typeof window.hubAPI.showToast === 'function') {
      try {
        window.hubAPI.showToast(message, duration);
      } catch (_) {}
    }

    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, duration);
  }

  function setWebviewPointerEvents(enabled) {
    const webviews = document.querySelectorAll('#webview-host webview');
    webviews.forEach(wv => {
      wv.style.pointerEvents = enabled ? '' : 'none';
    });
  }

  function ensureElementsInDOM() {
    // 1. Toast
    if (!document.getElementById('macro-toast')) {
      toastEl = document.createElement('div');
      toastEl.id = 'macro-toast';
      toastEl.className = 'hidden';
      document.body.appendChild(toastEl);
    } else {
      toastEl = document.getElementById('macro-toast');
    }

    // 2. Floating Macro Bar Container
    if (!document.getElementById('floating-macro-bar')) {
      barEl = document.createElement('div');
      barEl.id = 'floating-macro-bar';
      if (!isBarVisible) barEl.classList.add('hidden');
      if (isBarCollapsed) barEl.classList.add('collapsed');
      if (barPosition === 'top') barEl.classList.add('pos-top');

      barEl.innerHTML = `
        <button class="macro-bar-trigger-btn" id="macro-bar-trigger-btn" title="Open Slash Commands (Ctrl+/)">
          <span class="macro-slash-icon">/</span>
          <span class="macro-bar-brand">Macros</span>
          <span class="macro-kbd-hint">Ctrl+/</span>
        </button>
        <div class="macro-bar-divider"></div>
        <div id="macro-chips-wrap"></div>
        <button class="macro-chip-btn" id="macro-bar-add-btn" title="Create Custom User Macro">+</button>
        <button class="macro-chip-btn" id="macro-bar-collapse-btn" title="Collapse / Expand Bar">▾</button>
      `;

      // Mount inside #stage or fallback to document.body
      const stage = document.getElementById('stage') || document.body;
      stage.appendChild(barEl);

      chipsWrapEl = barEl.querySelector('#macro-chips-wrap');

      // Attach bar header listeners
      const triggerBtn = barEl.querySelector('#macro-bar-trigger-btn');
      if (triggerBtn) {
        triggerBtn.addEventListener('click', () => {
          if (isBarCollapsed) {
            toggleCollapse(false);
          } else {
            toggleDropdown();
          }
        });
      }

      const addBtn = barEl.querySelector('#macro-bar-add-btn');
      if (addBtn) {
        addBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openCustomMacroModal();
        });
      }

      const collapseBtn = barEl.querySelector('#macro-bar-collapse-btn');
      if (collapseBtn) {
        collapseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleCollapse();
        });
      }
    } else {
      barEl = document.getElementById('floating-macro-bar');
      chipsWrapEl = barEl.querySelector('#macro-chips-wrap');
    }

    // 3. Autocomplete Dropdown Modal & Backdrop
    if (!document.getElementById('macro-dropdown-backdrop')) {
      dropdownBackdropEl = document.createElement('div');
      dropdownBackdropEl.id = 'macro-dropdown-backdrop';
      dropdownBackdropEl.className = 'hidden';

      dropdownBackdropEl.innerHTML = `
        <div id="macro-dropdown-modal" role="dialog" aria-modal="true">
          <div class="macro-dd-header">
            <span class="macro-dd-icon">/</span>
            <input type="text" id="macro-dropdown-search" class="macro-dd-input" placeholder="Type a slash command or macro (e.g. /fix, /refactor, /explain)…" autocomplete="off" spellcheck="false" />
            <div class="macro-dd-header-actions">
              <span class="macro-dd-shortcut-badge">Esc to close</span>
              <button class="macro-dd-close-btn" id="macro-dd-close-btn" title="Close (Esc)">✕</button>
            </div>
          </div>
          <div class="macro-dd-list" id="macro-dropdown-list"></div>
          <div class="macro-dd-footer">
            <div class="macro-dd-footer-hints">
              <span>↑↓ Navigate</span>
              <span>↵ Run</span>
              <span>1..9 Fast Key</span>
            </div>
            <button class="macro-dd-footer-btn" id="macro-dd-create-btn">+ New Custom Macro</button>
          </div>
        </div>
      `;

      document.body.appendChild(dropdownBackdropEl);

      dropdownModalEl = dropdownBackdropEl.querySelector('#macro-dropdown-modal');
      dropdownSearchInputEl = dropdownBackdropEl.querySelector('#macro-dropdown-search');
      dropdownListEl = dropdownBackdropEl.querySelector('#macro-dropdown-list');

      // Backdrop click closes
      dropdownBackdropEl.addEventListener('click', (e) => {
        if (e.target === dropdownBackdropEl) closeDropdown();
      });

      // Close button
      const closeBtn = dropdownBackdropEl.querySelector('#macro-dd-close-btn');
      if (closeBtn) closeBtn.addEventListener('click', closeDropdown);

      // Create button in footer
      const createBtn = dropdownBackdropEl.querySelector('#macro-dd-create-btn');
      if (createBtn) {
        createBtn.addEventListener('click', () => {
          closeDropdown();
          openCustomMacroModal();
        });
      }

      // Search input input event
      if (dropdownSearchInputEl) {
        dropdownSearchInputEl.addEventListener('input', (e) => {
          searchQuery = e.target.value;
          selectedIndex = 0;
          renderDropdownList();
        });
      }
    } else {
      dropdownBackdropEl = document.getElementById('macro-dropdown-backdrop');
      dropdownModalEl = dropdownBackdropEl.querySelector('#macro-dropdown-modal');
      dropdownSearchInputEl = dropdownBackdropEl.querySelector('#macro-dropdown-search');
      dropdownListEl = dropdownBackdropEl.querySelector('#macro-dropdown-list');
    }

    // 4. Custom User Macro Editor Modal & Backdrop
    if (!document.getElementById('macro-editor-backdrop')) {
      editorBackdropEl = document.createElement('div');
      editorBackdropEl.id = 'macro-editor-backdrop';
      editorBackdropEl.className = 'hidden';

      editorBackdropEl.innerHTML = `
        <div id="macro-editor-modal" role="dialog" aria-modal="true">
          <div class="macro-ed-header">
            <div class="macro-ed-title" id="macro-ed-modal-title">
              <span>✎</span>
              <span>Create Custom Macro</span>
            </div>
            <button class="macro-dd-close-btn" id="macro-ed-close-btn" title="Close (Esc)">✕</button>
          </div>
          <form id="macro-editor-form" class="macro-ed-body">
            <input type="hidden" id="macro-ed-id" />
            <div class="macro-form-row">
              <div class="macro-form-col" style="flex: 1.4;">
                <label class="macro-field-label" for="macro-ed-cmd">Command Trigger <span class="macro-field-hint">(e.g. /my-stack)</span></label>
                <input type="text" id="macro-ed-cmd" class="macro-input macro-input-mono" placeholder="/my-command" required />
              </div>
              <div class="macro-form-col" style="flex: 2;">
                <label class="macro-field-label" for="macro-ed-title">Display Title</label>
                <input type="text" id="macro-ed-title" class="macro-input" placeholder="e.g. My Tech Stack" required />
              </div>
              <div class="macro-form-col" style="flex: 0.8;">
                <label class="macro-field-label" for="macro-ed-icon">Icon / Emoji</label>
                <input type="text" id="macro-ed-icon" class="macro-input" placeholder="⚡" maxlength="4" value="⚡" />
              </div>
            </div>

            <div class="macro-form-col">
              <label class="macro-field-label" for="macro-ed-desc">Short Description <span class="macro-field-hint">(optional)</span></label>
              <input type="text" id="macro-ed-desc" class="macro-input" placeholder="Brief explanation of when to use this macro…" />
            </div>

            <div class="macro-form-col">
              <label class="macro-field-label" for="macro-ed-template">Prompt Instruction Template <span class="macro-field-hint">(Prepends to active chat)</span></label>
              <textarea id="macro-ed-template" class="macro-input macro-textarea" placeholder="Enter prompt instruction to inject...&#10;&#10;e.g.:&#10;Here is our tech stack: Node.js, TypeScript, PostgreSQL. Adhere to strict type safety..." required></textarea>
            </div>

            <label class="macro-checkbox-label">
              <input type="checkbox" id="macro-ed-pinned" checked />
              <span>Pin to Floating Macro Bar</span>
            </label>
          </form>
          <div class="macro-ed-actions">
            <button type="button" class="macro-btn-danger hidden" id="macro-ed-delete-btn">Delete</button>
            <button type="button" class="macro-btn-secondary" id="macro-ed-cancel-btn">Cancel</button>
            <button type="button" class="macro-btn-primary" id="macro-ed-save-btn">Save Macro</button>
          </div>
        </div>
      `;

      document.body.appendChild(editorBackdropEl);

      editorFormEl = editorBackdropEl.querySelector('#macro-editor-form');

      // Close handlers
      editorBackdropEl.addEventListener('click', (e) => {
        if (e.target === editorBackdropEl) closeCustomMacroModal();
      });

      const edCloseBtn = editorBackdropEl.querySelector('#macro-ed-close-btn');
      if (edCloseBtn) edCloseBtn.addEventListener('click', closeCustomMacroModal);

      const edCancelBtn = editorBackdropEl.querySelector('#macro-ed-cancel-btn');
      if (edCancelBtn) edCancelBtn.addEventListener('click', closeCustomMacroModal);

      const edSaveBtn = editorBackdropEl.querySelector('#macro-ed-save-btn');
      if (edSaveBtn) edSaveBtn.addEventListener('click', handleSaveMacroFromEditor);

      const edDeleteBtn = editorBackdropEl.querySelector('#macro-ed-delete-btn');
      if (edDeleteBtn) edDeleteBtn.addEventListener('click', handleDeleteMacroFromEditor);
    } else {
      editorBackdropEl = document.getElementById('macro-editor-backdrop');
      editorFormEl = editorBackdropEl.querySelector('#macro-editor-form');
    }
  }

  // =========================================================================
  // 5. Rendering: Floating Bar Chips & Autocomplete Dropdown
  // =========================================================================

  function renderBarChips() {
    if (!chipsWrapEl) return;
    chipsWrapEl.innerHTML = '';

    // Collect chips: popular built-in pinned macros + any user pinned macros
    const builtins = BUILTIN_MACROS.filter(m => m.pinned);
    const userPinned = userMacros.filter(m => m.pinned);
    const chips = [...builtins, ...userPinned];

    chips.forEach(macro => {
      const chip = document.createElement('button');
      chip.className = `macro-chip ${macro.isCustom ? 'macro-chip-custom' : ''}`;
      chip.dataset.cmd = macro.command;
      chip.title = `${macro.title} (${macro.command}) • Click to inject into active AI chat`;

      chip.innerHTML = `
        <span class="macro-icon">${macro.icon || '⚡'}</span>
        <span class="macro-name">${macro.command}</span>
      `;

      chip.addEventListener('click', (e) => {
        e.preventDefault();
        executeMacro(macro);
      });

      chipsWrapEl.appendChild(chip);
    });
  }

  function filterMacros(query) {
    const all = getAllMacros();
    const cleanQuery = (query || '').toLowerCase().trim();

    if (!cleanQuery) {
      return all;
    }

    const needle = cleanQuery.startsWith('/') ? cleanQuery.slice(1) : cleanQuery;

    return all.filter(macro => {
      const cmd = macro.command.toLowerCase().replace(/^\//, '');
      const title = (macro.title || '').toLowerCase();
      const desc = (macro.description || '').toLowerCase();
      const keywords = Array.isArray(macro.keywords) ? macro.keywords.map(k => k.toLowerCase()) : [];

      if (cmd.includes(needle)) return true;
      if (title.includes(needle)) return true;
      if (desc.includes(needle)) return true;
      if (keywords.some(k => k.includes(needle))) return true;

      return false;
    });
  }

  function renderDropdownList() {
    if (!dropdownListEl) return;
    dropdownListEl.innerHTML = '';

    currentFilteredList = filterMacros(searchQuery);

    if (currentFilteredList.length === 0) {
      dropdownListEl.innerHTML = `
        <div class="macro-dd-empty">
          No macros matching "<strong>${escapeHtml(searchQuery)}</strong>".
          <div style="margin-top: 10px;">
            <button class="macro-dd-footer-btn" onclick="window.PromptMacros.openCustomMacroModal({ command: '${escapeHtml(searchQuery)}' })">+ Create as Custom Macro</button>
          </div>
        </div>
      `;
      return;
    }

    // Clamp selectedIndex
    if (selectedIndex < 0) selectedIndex = 0;
    if (selectedIndex >= currentFilteredList.length) selectedIndex = currentFilteredList.length - 1;

    currentFilteredList.forEach((macro, index) => {
      const isSelected = index === selectedIndex;
      const shortcutNum = index < 9 ? (index + 1) : null;

      const item = document.createElement('div');
      item.className = `macro-dd-item ${isSelected ? 'selected' : ''}`;
      item.dataset.index = index;

      item.innerHTML = `
        <div class="macro-dd-item-icon">${macro.icon || '⚡'}</div>
        <div class="macro-dd-item-content">
          <div class="macro-dd-item-top">
            <span class="macro-dd-cmd">${escapeHtml(macro.command)}</span>
            <span class="macro-dd-title">${escapeHtml(macro.title)}</span>
            ${macro.isCustom ? '<span class="macro-dd-custom-tag">Custom</span>' : ''}
          </div>
          <div class="macro-dd-desc">${escapeHtml(macro.description || macro.template.slice(0, 80))}</div>
        </div>
        ${shortcutNum ? `<span class="macro-dd-item-badge" title="Press key ${shortcutNum} to run instantly">${shortcutNum}</span>` : ''}
      `;

      item.addEventListener('click', () => {
        executeMacro(macro);
      });

      item.addEventListener('mouseenter', () => {
        selectedIndex = index;
        updateSelectedHighlight();
      });

      dropdownListEl.appendChild(item);
    });

    scrollSelectedItemIntoView();
  }

  function updateSelectedHighlight() {
    if (!dropdownListEl) return;
    const items = dropdownListEl.querySelectorAll('.macro-dd-item');
    items.forEach((el, idx) => {
      el.classList.toggle('selected', idx === selectedIndex);
    });
  }

  function scrollSelectedItemIntoView() {
    if (!dropdownListEl) return;
    const selectedEl = dropdownListEl.querySelector('.macro-dd-item.selected');
    if (selectedEl) {
      selectedEl.scrollIntoView({ block: 'nearest' });
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // =========================================================================
  // 6. Modal Open / Close & Lifecycle
  // =========================================================================

  function openDropdown() {
    ensureElementsInDOM();
    if (!dropdownBackdropEl) return;

    isDropdownOpen = true;
    searchQuery = '';
    selectedIndex = 0;

    if (dropdownSearchInputEl) {
      dropdownSearchInputEl.value = '';
    }

    renderDropdownList();
    dropdownBackdropEl.classList.remove('hidden');
    setWebviewPointerEvents(false);

    // Auto-focus search input
    setTimeout(() => {
      if (dropdownSearchInputEl) dropdownSearchInputEl.focus();
    }, 60);
  }

  function closeDropdown() {
    if (!dropdownBackdropEl) return;
    isDropdownOpen = false;
    dropdownBackdropEl.classList.add('hidden');
    if (!isEditorOpen) setWebviewPointerEvents(true);
  }

  function toggleDropdown() {
    if (isDropdownOpen) {
      closeDropdown();
    } else {
      openDropdown();
    }
  }

  function openCustomMacroModal(presetData = null) {
    ensureElementsInDOM();
    if (!editorBackdropEl) return;

    isEditorOpen = true;
    const titleEl = document.getElementById('macro-ed-modal-title');
    const idInput = document.getElementById('macro-ed-id');
    const cmdInput = document.getElementById('macro-ed-cmd');
    const titleInput = document.getElementById('macro-ed-title');
    const iconInput = document.getElementById('macro-ed-icon');
    const descInput = document.getElementById('macro-ed-desc');
    const templateInput = document.getElementById('macro-ed-template');
    const pinnedInput = document.getElementById('macro-ed-pinned');
    const deleteBtn = document.getElementById('macro-ed-delete-btn');

    if (presetData && presetData.id && presetData.isCustom) {
      // Editing existing custom macro
      if (titleEl) titleEl.innerHTML = `<span>✎</span><span>Edit Custom Macro</span>`;
      if (idInput) idInput.value = presetData.id;
      if (cmdInput) cmdInput.value = presetData.command || '';
      if (titleInput) titleInput.value = presetData.title || '';
      if (iconInput) iconInput.value = presetData.icon || '⚡';
      if (descInput) descInput.value = presetData.description || '';
      if (templateInput) templateInput.value = presetData.template || '';
      if (pinnedInput) pinnedInput.checked = !!presetData.pinned;
      if (deleteBtn) deleteBtn.classList.remove('hidden');
    } else {
      // Creating new
      if (titleEl) titleEl.innerHTML = `<span>✎</span><span>Create Custom Macro</span>`;
      if (idInput) idInput.value = '';
      if (cmdInput) cmdInput.value = (presetData && presetData.command) ? (presetData.command.startsWith('/') ? presetData.command : '/' + presetData.command) : '';
      if (titleInput) titleInput.value = '';
      if (iconInput) iconInput.value = '⚡';
      if (descInput) descInput.value = '';
      if (templateInput) templateInput.value = '';
      if (pinnedInput) pinnedInput.checked = true;
      if (deleteBtn) deleteBtn.classList.add('hidden');
    }

    editorBackdropEl.classList.remove('hidden');
    setWebviewPointerEvents(false);

    setTimeout(() => {
      if (cmdInput) cmdInput.focus();
    }, 60);
  }

  function closeCustomMacroModal() {
    if (!editorBackdropEl) return;
    isEditorOpen = false;
    editorBackdropEl.classList.add('hidden');
    if (!isDropdownOpen) setWebviewPointerEvents(true);
  }

  function handleSaveMacroFromEditor() {
    const idInput = document.getElementById('macro-ed-id');
    const cmdInput = document.getElementById('macro-ed-cmd');
    const titleInput = document.getElementById('macro-ed-title');
    const iconInput = document.getElementById('macro-ed-icon');
    const descInput = document.getElementById('macro-ed-desc');
    const templateInput = document.getElementById('macro-ed-template');
    const pinnedInput = document.getElementById('macro-ed-pinned');

    let command = (cmdInput?.value || '').trim();
    if (!command) {
      alert('Please enter a command trigger (e.g. /my-stack).');
      cmdInput?.focus();
      return;
    }
    if (!command.startsWith('/')) {
      command = '/' + command;
    }

    const title = (titleInput?.value || '').trim() || command;
    const template = (templateInput?.value || '').trim();
    if (!template) {
      alert('Please enter a prompt instruction template.');
      templateInput?.focus();
      return;
    }

    const icon = (iconInput?.value || '').trim() || '⚡';
    const description = (descInput?.value || '').trim();
    const pinned = !!pinnedInput?.checked;
    const existingId = idInput?.value;

    if (existingId) {
      // Update existing
      const idx = userMacros.findIndex(m => m.id === existingId);
      if (idx >= 0) {
        userMacros[idx] = {
          ...userMacros[idx],
          command,
          title,
          icon,
          description,
          template,
          pinned,
          updatedAt: Date.now()
        };
        showToast(`✓ Updated custom macro "${command}"`);
      }
    } else {
      // Add new
      const newMacro = {
        id: generateId(),
        command,
        title,
        icon,
        category: 'Custom',
        description,
        template,
        pinned,
        isCustom: true,
        createdAt: Date.now()
      };
      userMacros.unshift(newMacro);
      showToast(`✓ Created custom macro "${command}"`);
    }

    saveUserMacrosToStorage();
    closeCustomMacroModal();
    renderBarChips();
    if (isDropdownOpen) renderDropdownList();
  }

  function handleDeleteMacroFromEditor() {
    const idInput = document.getElementById('macro-ed-id');
    const id = idInput?.value;
    if (!id) return;

    const macro = userMacros.find(m => m.id === id);
    if (!macro) return;

    if (!confirm(`Delete custom macro "${macro.command}"?`)) return;

    userMacros = userMacros.filter(m => m.id !== id);
    saveUserMacrosToStorage();
    closeCustomMacroModal();
    renderBarChips();
    if (isDropdownOpen) renderDropdownList();
    showToast(`Deleted custom macro "${macro.command}"`);
  }

  // =========================================================================
  // 7. Bar Visibility, Position & Collapse Controls
  // =========================================================================

  function toggleBar(forceShow = null) {
    ensureElementsInDOM();
    if (!barEl) return;
    if (forceShow !== null) {
      isBarVisible = forceShow;
    } else {
      isBarVisible = !isBarVisible;
    }
    barEl.classList.toggle('hidden', !isBarVisible);
    savePreferences();
  }

  function showBar() {
    toggleBar(true);
  }

  function hideBar() {
    toggleBar(false);
  }

  function toggleCollapse(forceCollapse = null) {
    ensureElementsInDOM();
    if (!barEl) return;
    if (forceCollapse !== null) {
      isBarCollapsed = forceCollapse;
    } else {
      isBarCollapsed = !isBarCollapsed;
    }
    barEl.classList.toggle('collapsed', isBarCollapsed);
    savePreferences();
  }

  function setPosition(pos) {
    if (pos !== 'top' && pos !== 'bottom') return;
    ensureElementsInDOM();
    barPosition = pos;
    if (barEl) {
      barEl.classList.toggle('pos-top', pos === 'top');
    }
    savePreferences();
  }

  // =========================================================================
  // 8. Global Keyboard Listener & Shortcut Engine
  // =========================================================================

  function isTypingContext(target) {
    if (!target) return false;
    const tag = (target.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || target.isContentEditable;
  }

  function handleGlobalKeyDown(e) {
    const mod = e.ctrlKey || e.metaKey;
    const isShift = e.shiftKey;
    const key = e.key;

    // 1. Hotkey Ctrl+/ or Cmd+/: Open Slash Command & Macro Dropdown
    if (mod && (key === '/' || key === '?')) {
      e.preventDefault();
      e.stopPropagation();
      toggleDropdown();
      return;
    }

    // 2. Navigation when dropdown is open
    if (isDropdownOpen) {
      // Escape: close dropdown
      if (key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeDropdown();
        return;
      }

      // 1..9 Number hotkeys: instantly trigger the corresponding item!
      // Triggers if single number key is pressed when search input is empty or when mod/alt is pressed
      if (!isShift && key >= '1' && key <= '9') {
        const num = parseInt(key, 10);
        const targetIndex = num - 1;
        if (targetIndex >= 0 && targetIndex < currentFilteredList.length) {
          // If search input is focused but empty or user pressed Alt+num/Ctrl+num
          if (document.activeElement === dropdownSearchInputEl && dropdownSearchInputEl.value.trim() === '') {
            e.preventDefault();
            e.stopPropagation();
            executeMacro(currentFilteredList[targetIndex]);
            return;
          }
          if (e.altKey) {
            e.preventDefault();
            e.stopPropagation();
            executeMacro(currentFilteredList[targetIndex]);
            return;
          }
        }
      }

      // Arrow Down
      if (key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (currentFilteredList.length > 0) {
          selectedIndex = (selectedIndex + 1) % currentFilteredList.length;
          updateSelectedHighlight();
          scrollSelectedItemIntoView();
        }
        return;
      }

      // Arrow Up
      if (key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (currentFilteredList.length > 0) {
          selectedIndex = (selectedIndex - 1 + currentFilteredList.length) % currentFilteredList.length;
          updateSelectedHighlight();
          scrollSelectedItemIntoView();
        }
        return;
      }

      // Enter
      if (key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (currentFilteredList.length > 0 && selectedIndex >= 0 && selectedIndex < currentFilteredList.length) {
          executeMacro(currentFilteredList[selectedIndex]);
        }
        return;
      }
    }

    // 3. Editor modal Escape
    if (isEditorOpen && key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeCustomMacroModal();
      return;
    }
  }

  // =========================================================================
  // 9. Public API: window.PromptMacros
  // =========================================================================

  const PromptMacros = {
    // Dropdown methods
    openDropdown,
    closeDropdown,
    toggleDropdown,

    // Macro execution & injection
    executeMacro,
    injectMacro,

    // Custom macro management
    openCustomMacroModal,
    closeCustomMacroModal,
    getBuiltinMacros: () => [...BUILTIN_MACROS],
    getUserMacros: () => [...userMacros],
    getAllMacros,
    addUserMacro: (data) => {
      let command = (data.command || '').trim();
      if (!command.startsWith('/')) command = '/' + command;
      const m = {
        id: data.id || generateId(),
        command,
        title: data.title || command,
        icon: data.icon || '⚡',
        category: 'Custom',
        description: data.description || '',
        template: data.template || '',
        pinned: data.pinned !== false,
        isCustom: true,
        createdAt: Date.now()
      };
      userMacros.unshift(m);
      saveUserMacrosToStorage();
      renderBarChips();
      if (isDropdownOpen) renderDropdownList();
      showToast(`✓ Added custom macro "${command}"`);
      return m;
    },
    updateUserMacro: (id, data) => {
      const idx = userMacros.findIndex(m => m.id === id);
      if (idx < 0) return null;
      userMacros[idx] = { ...userMacros[idx], ...data, updatedAt: Date.now() };
      saveUserMacrosToStorage();
      renderBarChips();
      if (isDropdownOpen) renderDropdownList();
      return userMacros[idx];
    },
    deleteUserMacro: (id) => {
      userMacros = userMacros.filter(m => m.id !== id);
      saveUserMacrosToStorage();
      renderBarChips();
      if (isDropdownOpen) renderDropdownList();
    },
    resetUserMacros: () => {
      userMacros = [...DEFAULT_USER_MACROS];
      saveUserMacrosToStorage();
      renderBarChips();
      if (isDropdownOpen) renderDropdownList();
    },

    // Floating bar methods
    showBar,
    hideBar,
    toggleBar,
    toggleCollapse,
    setPosition,

    // Utilities
    getActiveWebview,
    showToast,
    getState: () => ({
      isBarVisible,
      isBarCollapsed,
      barPosition,
      isDropdownOpen,
      isEditorOpen,
      macroCount: getAllMacros().length,
      userMacroCount: userMacros.length
    })
  };

  window.PromptMacros = PromptMacros;

  // =========================================================================
  // 10. Initialization
  // =========================================================================

  function init() {
    loadUserMacros();
    loadPreferences();
    ensureElementsInDOM();
    renderBarChips();
    document.addEventListener('keydown', handleGlobalKeyDown);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
