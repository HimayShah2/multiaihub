/**
 * MultiAI Hub — Code Snippet & Quick Drop-in Tool
 *
 * Desktop code formatter, multi-file packager, screenshot/media drop-in,
 * and 1-click active chat injector for MultiAI Hub.
 *
 * Exposed API on window.MediaSnippet:
 *   - openSnippetModal()
 *   - closeSnippetModal()
 *   - toggleSnippetModal()
 *   - detectLanguage(code, fileName)
 *   - formatSnippet(options)
 *   - dropIntoActiveChat()
 *   - copyFormattedPrompt()
 *   - addFileToBundle()
 *   - removeFileFromBundle()
 *   - getFiles()
 *   - getState()
 */

(function () {
  'use strict';

  // =========================================================================
  // 1. Module State
  // =========================================================================

  const MAX_BUNDLE_FILES = 5;

  const state = {
    isOpen: false,
    currentTab: 'editor', // 'editor' | 'preview'
    files: [
      {
        id: 'file-1',
        name: 'snippet.js',
        path: 'src/snippet.js',
        language: 'auto',
        detectedLanguage: 'javascript',
        content: ''
      }
    ],
    activeFileIndex: 0,
    taskIntent: 'fix', // 'fix' | 'review' | 'explain' | 'refactor' | 'test' | 'custom'
    customTaskText: '',
    options: {
      wrapFence: true,
      lineNumbers: false,
      contextHeader: true,
      stripLogs: false,
      collapseBlankLines: true
    },
    attachedScreenshot: null, // { name, dataUrl, size, width, height }
    stats: {
      tokens: 0,
      chars: 0,
      lines: 0,
      savedTokens: 0,
      savedChars: 0,
      savedPercent: 0
    }
  };

  const TASK_INTENTS = {
    fix: {
      id: 'fix',
      label: 'Fix Bug / Error',
      icon: '🐛',
      taskTag: 'Fix Error',
      preamble: 'Analyze the code, diagnose the bug or unexpected behavior, and provide a clean, production-grade fix explaining the root cause.'
    },
    review: {
      id: 'review',
      label: 'Code Review',
      icon: '🔍',
      taskTag: 'Review',
      preamble: 'Perform a comprehensive code review focusing on correctness, edge cases, potential race conditions, security vulnerabilities, and code smell.'
    },
    explain: {
      id: 'explain',
      label: 'Explain Logic',
      icon: '💡',
      taskTag: 'Explain',
      preamble: 'Break down and explain how this code operates step-by-step, including data flow, key algorithms, dependencies, and design patterns.'
    },
    refactor: {
      id: 'refactor',
      label: 'Refactor & Clean',
      icon: '⚡',
      taskTag: 'Refactor',
      preamble: 'Refactor this code to improve modularity, maintainability, readability, performance, and adherence to clean architecture and DRY principles.'
    },
    test: {
      id: 'test',
      label: 'Write Unit Tests',
      icon: '🧪',
      taskTag: 'Add Tests',
      preamble: 'Write a comprehensive test suite covering happy paths, edge cases, boundary conditions, and error states with clear assertions and mocks.'
    },
    custom: {
      id: 'custom',
      label: 'Custom Instruction',
      icon: '⚙️',
      taskTag: 'Custom Task',
      preamble: 'Follow the specific custom engineering guidelines provided below.'
    }
  };

  const SUPPORTED_LANGUAGES = [
    { id: 'auto', label: '✨ Auto-detect' },
    { id: 'javascript', label: 'JavaScript / TypeScript' },
    { id: 'python', label: 'Python' },
    { id: 'cpp', label: 'C / C++' },
    { id: 'rust', label: 'Rust' },
    { id: 'json', label: 'JSON' },
    { id: 'sql', label: 'SQL' },
    { id: 'html', label: 'HTML / CSS' },
    { id: 'go', label: 'Go' },
    { id: 'shell', label: 'Bash / Shell' },
    { id: 'log', label: 'Logs & Traces' },
    { id: 'markdown', label: 'Markdown' },
    { id: 'plaintext', label: 'Plain Text' }
  ];

  // =========================================================================
  // 2. Smart Language Detection
  // =========================================================================

  /**
   * Intelligently detects programming language from file name and code heuristics.
   */
  function detectLanguage(code, fileName = '') {
    // 1. File extension heuristics
    if (fileName && typeof fileName === 'string') {
      const ext = fileName.split('.').pop().toLowerCase();
      const extMap = {
        js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
        ts: 'javascript', tsx: 'javascript',
        py: 'python', pyw: 'python',
        cpp: 'cpp', cxx: 'cpp', cc: 'cpp', c: 'cpp', h: 'cpp', hpp: 'cpp',
        rs: 'rust',
        json: 'json',
        sql: 'sql',
        html: 'html', htm: 'html', css: 'html', scss: 'html', less: 'html',
        go: 'go',
        sh: 'shell', bash: 'shell', zsh: 'shell',
        log: 'log', txt: 'plaintext',
        md: 'markdown'
      };
      if (extMap[ext]) return extMap[ext];
    }

    if (!code || typeof code !== 'string') return 'plaintext';
    const trimmed = code.trim();

    // 2. JSON detection
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        JSON.parse(trimmed);
        return 'json';
      } catch (_) {
        if (/^[\s\r\n]*[{\[][\s\S]*"[a-zA-Z0-9_]+"\s*:/.test(trimmed)) {
          return 'json';
        }
      }
    }

    // 3. HTML / CSS
    if (/<!DOCTYPE\s+html|<html[\s>]|<body[\s>]|<div[\s>]|<script[\s>]|<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(trimmed)) {
      return 'html';
    }
    if (/(@media|@keyframes|@import|\.[\w-]+\s*\{|#[\w-]+\s*\{)[\s\S]*:(hover|active|focus|\s*display|\s*color|\s*margin|\s*padding|\s*background)/i.test(trimmed)) {
      return 'html';
    }

    // 4. Rust
    if (/\b(fn\s+\w+|let\s+mut\s+|impl\s+|use\s+std::|pub\s+(fn|struct|enum)|println!|match\s+\w+\s*\{|Result<.+>|Option<.+>)/.test(trimmed)) {
      return 'rust';
    }

    // 5. C / C++
    if (/(#include\s+<[a-z0-9_.]+>|std::(cout|cin|vector|string|make_shared)|nullptr|int\s+main\s*\(|template\s*<|namespace\s+\w+)/.test(trimmed)) {
      return 'cpp';
    }

    // 6. Python
    if (/\b(def\s+\w+\s*\(|import\s+[a-z0-9_]+|from\s+[a-z0-9_]+\s+import|class\s+\w+.*:|elif\s+|self\.[a-z0-9_]+|print\s*\(|__init__|__name__\s*==\s*['"]__main__['"])/.test(trimmed)) {
      return 'python';
    }

    // 7. Go
    if (/\b(package\s+\w+|func\s+\w+|fmt\.Print|type\s+\w+\s+struct|go\s+func)/.test(trimmed)) {
      return 'go';
    }

    // 8. SQL
    if (/\b(SELECT\s+[\s\S]+FROM|INSERT\s+INTO\s+\w+|UPDATE\s+\w+\s+SET|DELETE\s+FROM\s+\w+|CREATE\s+TABLE\s+\w+|ALTER\s+TABLE|DROP\s+TABLE)\b/i.test(trimmed)) {
      return 'sql';
    }

    // 9. Shell / Bash
    if (/^#!\/(bin|usr)\/(bash|sh|zsh)|\b(curl|wget|sudo|chmod|chown|grep|awk|sed|systemctl|docker|npm\s+run|git\s+commit)\b/.test(trimmed)) {
      return 'shell';
    }

    // 10. Logs & Traces
    if (/(\[\s*(INFO|WARN|ERROR|DEBUG|FATAL|TRACE)\s*\]|\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}|Exception in thread|Traceback \(most recent call last\):|at\s+[\w$.]+\s*\([^)]+:\d+:\d+\))/.test(trimmed)) {
      return 'log';
    }

    // 11. JavaScript / TypeScript
    if (/\b(const\s+\w+|let\s+\w+|var\s+\w+|function\s*\(?|import\s+.*from|export\s+(default|const|function|class)|console\.(log|error|warn)|async\s+function|=>\s*\{|require\(|interface\s+\w+|type\s+\w+\s*=)/.test(trimmed)) {
      return 'javascript';
    }

    // 12. Markdown
    if (/^#{1,6}\s+[\w\s]+|^>\s+[\w\s]+|^\s*[-*+]\s+\[[ x]\]/m.test(trimmed)) {
      return 'markdown';
    }

    return 'plaintext';
  }

  // =========================================================================
  // 3. Minification & Debug Log Stripper
  // =========================================================================

  /**
   * Strips extraneous debug logs (console.log, print, cout) and collapses blank lines to save tokens.
   */
  function stripDebugAndMinify(code, language) {
    if (!code || typeof code !== 'string') {
      return { code: '', originalChars: 0, newChars: 0, strippedCount: 0, savedChars: 0, savedPercent: 0 };
    }

    const originalChars = code.length;
    let cleaned = code;
    let strippedCount = 0;

    // Language-specific debug log removal
    if (language === 'javascript') {
      const consoleRegex = /(^[ \t]*)console\.(log|debug|info|warn|trace|time|timeEnd|dir|table)\s*\([\s\S]*?\);?[ \t]*(\r?\n|$)/gm;
      cleaned = cleaned.replace(consoleRegex, () => {
        strippedCount++;
        return '';
      });
    } else if (language === 'python') {
      const pyDebugRegex = /(^[ \t]*)(print\s*\([^)]*\)|logging\.(debug|info)\s*\([^)]*\))[ \t]*(\r?\n|$)/gm;
      cleaned = cleaned.replace(pyDebugRegex, () => {
        strippedCount++;
        return '';
      });
    } else if (language === 'cpp') {
      const cppDebugRegex = /(^[ \t]*)(std::cout\s*<<[^;]*;|printf\s*\([^)]*\);)[ \t]*(\r?\n|$)/gm;
      cleaned = cleaned.replace(cppDebugRegex, () => {
        strippedCount++;
        return '';
      });
    } else if (language === 'rust') {
      const rustDebugRegex = /(^[ \t]*)println!\s*\([^)]*\);?[ \t]*(\r?\n|$)/gm;
      cleaned = cleaned.replace(rustDebugRegex, () => {
        strippedCount++;
        return '';
      });
    }

    // Collapse multiple blank lines down to a single blank line
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

    // Trim trailing spaces per line
    cleaned = cleaned.replace(/[ \t]+$/gm, '');

    const newChars = cleaned.length;
    const savedChars = Math.max(0, originalChars - newChars);
    const savedPercent = originalChars > 0 ? Math.round((savedChars / originalChars) * 100) : 0;

    return {
      code: cleaned,
      originalChars,
      newChars,
      strippedCount,
      savedChars,
      savedPercent
    };
  }

  // =========================================================================
  // 4. Line Numbering Formatter
  // =========================================================================

  function addLineNumbers(code) {
    const lines = code.split('\n');
    const width = String(lines.length).length;
    return lines.map((line, idx) => {
      const num = String(idx + 1).padStart(width, ' ');
      return `${num} | ${line}`;
    }).join('\n');
  }

  // =========================================================================
  // 5. Prompt Formatter & Multi-File Bundler
  // =========================================================================

  /**
   * Generates the complete, polished Markdown prompt payload.
   */
  function formatSnippet(customOptions = {}) {
    const opts = Object.assign({}, state.options, customOptions);
    const intentObj = TASK_INTENTS[state.taskIntent] || TASK_INTENTS.fix;
    const taskTag = intentObj.taskTag;
    const preamble = state.taskIntent === 'custom' && state.customTaskText.trim()
      ? state.customTaskText.trim()
      : intentObj.preamble;

    const filesToBundle = state.files.filter(f => (f.content || '').trim().length > 0);

    // If no non-empty files exist, fallback to active file draft
    const targetFiles = filesToBundle.length > 0 ? filesToBundle : [state.files[state.activeFileIndex] || state.files[0]];

    const parts = [];

    // Check if multi-file bundle
    const isMultiFile = targetFiles.length > 1;

    if (isMultiFile) {
      // Multi-File Header
      if (opts.contextHeader) {
        parts.push(`Multi-File Codebase Bundle (${targetFiles.length} files) • Primary Task: [${taskTag}]`);
        parts.push('');
      }

      parts.push(`### Task & Objective`);
      parts.push(preamble);
      parts.push('');
      parts.push(`The following ${targetFiles.length} files are provided for full architectural context. Analyze all files before providing recommendations or implementations.`);
      parts.push('');

      targetFiles.forEach((file, index) => {
        const effectiveLang = file.language === 'auto' ? (file.detectedLanguage || 'javascript') : file.language;
        let processedContent = file.content || '';

        if (opts.stripLogs) {
          const stripped = stripDebugAndMinify(processedContent, effectiveLang);
          processedContent = stripped.code;
        }

        if (opts.lineNumbers) {
          processedContent = addLineNumbers(processedContent);
        }

        const filePath = file.path || file.name || `file-${index + 1}.${effectiveLang}`;
        
        // Clear delimiter banners ready for AI context injection
        parts.push(`=== File: ${filePath} ===`);
        if (opts.wrapFence) {
          parts.push(`\`\`\`${effectiveLang}`);
          parts.push(processedContent);
          parts.push(`\`\`\``);
        } else {
          parts.push(processedContent);
        }
        parts.push('');
      });

    } else {
      // Single File Code Snippet
      const file = targetFiles[0];
      const effectiveLang = file.language === 'auto' ? (file.detectedLanguage || 'javascript') : file.language;
      const filePath = file.path || file.name || `snippet.${effectiveLang}`;

      let processedContent = file.content || '';

      if (opts.stripLogs) {
        const stripped = stripDebugAndMinify(processedContent, effectiveLang);
        processedContent = stripped.code;
      }

      if (opts.lineNumbers) {
        processedContent = addLineNumbers(processedContent);
      }

      // Contextual Header
      if (opts.contextHeader) {
        parts.push(`File: ${filePath} • Language: ${effectiveLang} • Task: [${taskTag}]`);
        parts.push('');
      }

      parts.push(`### Task & Objective`);
      parts.push(preamble);
      parts.push('');

      if (opts.wrapFence) {
        parts.push(`\`\`\`${effectiveLang}`);
        parts.push(processedContent);
        parts.push(`\`\`\``);
      } else {
        parts.push(processedContent);
      }
      parts.push('');
    }

    // Attached Screenshot / Visual Layout Media Notice
    if (state.attachedScreenshot) {
      parts.push(`---`);
      parts.push(`📷 **Attached Screenshot / Visual Capture**: \`${state.attachedScreenshot.name}\``);
      parts.push(`*Visual reference provided alongside this prompt. Please inspect the UI layout, visual alignment, and error states shown in the screenshot.*`);
      parts.push('');
    }

    return parts.join('\n').trim();
  }

  /**
   * Recalculates metrics for current files.
   */
  function updateStats() {
    let rawChars = 0;
    let rawLines = 0;
    let savedChars = 0;

    state.files.forEach(f => {
      const text = f.content || '';
      rawChars += text.length;
      rawLines += text.length > 0 ? text.split('\n').length : 0;

      if (state.options.stripLogs) {
        const lang = f.language === 'auto' ? f.detectedLanguage : f.language;
        const s = stripDebugAndMinify(text, lang);
        savedChars += s.savedChars;
      }
    });

    const formatted = formatSnippet();
    const formattedChars = formatted.length;
    const estTokens = Math.ceil(formattedChars / 4);
    const savedTokens = Math.ceil(savedChars / 4);
    const savedPercent = rawChars > 0 ? Math.round((savedChars / rawChars) * 100) : 0;

    state.stats = {
      tokens: estTokens,
      chars: formattedChars,
      lines: rawLines,
      savedTokens,
      savedChars,
      savedPercent
    };

    renderStatsUI();
  }

  // =========================================================================
  // 6. Active Chat Injection Engine
  // =========================================================================

  /**
   * Locates the active AI chat webview in MultiAI Hub.
   */
  function getActiveWebview() {
    // 1. window.activeAccount() and window.getWebview()
    try {
      if (typeof window.activeAccount === 'function' && typeof window.getWebview === 'function') {
        const acc = window.activeAccount();
        if (acc && acc.id) {
          const wv = window.getWebview(acc.id);
          if (wv) return wv;
        }
      }
    } catch (_) {}

    // 2. window.hubAPI
    try {
      if (window.hubAPI && typeof window.hubAPI.getActiveAccount === 'function' && typeof window.getWebview === 'function') {
        const acc = window.hubAPI.getActiveAccount();
        if (acc && acc.id) {
          const wv = window.getWebview(acc.id);
          if (wv) return wv;
        }
      }
    } catch (_) {}

    // 3. Active class on webview element
    const activeWv = document.querySelector('#webview-host webview.active');
    if (activeWv) return activeWv;

    // 4. Any visible webview
    const allWebviews = document.querySelectorAll('#webview-host webview');
    for (let i = 0; i < allWebviews.length; i++) {
      const wv = allWebviews[i];
      if (wv.offsetParent !== null || wv.style.display !== 'none') {
        return wv;
      }
    }

    return allWebviews[0] || null;
  }

  /**
   * Builds the guest-page script to safely inject text into ProseMirror,
   * Lexical, ContentEditable, or textarea chat inputs without breaking React state.
   */
  function buildGuestInjectionScript(text) {
    const encoded = JSON.stringify(text);
    return `
(function() {
  const text = ${encoded};

  function fireInputEvents(el) {
    try {
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    } catch (_) {}
  }

  // 1. Candidate contenteditable editors (Claude ProseMirror, ChatGPT, Gemini rich-textarea, Lexical)
  const candidateSelectors = [
    'div.ProseMirror[contenteditable="true"]',
    '#prompt-textarea',
    'rich-textarea div[contenteditable="true"]',
    'div[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"]',
    '[role="textbox"]'
  ];

  for (let sel of candidateSelectors) {
    const el = document.querySelector(sel);
    if (el) {
      el.focus();
      try {
        document.execCommand('selectAll', false, null);
        const inserted = document.execCommand('insertText', false, text);
        if (!inserted) {
          el.innerText = text;
        }
      } catch (err) {
        el.innerText = text;
      }
      fireInputEvents(el);
      return { success: true, target: 'contenteditable', selector: sel };
    }
  }

  // 2. Candidate textareas (DeepSeek, Mistral, Perplexity, Poe, Generic)
  const textarea = document.querySelector('textarea#chat-input, textarea');
  if (textarea) {
    textarea.focus();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
    if (setter) {
      setter.call(textarea, text);
    } else {
      textarea.value = text;
    }
    fireInputEvents(textarea);
    return { success: true, target: 'textarea' };
  }

  return { success: false, reason: 'no_input_element_found' };
})();
`;
  }

  /**
   * 1-Click Direct Injection into Active Tab.
   */
  async function dropIntoActiveChat() {
    const formattedPrompt = formatSnippet();

    if (!formattedPrompt.trim()) {
      showToast('⚠️ Snippet is empty. Enter or paste some code first!');
      return false;
    }

    const wv = getActiveWebview();
    let injected = false;

    if (wv) {
      try {
        // Try renderer.js window.injectText if exposed
        let res = null;
        if (typeof window.injectText === 'function') {
          res = await window.injectText(wv, formattedPrompt, false).catch(() => null);
        }

        if (!res) {
          res = await wv.executeJavaScript(buildGuestInjectionScript(formattedPrompt)).catch(() => null);
        }

        if (res && (res === 'contenteditable' || res === 'textarea' || res.success)) {
          injected = true;
          showToast('⚡ Injected code snippet into active AI chat!');
          closeSnippetModal();
          return true;
        }
      } catch (err) {
        console.warn('[MediaSnippet] Direct injection encountered error:', err);
      }
    }

    // Fallback: Copy to clipboard
    await copyToClipboard(formattedPrompt);
    if (!wv) {
      showToast('📋 No active AI chat tab open. Copied prompt to clipboard!');
    } else {
      showToast('📋 Chat box not reachable. Copied formatted prompt to clipboard!');
    }
    closeSnippetModal();
    return false;
  }

  /**
   * Copies formatted prompt directly to system clipboard.
   */
  async function copyFormattedPrompt() {
    const formatted = formatSnippet();
    if (!formatted.trim()) {
      showToast('⚠️ Snippet is empty.');
      return false;
    }
    const ok = await copyToClipboard(formatted);
    if (ok) {
      showToast('📋 Copied formatted prompt to clipboard!');
    } else {
      showToast('⚠️ Failed to copy prompt to clipboard.');
    }
    return ok;
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}

    // Fallback textarea execCommand
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const res = document.execCommand('copy');
      document.body.removeChild(ta);
      return res;
    } catch (_) {
      return false;
    }
  }

  /**
   * Displays non-intrusive HUD toast.
   */
  let toastTimer = null;
  function showToast(message, duration = 3000) {
    let toast = document.getElementById('media-snippet-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'media-snippet-toast';
      toast.className = 'media-snippet-toast hidden';
      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.classList.remove('hidden');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, duration);
  }

  // =========================================================================
  // 7. DOM & UI Construction
  // =========================================================================

  function ensureModalInDOM() {
    if (document.getElementById('media-snippet-backdrop')) {
      return;
    }

    const modalHTML = `
      <div id="media-snippet-backdrop" class="media-snippet-backdrop hidden">
        <div id="media-snippet-modal" class="media-snippet-modal" role="dialog" aria-modal="true">
          
          <!-- Modal Header -->
          <div class="snippet-modal-header">
            <div class="snippet-modal-title-group">
              <div class="snippet-modal-icon">💻</div>
              <div>
                <div class="snippet-modal-title">Code Snippet &amp; Bundler</div>
                <div class="snippet-modal-subtitle">Instant code formatter, multi-file packager &amp; 1-click active chat injection</div>
              </div>
            </div>
            <div class="snippet-modal-header-actions">
              <div id="snippet-target-chip" class="snippet-target-chip" title="Active AI chat destination">
                <span class="snippet-target-dot"></span>
                <span id="snippet-target-name">Active Chat</span>
              </div>
              <button id="snippet-modal-close-btn" class="snippet-icon-btn" title="Close (Esc)">✕</button>
            </div>
          </div>

          <!-- Task Intent Pills Bar -->
          <div class="snippet-intent-section">
            <span class="snippet-section-label">TASK INTENT:</span>
            <div id="snippet-intent-pills" class="snippet-intent-pills">
              <!-- Rendered via renderIntentPills() -->
            </div>
          </div>

          <!-- Custom Intent Input (Collapsible) -->
          <div id="snippet-custom-intent-wrap" class="snippet-custom-intent-wrap hidden">
            <input id="snippet-custom-intent-input" type="text" placeholder="Specify custom prompt goal or instructions for the AI…" />
          </div>

          <!-- Multi-File Bundler Tabs & Controls -->
          <div class="snippet-bundler-bar">
            <div id="snippet-file-tabs" class="snippet-file-tabs">
              <!-- Rendered via renderFileTabs() -->
            </div>
            <button id="snippet-add-file-btn" class="snippet-btn-add-file" title="Add another file to bundle (Max 5 files)">
              <span>➕ Add File</span>
              <span id="snippet-file-count-badge" class="snippet-badge">1/5</span>
            </button>
          </div>

          <!-- Active File Metadata Bar -->
          <div class="snippet-file-meta-bar">
            <div class="snippet-meta-col snippet-meta-path">
              <label for="snippet-filepath-input">File Path / Name:</label>
              <input id="snippet-filepath-input" type="text" placeholder="e.g. src/api.js, components/Navbar.tsx" />
            </div>
            <div class="snippet-meta-col snippet-meta-lang">
              <label for="snippet-lang-select">Language:</label>
              <select id="snippet-lang-select">
                <!-- Rendered via populateLanguageSelect() -->
              </select>
            </div>
            <div class="snippet-view-switch">
              <button id="snippet-tab-editor-btn" class="snippet-tab-btn active">✍️ Editor</button>
              <button id="snippet-tab-preview-btn" class="snippet-tab-btn">👁️ Formatted Preview</button>
            </div>
          </div>

          <!-- Main Workspace (Editor vs Preview) -->
          <div class="snippet-workspace">
            
            <!-- Editor Pane -->
            <div id="snippet-editor-pane" class="snippet-pane snippet-editor-pane">
              <div class="snippet-textarea-wrapper">
                <textarea id="snippet-code-textarea" spellcheck="false" placeholder="// Paste raw code, logs, or drop files here...&#10;// Supports auto-detection, multi-file packaging, and screenshot drop-in"></textarea>
              </div>

              <!-- Media / Screenshot Dropzone Card (Optional) -->
              <div id="snippet-screenshot-card" class="snippet-screenshot-card hidden">
                <div class="snippet-screenshot-thumb-wrap">
                  <img id="snippet-screenshot-img" alt="Attached screenshot preview" />
                </div>
                <div class="snippet-screenshot-info">
                  <div class="snippet-screenshot-name" id="snippet-screenshot-name">screenshot.png</div>
                  <div class="snippet-screenshot-meta" id="snippet-screenshot-meta">1920 × 1080 • 120 KB</div>
                </div>
                <button id="snippet-remove-screenshot-btn" class="snippet-screenshot-remove" title="Remove screenshot">✕</button>
              </div>
            </div>

            <!-- Formatted Preview Pane -->
            <div id="snippet-preview-pane" class="snippet-pane snippet-preview-pane hidden">
              <div class="snippet-preview-content">
                <pre><code id="snippet-preview-code"></code></pre>
              </div>
            </div>
          </div>

          <!-- Smart Options Bar -->
          <div class="snippet-options-bar">
            <label class="snippet-option-label" title="Wrap code blocks in markdown fences">
              <input type="checkbox" id="snippet-opt-fence" checked />
              <span>Markdown Fence (&#96;&#96;&#96;lang)</span>
            </label>
            <label class="snippet-option-label" title="Include line numbers inside the formatted code">
              <input type="checkbox" id="snippet-opt-line-numbers" />
              <span>Line Numbers</span>
            </label>
            <label class="snippet-option-label" title="Add contextual header: File • Language • Task">
              <input type="checkbox" id="snippet-opt-context-header" checked />
              <span>Contextual Header</span>
            </label>
            <label class="snippet-option-label" title="Strip console.log, print(), and debug statements to save token window">
              <input type="checkbox" id="snippet-opt-strip-logs" />
              <span>Minify / Strip Debug Logs</span>
            </label>
          </div>

          <!-- Modal Footer -->
          <div class="snippet-modal-footer">
            <div class="snippet-stats-group">
              <span id="snippet-stat-tokens" class="snippet-stat-pill">~0 tokens</span>
              <span id="snippet-stat-chars" class="snippet-stat-sub">0 chars</span>
              <span id="snippet-stat-lines" class="snippet-stat-sub">0 lines</span>
              <span id="snippet-stat-saver" class="snippet-saver-badge hidden">✨ Saved 0 tokens</span>
            </div>

            <div class="snippet-footer-actions">
              <button id="snippet-btn-clear" class="snippet-btn-secondary" title="Clear current editor">Clear</button>
              <button id="snippet-btn-copy" class="snippet-btn-secondary" title="Copy formatted prompt to clipboard">
                <span>📋 Copy Prompt</span>
              </button>
              <button id="snippet-btn-dropin" class="snippet-btn-primary" title="Inject directly into active AI chat (Ctrl+Enter)">
                <span class="btn-bolt">⚡</span>
                <span>Drop into Active Tab</span>
              </button>
            </div>
          </div>

        </div>
      </div>
    `;

    const root = document.createElement('div');
    root.id = 'media-snippet-root';
    root.innerHTML = modalHTML;
    document.body.appendChild(root);

    attachEventListeners();
  }

  // =========================================================================
  // 8. Event Listeners & UI Binding
  // =========================================================================

  function attachEventListeners() {
    const backdrop = document.getElementById('media-snippet-backdrop');
    const closeBtn = document.getElementById('snippet-modal-close-btn');
    const addFileBtn = document.getElementById('snippet-add-file-btn');
    const filepathInput = document.getElementById('snippet-filepath-input');
    const langSelect = document.getElementById('snippet-lang-select');
    const textarea = document.getElementById('snippet-code-textarea');
    const tabEditorBtn = document.getElementById('snippet-tab-editor-btn');
    const tabPreviewBtn = document.getElementById('snippet-tab-preview-btn');
    const clearBtn = document.getElementById('snippet-btn-clear');
    const copyBtn = document.getElementById('snippet-btn-copy');
    const dropinBtn = document.getElementById('snippet-btn-dropin');
    const customIntentInput = document.getElementById('snippet-custom-intent-input');
    const removeScreenshotBtn = document.getElementById('snippet-remove-screenshot-btn');

    // Options toggles
    const optFence = document.getElementById('snippet-opt-fence');
    const optLineNums = document.getElementById('snippet-opt-line-numbers');
    const optHeader = document.getElementById('snippet-opt-context-header');
    const optStrip = document.getElementById('snippet-opt-strip-logs');

    // Close listeners
    if (closeBtn) closeBtn.addEventListener('click', closeSnippetModal);
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeSnippetModal();
      });
    }

    // View tab toggles
    if (tabEditorBtn) {
      tabEditorBtn.addEventListener('click', () => switchWorkspaceTab('editor'));
    }
    if (tabPreviewBtn) {
      tabPreviewBtn.addEventListener('click', () => switchWorkspaceTab('preview'));
    }

    // Add file button
    if (addFileBtn) {
      addFileBtn.addEventListener('click', () => addFileToBundle());
    }

    // Filepath / name change
    if (filepathInput) {
      filepathInput.addEventListener('input', (e) => {
        const activeFile = state.files[state.activeFileIndex];
        if (activeFile) {
          activeFile.path = e.target.value;
          activeFile.name = e.target.value.split('/').pop() || e.target.value;
          // Re-detect language if in auto mode
          if (activeFile.language === 'auto') {
            activeFile.detectedLanguage = detectLanguage(activeFile.content, activeFile.name);
          }
          renderFileTabs();
          updateStats();
        }
      });
    }

    // Language select change
    if (langSelect) {
      langSelect.addEventListener('change', (e) => {
        const activeFile = state.files[state.activeFileIndex];
        if (activeFile) {
          activeFile.language = e.target.value;
          if (activeFile.language === 'auto') {
            activeFile.detectedLanguage = detectLanguage(activeFile.content, activeFile.name);
          }
          updateStats();
          if (state.currentTab === 'preview') renderPreviewContent();
        }
      });
    }

    // Code textarea input & Smart Auto-detect
    if (textarea) {
      textarea.addEventListener('input', (e) => {
        const activeFile = state.files[state.activeFileIndex];
        if (activeFile) {
          activeFile.content = e.target.value;
          if (activeFile.language === 'auto') {
            activeFile.detectedLanguage = detectLanguage(activeFile.content, activeFile.name);
            updateLanguageSelectUI();
          }
          updateStats();
          if (state.currentTab === 'preview') renderPreviewContent();
        }
      });

      // Tab indentation support (inserts 2 spaces)
      textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
          e.preventDefault();
          const start = textarea.selectionStart;
          const end = textarea.selectionEnd;
          const val = textarea.value;
          textarea.value = val.substring(0, start) + '  ' + val.substring(end);
          textarea.selectionStart = textarea.selectionEnd = start + 2;
          textarea.dispatchEvent(new Event('input'));
        }
        // Ctrl+Enter / Cmd+Enter: Instant Drop into Active Tab
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          dropIntoActiveChat();
        }
      });

      // Paste Listener for Screenshots / Images from clipboard
      textarea.addEventListener('paste', (e) => {
        if (e.clipboardData && e.clipboardData.items) {
          for (let i = 0; i < e.clipboardData.items.length; i++) {
            const item = e.clipboardData.items[i];
            if (item.type.indexOf('image') !== -1) {
              const file = item.getAsFile();
              handlePastedImage(file);
              e.preventDefault();
              break;
            }
          }
        }
      });
    }

    // Drag and Drop files onto workspace
    const modalEl = document.getElementById('media-snippet-modal');
    if (modalEl) {
      ['dragenter', 'dragover'].forEach(eventName => {
        modalEl.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          modalEl.classList.add('drag-over');
        });
      });

      ['dragleave', 'drop'].forEach(eventName => {
        modalEl.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          modalEl.classList.remove('drag-over');
        });
      });

      modalEl.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        if (dt && dt.files && dt.files.length > 0) {
          handleDroppedFiles(dt.files);
        }
      });
    }

    // Custom intent input
    if (customIntentInput) {
      customIntentInput.addEventListener('input', (e) => {
        state.customTaskText = e.target.value;
        updateStats();
        if (state.currentTab === 'preview') renderPreviewContent();
      });
    }

    // Remove screenshot button
    if (removeScreenshotBtn) {
      removeScreenshotBtn.addEventListener('click', () => {
        state.attachedScreenshot = null;
        renderScreenshotCard();
        updateStats();
      });
    }

    // Options toggles
    if (optFence) {
      optFence.addEventListener('change', (e) => {
        state.options.wrapFence = e.target.checked;
        updateStats();
        if (state.currentTab === 'preview') renderPreviewContent();
      });
    }
    if (optLineNums) {
      optLineNums.addEventListener('change', (e) => {
        state.options.lineNumbers = e.target.checked;
        updateStats();
        if (state.currentTab === 'preview') renderPreviewContent();
      });
    }
    if (optHeader) {
      optHeader.addEventListener('change', (e) => {
        state.options.contextHeader = e.target.checked;
        updateStats();
        if (state.currentTab === 'preview') renderPreviewContent();
      });
    }
    if (optStrip) {
      optStrip.addEventListener('change', (e) => {
        state.options.stripLogs = e.target.checked;
        updateStats();
        if (state.currentTab === 'preview') renderPreviewContent();
      });
    }

    // Action buttons
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        const activeFile = state.files[state.activeFileIndex];
        if (activeFile) {
          activeFile.content = '';
          if (textarea) textarea.value = '';
          updateStats();
          if (state.currentTab === 'preview') renderPreviewContent();
        }
      });
    }

    if (copyBtn) copyBtn.addEventListener('click', copyFormattedPrompt);
    if (dropinBtn) dropinBtn.addEventListener('click', dropIntoActiveChat);

    // Global keyboard shortcuts (Ctrl+Shift+V / Cmd+Shift+V to open, Esc to close)
    document.addEventListener('keydown', (e) => {
      // Escape to close
      if (e.key === 'Escape' && state.isOpen) {
        closeSnippetModal();
        e.stopPropagation();
        return;
      }

      // Ctrl+Shift+V or Cmd+Shift+V to toggle/open
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'v' || e.key === 'V')) {
        // Prevent default clipboard paste action
        e.preventDefault();
        openSnippetModal();
      }
    });
  }

  // =========================================================================
  // 9. Multi-File Bundler Helpers
  // =========================================================================

  function addFileToBundle(defaultName = '', defaultContent = '') {
    if (state.files.length >= MAX_BUNDLE_FILES) {
      showToast(`⚠️ Maximum ${MAX_BUNDLE_FILES} files can be bundled at once.`);
      return;
    }

    const nextIndex = state.files.length + 1;
    const name = defaultName || `file-${nextIndex}.js`;
    const path = defaultName || `src/file-${nextIndex}.js`;
    const newFile = {
      id: `file-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: name,
      path: path,
      language: 'auto',
      detectedLanguage: detectLanguage(defaultContent, name),
      content: defaultContent
    };

    state.files.push(newFile);
    state.activeFileIndex = state.files.length - 1;

    renderFileTabs();
    syncEditorToActiveFile();
    updateStats();
    showToast(`📄 Added "${name}" to bundle (${state.files.length}/${MAX_BUNDLE_FILES})`);
  }

  function removeFileFromBundle(index, e) {
    if (e) e.stopPropagation();
    if (state.files.length <= 1) {
      showToast('⚠️ Bundle must contain at least one file.');
      return;
    }

    const removed = state.files[index];
    state.files.splice(index, 1);

    if (state.activeFileIndex >= state.files.length) {
      state.activeFileIndex = state.files.length - 1;
    }

    renderFileTabs();
    syncEditorToActiveFile();
    updateStats();
    showToast(`🗑️ Removed "${removed.name}" from bundle`);
  }

  function selectActiveFile(index) {
    if (index >= 0 && index < state.files.length) {
      state.activeFileIndex = index;
      renderFileTabs();
      syncEditorToActiveFile();
      updateStats();
    }
  }

  function syncEditorToActiveFile() {
    const activeFile = state.files[state.activeFileIndex];
    if (!activeFile) return;

    const textarea = document.getElementById('snippet-code-textarea');
    const filepathInput = document.getElementById('snippet-filepath-input');

    if (textarea) textarea.value = activeFile.content || '';
    if (filepathInput) filepathInput.value = activeFile.path || activeFile.name || '';

    updateLanguageSelectUI();
  }

  // =========================================================================
  // 10. Drag & Drop and Screenshot Upload Handlers
  // =========================================================================

  function handlePastedImage(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const img = new Image();
      img.onload = () => {
        state.attachedScreenshot = {
          name: file.name || 'clipboard-screenshot.png',
          dataUrl: dataUrl,
          size: file.size,
          width: img.naturalWidth || 800,
          height: img.naturalHeight || 600
        };
        renderScreenshotCard();
        updateStats();
        showToast('📷 Screenshot attached to prompt context!');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function handleDroppedFiles(fileList) {
    const files = Array.from(fileList);
    let loadedCount = 0;

    files.forEach(file => {
      // If image file, attach as screenshot
      if (file.type.startsWith('image/')) {
        handlePastedImage(file);
        return;
      }

      // If text or code file
      if (state.files.length >= MAX_BUNDLE_FILES) {
        showToast(`⚠️ Reached max limit of ${MAX_BUNDLE_FILES} files.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target.result;
        // If current initial file is completely empty, replace it
        if (state.files.length === 1 && !state.files[0].content.trim()) {
          state.files[0].name = file.name;
          state.files[0].path = file.name;
          state.files[0].content = content;
          state.files[0].detectedLanguage = detectLanguage(content, file.name);
          syncEditorToActiveFile();
          renderFileTabs();
          updateStats();
        } else {
          addFileToBundle(file.name, content);
        }
        loadedCount++;
      };
      reader.readAsText(file);
    });
  }

  // =========================================================================
  // 11. UI Rendering Routines
  // =========================================================================

  function renderIntentPills() {
    const container = document.getElementById('snippet-intent-pills');
    if (!container) return;

    container.innerHTML = '';
    Object.values(TASK_INTENTS).forEach(intent => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `snippet-intent-pill ${state.taskIntent === intent.id ? 'active' : ''}`;
      pill.dataset.id = intent.id;
      pill.innerHTML = `<span class="pill-icon">${intent.icon}</span> <span>${intent.label}</span>`;
      pill.addEventListener('click', () => {
        state.taskIntent = intent.id;
        renderIntentPills();

        // Toggle custom input visibility
        const customWrap = document.getElementById('snippet-custom-intent-wrap');
        if (customWrap) {
          customWrap.classList.toggle('hidden', state.taskIntent !== 'custom');
          if (state.taskIntent === 'custom') {
            document.getElementById('snippet-custom-intent-input')?.focus();
          }
        }

        updateStats();
        if (state.currentTab === 'preview') renderPreviewContent();
      });
      container.appendChild(pill);
    });
  }

  function renderFileTabs() {
    const container = document.getElementById('snippet-file-tabs');
    const badge = document.getElementById('snippet-file-count-badge');
    if (!container) return;

    if (badge) {
      badge.textContent = `${state.files.length}/${MAX_BUNDLE_FILES}`;
    }

    container.innerHTML = '';
    state.files.forEach((file, idx) => {
      const tab = document.createElement('div');
      tab.className = `snippet-file-tab ${idx === state.activeFileIndex ? 'active' : ''}`;
      
      const effectiveLang = file.language === 'auto' ? file.detectedLanguage : file.language;
      const icon = getLanguageIcon(effectiveLang);

      tab.innerHTML = `
        <span class="tab-lang-icon">${icon}</span>
        <span class="tab-name">${escapeHTML(file.name || `file-${idx + 1}`)}</span>
        ${state.files.length > 1 ? `<button class="tab-close-btn" title="Remove file">✕</button>` : ''}
      `;

      tab.addEventListener('click', () => selectActiveFile(idx));

      const closeBtn = tab.querySelector('.tab-close-btn');
      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => removeFileFromBundle(idx, e));
      }

      container.appendChild(tab);
    });
  }

  function populateLanguageSelect() {
    const sel = document.getElementById('snippet-lang-select');
    if (!sel) return;

    sel.innerHTML = '';
    SUPPORTED_LANGUAGES.forEach(lang => {
      const opt = document.createElement('option');
      opt.value = lang.id;
      opt.textContent = lang.label;
      sel.appendChild(opt);
    });
  }

  function updateLanguageSelectUI() {
    const sel = document.getElementById('snippet-lang-select');
    const activeFile = state.files[state.activeFileIndex];
    if (!sel || !activeFile) return;

    sel.value = activeFile.language || 'auto';
    const autoOpt = sel.querySelector('option[value="auto"]');
    if (autoOpt) {
      autoOpt.textContent = `✨ Auto-detect (${activeFile.detectedLanguage || 'javascript'})`;
    }
  }

  function renderScreenshotCard() {
    const card = document.getElementById('snippet-screenshot-card');
    const img = document.getElementById('snippet-screenshot-img');
    const nameEl = document.getElementById('snippet-screenshot-name');
    const metaEl = document.getElementById('snippet-screenshot-meta');
    if (!card || !img) return;

    if (state.attachedScreenshot) {
      img.src = state.attachedScreenshot.dataUrl;
      nameEl.textContent = state.attachedScreenshot.name;
      const kb = Math.round(state.attachedScreenshot.size / 1024);
      metaEl.textContent = `${state.attachedScreenshot.width} × ${state.attachedScreenshot.height} • ${kb} KB`;
      card.classList.remove('hidden');
    } else {
      card.classList.add('hidden');
    }
  }

  function renderStatsUI() {
    const tokensEl = document.getElementById('snippet-stat-tokens');
    const charsEl = document.getElementById('snippet-stat-chars');
    const linesEl = document.getElementById('snippet-stat-lines');
    const saverEl = document.getElementById('snippet-stat-saver');

    if (tokensEl) tokensEl.textContent = `~${state.stats.tokens.toLocaleString()} tokens`;
    if (charsEl) charsEl.textContent = `${state.stats.chars.toLocaleString()} chars`;
    if (linesEl) linesEl.textContent = `${state.stats.lines.toLocaleString()} lines`;

    if (saverEl) {
      if (state.options.stripLogs && state.stats.savedTokens > 0) {
        saverEl.textContent = `✨ Saved ${state.stats.savedTokens} tokens (-${state.stats.savedPercent}%)`;
        saverEl.classList.remove('hidden');
      } else {
        saverEl.classList.add('hidden');
      }
    }
  }

  function switchWorkspaceTab(tab) {
    state.currentTab = tab;

    const editorBtn = document.getElementById('snippet-tab-editor-btn');
    const previewBtn = document.getElementById('snippet-tab-preview-btn');
    const editorPane = document.getElementById('snippet-editor-pane');
    const previewPane = document.getElementById('snippet-preview-pane');

    if (editorBtn) editorBtn.classList.toggle('active', tab === 'editor');
    if (previewBtn) previewBtn.classList.toggle('active', tab === 'preview');

    if (editorPane) editorPane.classList.toggle('hidden', tab !== 'editor');
    if (previewPane) previewPane.classList.toggle('hidden', tab !== 'preview');

    if (tab === 'preview') {
      renderPreviewContent();
    } else {
      document.getElementById('snippet-code-textarea')?.focus();
    }
  }

  function renderPreviewContent() {
    const codeEl = document.getElementById('snippet-preview-code');
    if (!codeEl) return;

    const formatted = formatSnippet();
    codeEl.innerHTML = highlightMarkdownSyntax(formatted);
  }

  /**
   * Lightweight syntax highlighter for preview pane with token colors.
   */
  function highlightMarkdownSyntax(md) {
    const escaped = escapeHTML(md);

    // Banners: === File: ... ===
    let highlighted = escaped.replace(/(=== File: [^=\n]+ ===)/g, '<span class="hl-banner">$1</span>');

    // Context Headers
    highlighted = highlighted.replace(/(File: [^\n•]+ • Language: [^\n•]+ • Task: \[[^\]]+\])/g, '<span class="hl-header">$1</span>');

    // Section Titles (### ...)
    highlighted = highlighted.replace(/^(### [^\n]+)$/gm, '<span class="hl-title">$1</span>');

    // Markdown Fences
    highlighted = highlighted.replace(/(```[a-z0-9_-]*)/g, '<span class="hl-fence">$1</span>');

    // Code keywords & comments inside preview
    highlighted = highlighted.replace(/\b(function|const|let|var|return|import|from|export|class|def|fn|pub|impl|struct|if|else|switch|case|break)\b/g, '<span class="hl-keyword">$1</span>');
    highlighted = highlighted.replace(/\b(true|false|null|undefined|None)\b/g, '<span class="hl-literal">$1</span>');

    return highlighted;
  }

  function updateTargetDestinationChip() {
    const chipDot = document.querySelector('#snippet-target-chip .snippet-target-dot');
    const chipText = document.getElementById('snippet-target-name');

    let currentAccount = null;
    if (typeof window.activeAccount === 'function') {
      currentAccount = window.activeAccount();
    } else if (window.hubAPI && typeof window.hubAPI.getActiveAccount === 'function') {
      currentAccount = window.hubAPI.getActiveAccount();
    }

    if (currentAccount && chipText) {
      chipText.textContent = `${currentAccount.label} (${currentAccount.service || 'AI'})`;
      if (chipDot && currentAccount.service) {
        const services = window.SERVICES || (window.hubAPI && window.hubAPI.getServices && window.hubAPI.getServices());
        if (services && services[currentAccount.service]) {
          chipDot.style.backgroundColor = services[currentAccount.service].color || '#60a5fa';
        }
      }
    } else if (chipText) {
      chipText.textContent = 'Active Chat (Ready)';
    }
  }

  function getLanguageIcon(lang) {
    switch (lang) {
      case 'javascript': return '🟨';
      case 'python': return '🐍';
      case 'cpp': return '⚙️';
      case 'rust': return '🦀';
      case 'json': return '📦';
      case 'sql': return '🗄️';
      case 'html': return '🌐';
      case 'go': return '🐹';
      case 'shell': return '🐚';
      case 'log': return '📜';
      case 'markdown': return '📝';
      default: return '📄';
    }
  }

  function escapeHTML(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // =========================================================================
  // 12. Modal Lifecycle (Open / Close / Toggle)
  // =========================================================================

  async function openSnippetModal(options = {}) {
    ensureModalInDOM();

    const backdrop = document.getElementById('media-snippet-backdrop');
    if (!backdrop) return;

    state.isOpen = true;
    updateTargetDestinationChip();
    renderIntentPills();
    populateLanguageSelect();
    renderFileTabs();
    syncEditorToActiveFile();
    updateStats();
    switchWorkspaceTab('editor');

    backdrop.classList.remove('hidden');

    // Auto-focus textarea
    setTimeout(() => {
      const textarea = document.getElementById('snippet-code-textarea');
      if (textarea) textarea.focus();
    }, 50);

    // Optional: Check if clipboard has code and active file is blank
    try {
      if (options.pasteClipboardIfEmpty && state.files.length === 1 && !state.files[0].content) {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const clip = await navigator.clipboard.readText();
          if (clip && clip.trim().length > 0) {
            state.files[0].content = clip;
            state.files[0].detectedLanguage = detectLanguage(clip, state.files[0].name);
            syncEditorToActiveFile();
            updateStats();
          }
        }
      }
    } catch (_) {}
  }

  function closeSnippetModal() {
    const backdrop = document.getElementById('media-snippet-backdrop');
    if (backdrop) backdrop.classList.add('hidden');
    state.isOpen = false;
  }

  function toggleSnippetModal() {
    if (state.isOpen) {
      closeSnippetModal();
    } else {
      openSnippetModal();
    }
  }

  // =========================================================================
  // 13. Public API Exposure & Global Bootstrap
  // =========================================================================

  window.MediaSnippet = {
    openSnippetModal,
    closeSnippetModal,
    toggleSnippetModal,
    detectLanguage,
    stripDebugAndMinify,
    formatSnippet,
    dropIntoActiveChat,
    copyFormattedPrompt,
    addFileToBundle,
    removeFileFromBundle,
    getFiles: () => state.files,
    getState: () => state
  };

  // Auto-initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      ensureModalInDOM();
      // Wire Ribbon Button if present
      document.getElementById('media-snippet-btn')?.addEventListener('click', () => openSnippetModal());
    });
  } else {
    ensureModalInDOM();
    document.getElementById('media-snippet-btn')?.addEventListener('click', () => openSnippetModal());
  }

})();
