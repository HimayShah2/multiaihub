/**
 * MultiAI Hub — Prompt Library & Quick Injection System
 * 
 * Provides instant access to curated prompt templates and custom user snippets.
 * Enables 1-click prompt insertion into the active AI chat (Claude, ChatGPT,
 * Gemini, DeepSeek, Mistral, Perplexity, etc.) without manual copy-pasting.
 */

(function () {
  'use strict';

  // =========================================================================
  // 1. Curated Built-in Prompt Templates
  // =========================================================================

  const CURATED_PROMPTS = [
    // --- Coding & Architecture ---
    {
      id: 'curated-refactor',
      title: 'Refactor & Clean Code',
      category: 'Coding',
      tags: ['coding', 'refactor', 'clean-code', 'modularity', 'performance'],
      description: 'Focus on modularity, readability, DRY principles, and performance optimizations.',
      template: `Review and refactor the following code with an emphasis on production-grade quality:

1. **Modularity & Architecture**: Decompose overly complex functions into single-responsibility, cohesive units.
2. **Readability & Standards**: Apply idiomatic naming conventions, remove dead code/redundancies, and clarify complex logic.
3. **Performance & Resources**: Identify algorithmic bottlenecks, minimize unnecessary memory allocations, and optimize asynchronous operations.
4. **Error Handling & Robustness**: Ensure resilient error boundaries, graceful fallbacks, and boundary condition safety.
5. **Types & Contracts**: Enforce strict type definitions, input validation, and clear interface signatures.

### Target Code:
\`\`\`{{LANGUAGE}}
{{CODE}}
\`\`\`

Provide the refactored code followed by a concise summary of key structural improvements and trade-offs.`
    },
    {
      id: 'curated-security-audit',
      title: 'Security Audit & Vulnerability Scan',
      category: 'Security',
      tags: ['security', 'audit', 'owasp', 'vulnerability', 'auth'],
      description: 'Check OWASP Top 10, sanitization, injection, and authorization flaws.',
      template: `Perform a thorough, rigorous application security review of the following component/codebase against industry standards (OWASP Top 10, CWE, SANS):

1. **Injection & Sanitization**: Check for SQLi, NoSQLi, command injection, XSS, SSRF, and unsanitized template inputs.
2. **Authentication & Authorization**: Verify broken object-level authorization (BOLA/IDOR), session integrity, token leakage, and privilege escalation vectors.
3. **Data Protection & Cryptography**: Identify insecure storage, hardcoded credentials/secrets, weak hashing algorithms, and sensitive data exposure.
4. **Dependency & Configuration Risks**: Check for dangerous APIs, prototype pollution, improper CORS policies, and unhandled exception leaks.

### Code / Component Under Review:
\`\`\`{{LANGUAGE}}
{{CODE}}
\`\`\`

### Required Output:
- **Threat Matrix**: Ranked vulnerability table (Critical, High, Medium, Low) with CWE identifiers and blast radius.
- **Root Cause & Exploit Scenario**: How each issue could be triggered in production.
- **Hardened Remediation**: Exact diffs or rewritten code demonstrating verified, secure patterns.`
    },
    {
      id: 'curated-architecture-review',
      title: 'Architecture Review',
      category: 'Coding',
      tags: ['architecture', 'system-design', 'scalability', 'state-management'],
      description: 'Review state management, data flow, edge cases, and scalability.',
      template: `Please conduct an executive architectural review of the following module/system design:

### Context & System Specification:
{{SYSTEM_SPECIFICATION}}

### Evaluation Dimensions:
1. **State Management & Data Flow**: Is state single-source-of-truth, unidirectional, and predictable? Are there hidden mutation side effects or cyclic dependencies?
2. **Scalability & Concurrency**: How does this architecture behave under 10x–100x load spikes, distributed nodes, or concurrent race conditions?
3. **Failure Isolation & Resilience**: Identify Single Points of Failure (SPOF), cascading failure hazards, retry loops, and partition tolerance.
4. **Extensibility & Maintainability**: Evaluate coupling vs. cohesion, interface abstraction boundaries, and migration friction for future requirements.
5. **Edge Cases & Failure Modes**: Highlight latent race conditions, cold-start latency, memory leaks, or stale cache states.

Provide:
- **Architecture Health Scorecard**: Strengths, weaknesses, and risk factors.
- **Actionable Optimization Roadmap**: Tactical immediate fixes vs. strategic architectural evolution.`
    },
    {
      id: 'curated-unit-tests',
      title: 'Generate Unit Tests',
      category: 'Coding',
      tags: ['testing', 'unit-tests', 'qa', 'tdd', 'coverage'],
      description: 'Comprehensive test cases including positive, negative, and boundary conditions.',
      template: `Write a comprehensive, rock-solid test suite for the following code using {{TEST_FRAMEWORK}} (e.g. Jest / Vitest / PyTest / Go Test):

### Target Implementation:
\`\`\`{{LANGUAGE}}
{{CODE}}
\`\`\`

### Testing Requirements:
1. **Happy Path (Positive Tests)**: Validate expected outputs and side effects under typical input conditions.
2. **Edge Cases & Boundary Conditions**: Test null, undefined, empty collections, zero values, extreme thresholds, and unicode/special character inputs.
3. **Negative & Error Paths**: Verify all thrown exceptions, rejected promises, invalid argument types, and error-state transitions.
4. **Mocking & Isolation**: Properly mock external I/O, network calls, filesystem operations, and database dependencies.
5. **Coverage & Assertions**: Write self-documenting test descriptions (\`describe\` / \`it\` blocks) with deterministic assertions.

Provide clean, runnable test code ready to paste directly into the test suite.`
    },
    {
      id: 'curated-bug-diagnostic',
      title: 'Bug Diagnostic & Fix',
      category: 'Coding',
      tags: ['debugging', 'diagnostic', 'root-cause', 'patch', 'troubleshoot'],
      description: 'Step-by-step root cause analysis, error trace reproduction, and verified patch.',
      template: `I am encountering a defect in my code. Please perform a rigorous diagnostic breakdown and provide a verified patch:

### 1. Error Message / Stack Trace:
\`\`\`
{{ERROR_TRACE}}
\`\`\`

### 2. Observed vs. Expected Behavior:
- **Observed**: {{OBSERVED_BEHAVIOR}}
- **Expected**: {{EXPECTED_BEHAVIOR}}

### 3. Relevant Code / Context:
\`\`\`{{LANGUAGE}}
{{CODE}}
\`\`\`

### Required Analysis:
1. **Root Cause Analysis (RCA)**: Explain why and where the failure originates at the runtime/memory/logic level.
2. **Reproduction Mechanism**: The exact minimal condition or input sequence that triggers the defect.
3. **Verified Patch**: Provide the corrected code with clear before/after diffs.
4. **Regression Guard**: Suggest a unit test or defensive validation rule to prevent recurrence.`
    },

    // --- Writing & Analysis ---
    {
      id: 'curated-executive-summary',
      title: 'Executive Summary (TL;DR)',
      category: 'Writing',
      tags: ['writing', 'summary', 'executive', 'tldr', 'communication'],
      description: 'Crisp bullet points with key takeaways, metrics, and next steps.',
      template: `Synthesize the following document, transcript, or technical proposal into a high-impact Executive Summary suitable for engineering leadership and stakeholders:

### Source Material:
{{SOURCE_TEXT}}

### Format Structure:
1. **Strategic Context & Core Objective**: 1-2 sentences framing the business and technical purpose.
2. **Executive Takeaways (TL;DR)**: 3-5 crisp, high-signal bullet points capturing core discoveries or decisions.
3. **Key Metrics & Quantitative Impact**: Hard numbers, benchmarks, timeline milestones, or budget/resource implications.
4. **Risks, Blockers & Trade-offs**: Critical friction points requiring decision-maker attention.
5. **Immediate Next Actions**: Specific owners and actionable deliverables for the next sprint or phase.`
    },
    {
      id: 'curated-eli5',
      title: "Explain Like I'm 5",
      category: 'Writing',
      tags: ['writing', 'explanation', 'eli5', 'analogy', 'simplification'],
      description: 'Simple analogies breaking down complex technical concepts.',
      template: `Explain the following complex concept or technology as if you were explaining it to a curious 10-year-old or non-technical stakeholder:

### Concept to Explain:
{{TOPIC}}

### Guidelines:
1. **Core Analogy**: Anchor the explanation around a familiar, real-world metaphor (e.g. a library, traffic light, kitchen recipe, post office).
2. **Jargon-Free Clarity**: Eliminate buzzwords and technical acronyms; translate technical terms into intuitive sensory language.
3. **Why It Matters**: Clearly explain what problem it solves in everyday life or practical terms.
4. **Step-by-Step Flow**: Show how it works from start to finish using the chosen analogy.
5. **One-Sentence Punchline**: End with a memorable takeaway that captures the essence of the concept.`
    },
    {
      id: 'curated-devils-advocate',
      title: "Critical Counter-Argument / Devil's Advocate",
      category: 'Writing',
      tags: ['writing', 'critique', 'devils-advocate', 'risk-analysis', 'reasoning'],
      description: 'Challenge assumptions, test hypotheses, and find blind spots.',
      template: `Serve as a world-class Devil's Advocate and Red-Team Critic. Stress-test the following proposal, thesis, or technical decision:

### Proposal / Thesis Under Review:
{{PROPOSAL_OR_DECISION}}

### Critical Inquiries:
1. **Challenging Foundational Assumptions**: Which implicit premises are taken for granted but may be unproven, fragile, or outdated?
2. **Unintended Consequences & Secondary Effects**: What downstream second-order problems or systemic frictions could emerge after rollout?
3. **Hidden Edge Cases & Worst-Case Scenarios**: How does this plan fail under extreme adverse conditions, economic headwinds, or malicious misuse?
4. **Opportunity Cost & Alternative Options**: What superior alternatives or simpler approaches are being ignored or dismissed prematurely?
5. **Constructive Counter-Synthesis**: How can the original proposal be fortified or pivoted to mitigate these vulnerabilities?`
    },

    // --- Agent & System Design ---
    {
      id: 'curated-chain-of-thought',
      title: 'Step-by-Step Chain of Thought',
      category: 'System',
      tags: ['system', 'reasoning', 'chain-of-thought', 'agent', 'logic'],
      description: 'Enforce structured reasoning before final conclusions.',
      template: `Adopt a rigorous, systematic Step-by-Step Chain-of-Thought (CoT) methodology to solve the following problem:

### Problem Statement:
{{PROBLEM_STATEMENT}}

### Reasoning Protocol:
1. **Problem Decomposition**: Break the problem down into fundamental constituent sub-problems, explicit constraints, and boundary assumptions.
2. **Exploration of Solution Paths**: Hypothesize at least two distinct approaches, outlining the pros, cons, complexity, and prerequisites of each.
3. **Step-by-Step Execution**: Show all intermediate deduction steps, calculation checkpoints, logic transitions, and sanity checks sequentially.
4. **Verification & Edge-Case Audit**: Re-validate the intermediate derivations against edge cases, corner cases, and potential false assumptions.
5. **Final Synthesized Conclusion**: Present the definitive, verified answer or deliverable cleanly.`
    },
    {
      id: 'curated-multi-perspective',
      title: 'Multi-Perspective Analysis',
      category: 'System',
      tags: ['system', 'multi-perspective', 'triad', 'product', 'security', 'engineering'],
      description: 'Analyze problem through Engineer, Product Manager, and Security Auditor lenses.',
      template: `Analyze the following technical initiative or product proposal through three distinct expert lenses:

### Topic / Decision:
{{TOPIC_OR_FEATURE}}

### Perspectives:
1. 🛠️ **Principal Software Engineer**:
   - Focus: Architecture feasibility, technical debt, computational complexity, testability, and developer velocity.
2. 🎯 **Lead Product Manager**:
   - Focus: User value proposition, adoption friction, ROI, time-to-market, and measurable business outcomes.
3. 🛡️ **Senior Security & Compliance Auditor**:
   - Focus: Attack surface expansion, data privacy, threat modeling, regulatory compliance, and abuse vectors.

### Balanced Synthesis:
- **Key Tensions & Conflicts**: Where do these three roles fundamentally disagree?
- **Optimal Compromise**: A pragmatic consensus recommendation maximizing user impact while maintaining architectural integrity and robust security posture.`
    },

    // --- Additional High-Utility Engineering Templates ---
    {
      id: 'curated-api-contract',
      title: 'API Contract & Schema Designer',
      category: 'Coding',
      tags: ['coding', 'api', 'rest', 'schema', 'openapi'],
      description: 'Design clean, RESTful API endpoints with request/response schemas and error handling.',
      template: `Design a robust, modern REST / JSON API contract for the following feature:

### Feature Requirements:
{{FEATURE_REQUIREMENTS}}

### Specifications to Include:
1. **Endpoint URIs & HTTP Methods**: Resource-oriented paths following RESTful conventions.
2. **Request Headers & Payloads**: JSON schema with data types, required fields, and validation constraints.
3. **Response Payloads**: Comprehensive 200/201 Success payloads and deterministic 4xx/5xx Error schemas (RFC 7807 Problem Details).
4. **Idempotency & Pagination**: Include cursor/offset pagination models and idempotency keys where relevant.
5. **Security & Rate Limiting**: Required authorization scopes and rate limit headers.`
    },
    {
      id: 'curated-prompt-optimizer',
      title: 'Prompt Improver & Meta-Optimizer',
      category: 'System',
      tags: ['system', 'meta-prompt', 'prompt-engineering', 'optimization'],
      description: 'Transform vague user requests into high-clarity, context-rich agent prompts.',
      template: `You are an expert Prompt Engineer. Your objective is to optimize and upgrade the following raw prompt into an exceptionally high-performing, deterministic prompt:

### Raw Prompt:
{{RAW_PROMPT}}

### Optimization Protocol:
1. **Role & Stance**: Define an authoritative persona with relevant domain expertise.
2. **Context & Objective**: Eliminate ambiguities and explicitly define what success looks like.
3. **Execution Instructions**: Provide ordered, step-by-step reasoning constraints.
4. **Output Specifications**: Mandate precise structure, formatting constraints, tone, and examples.
5. **Anti-Patterns & Negative Constraints**: Explicitly state what the model must NOT do.

Output the improved prompt in a clean code block ready for production use.`
    }
  ];

  // =========================================================================
  // 2. Storage Keys & State
  // =========================================================================

  const STORAGE_CUSTOM_KEY = 'multiai_prompt_library_custom';
  const STORAGE_FAVORITES_KEY = 'multiai_prompt_library_favorites';

  let customPrompts = [];
  let favoriteIds = new Set();
  let currentCategory = 'all';
  let searchQuery = '';
  let pendingDropInPrompt = null;
  let toastTimer = null;

  // =========================================================================
  // 3. Storage Helpers
  // =========================================================================

  function loadCustomPrompts() {
    try {
      const raw = localStorage.getItem(STORAGE_CUSTOM_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          customPrompts = parsed;
          return;
        }
      }
    } catch (e) {
      console.warn('[PromptLibrary] Failed to parse custom prompts from localStorage:', e);
    }
    customPrompts = [];
  }

  function saveCustomPromptsToStorage() {
    try {
      localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(customPrompts));
    } catch (e) {
      console.error('[PromptLibrary] Failed to save custom prompts to localStorage:', e);
    }
  }

  function loadFavorites() {
    try {
      const raw = localStorage.getItem(STORAGE_FAVORITES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          favoriteIds = new Set(parsed);
          return;
        }
      }
    } catch (e) {
      console.warn('[PromptLibrary] Failed to parse favorites from localStorage:', e);
    }
    favoriteIds = new Set();
  }

  function saveFavoritesToStorage() {
    try {
      localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(Array.from(favoriteIds)));
    } catch (e) {
      console.error('[PromptLibrary] Failed to save favorites to localStorage:', e);
    }
  }

  function getAllPrompts() {
    return [...customPrompts, ...CURATED_PROMPTS];
  }

  function findPromptById(id) {
    return getAllPrompts().find(p => p.id === id);
  }

  function uid() {
    return 'custom_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // =========================================================================
  // 4. Toast Notification
  // =========================================================================

  function showToast(message, duration = 2800) {
    // If MultiAI Hub's main renderer already exposes showToast, try it
    if (typeof window.showToast === 'function') {
      try {
        window.showToast(message, duration);
        return;
      } catch (_) {}
    }

    let toastEl = document.getElementById('prompt-library-toast');
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'prompt-library-toast';
      toastEl.className = 'prompt-toast hidden';
      document.body.appendChild(toastEl);
    }

    toastEl.textContent = message;
    toastEl.classList.remove('hidden');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, duration);
  }

  // =========================================================================
  // 5. Active Webview Detection & Chat Text Injection
  // =========================================================================

  /**
   * Retrieves the currently active webview element in MultiAI Hub.
   */
  function getActiveWebview() {
    // Priority 1: Check activeAccount() & getWebview() if exposed by renderer.js
    try {
      if (typeof window.activeAccount === 'function' && typeof window.getWebview === 'function') {
        const acc = window.activeAccount();
        if (acc && acc.id) {
          const wv = window.getWebview(acc.id);
          if (wv) return wv;
        }
      }
    } catch (_) {}

    // Priority 2: Look for active webview marked with .active
    const activeWv = document.querySelector('#webview-host webview.active');
    if (activeWv) return activeWv;

    // Priority 3: First visible webview in host
    const allWebviews = document.querySelectorAll('#webview-host webview');
    for (let i = 0; i < allWebviews.length; i++) {
      const wv = allWebviews[i];
      if (wv.offsetParent !== null || wv.style.display !== 'none') {
        return wv;
      }
    }

    // Priority 4: Any webview present
    return allWebviews[0] || null;
  }

  /**
   * Builds the guest-page script that locates the chat message box
   * (ProseMirror, Lexical, Quill, ContentEditable, or Textarea) and
   * injects the prompt text while safely syncing with React state.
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

  // 1. Candidate contenteditable editors (Claude ProseMirror, ChatGPT prompt-textarea, Gemini rich-textarea, Lexical)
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

  // 2. Candidate textareas (DeepSeek #chat-input, Mistral, Perplexity, Poe, Generic)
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
   * Executes DOM text injection into the active webview.
   * If injection fails or no webview is available, cleanly falls back to clipboard.
   */
  async function injectTextIntoActiveChat(text, promptTitle = 'Prompt') {
    const wv = getActiveWebview();

    if (!wv) {
      await copyToClipboard(text);
      showToast(`📋 Copied "${promptTitle}" to clipboard!`);
      return false;
    }

    try {
      // If window.injectText is available in renderer.js, we can also use it
      let result = null;
      if (typeof window.injectText === 'function') {
        result = await window.injectText(wv, text, false).catch(() => null);
      }

      // If window.injectText didn't return or isn't defined, run our guest script
      if (!result) {
        result = await wv.executeJavaScript(buildGuestInjectionScript(text)).catch(() => null);
      }

      if (result && (result === 'contenteditable' || result === 'textarea' || result.success)) {
        showToast(`⚡ Injected "${promptTitle}" into active chat!`);
        return true;
      } else {
        // Fallback to clipboard if chat input wasn't found
        await copyToClipboard(text);
        showToast(`⚠️ Chat box not found. Copied "${promptTitle}" to clipboard!`);
        return false;
      }
    } catch (err) {
      console.warn('[PromptLibrary] Injection failed, falling back to clipboard:', err);
      await copyToClipboard(text);
      showToast(`⚠️ Injection error. Copied "${promptTitle}" to clipboard!`);
      return false;
    }
  }

  /**
   * Copies text directly to system clipboard.
   */
  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}

    // Fallback using textarea execCommand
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
      console.error('[PromptLibrary] Failed to copy to clipboard:', e);
      return false;
    }
  }

  // =========================================================================
  // 6. Placeholder Extraction & Interpolation
  // =========================================================================

  /**
   * Extracts unique {{VARIABLE}} placeholder keys from a template string.
   */
  function extractPlaceholders(templateText) {
    const regex = /\{\{([A-Z0-9_]+)\}\}/g;
    const matches = new Set();
    let m;
    while ((m = regex.exec(templateText)) !== null) {
      matches.add(m[1]);
    }
    return Array.from(matches);
  }

  /**
   * Replaces placeholders in template with supplied values object.
   */
  function interpolateTemplate(templateText, values = {}) {
    let result = templateText;
    for (const [key, val] of Object.entries(values)) {
      const pattern = new RegExp('\\{\\{' + key + '\\}\\}', 'g');
      result = result.replace(pattern, val || '');
    }
    return result;
  }

  // =========================================================================
  // 7. Modal & UI Rendering
  // =========================================================================

  function ensureModalsInDOM() {
    if (document.getElementById('prompt-library-backdrop')) {
      return;
    }

    const modalHTML = `
      <!-- Prompt Library Modal -->
      <div id="prompt-library-backdrop" class="prompt-lib-backdrop hidden">
        <div id="prompt-library-modal" class="prompt-lib-modal">
          <div class="prompt-lib-header">
            <div class="prompt-lib-title-group">
              <span class="prompt-lib-icon">📚</span>
              <div>
                <h2 class="prompt-lib-title">Prompt Library &amp; Quick Injection</h2>
                <div class="prompt-lib-subtitle">Curated engineering templates &amp; custom snippets with 1-click chat drop-in</div>
              </div>
            </div>
            <div class="prompt-lib-header-actions">
              <button id="prompt-lib-new-btn" class="prompt-lib-btn-primary" title="Create a new custom prompt">+ New Prompt</button>
              <button id="prompt-lib-close-btn" class="prompt-lib-icon-btn" title="Close (Esc)">✕</button>
            </div>
          </div>

          <div class="prompt-lib-toolbar">
            <div class="prompt-lib-search-wrap">
              <span class="search-icon">🔍</span>
              <input id="prompt-lib-search-input" type="text" placeholder="Search prompts by title, tag, or content… (Esc to exit)" />
              <button id="prompt-lib-search-clear" class="search-clear-btn hidden" title="Clear search">✕</button>
            </div>
            <div class="prompt-lib-stats" id="prompt-lib-stats-badge">12 Prompts</div>
          </div>

          <div class="prompt-lib-categories-row" id="prompt-lib-categories">
            <button class="prompt-category-pill active" data-category="all">All</button>
            <button class="prompt-category-pill" data-category="Coding">Coding</button>
            <button class="prompt-category-pill" data-category="Security">Security</button>
            <button class="prompt-category-pill" data-category="Writing">Writing</button>
            <button class="prompt-category-pill" data-category="System">System</button>
            <button class="prompt-category-pill" data-category="Custom">Custom</button>
            <button class="prompt-category-pill" data-category="favorites">★ Favorites</button>
          </div>

          <div class="prompt-lib-cards-grid" id="prompt-lib-grid">
            <!-- Dynamically populated -->
          </div>
        </div>
      </div>

      <!-- Custom Prompt Editor Modal -->
      <div id="prompt-editor-backdrop" class="prompt-lib-backdrop hidden">
        <div id="prompt-editor-modal" class="prompt-lib-submodal">
          <div class="prompt-lib-header">
            <div class="prompt-lib-title-group">
              <span class="prompt-lib-icon">✎</span>
              <div>
                <h2 id="prompt-editor-title" class="prompt-lib-title">Create Custom Prompt</h2>
                <div class="prompt-lib-subtitle">Add your personal snippet with reusable {{VARIABLE}} placeholders</div>
              </div>
            </div>
            <button id="prompt-editor-close-btn" class="prompt-lib-icon-btn" title="Close">✕</button>
          </div>
          <div class="prompt-editor-body">
            <input type="hidden" id="prompt-editor-id" />
            <div class="prompt-form-row">
              <div class="prompt-form-col" style="flex: 2;">
                <label class="field-label">Title <span class="required">*</span></label>
                <input id="prompt-editor-title-input" type="text" placeholder="e.g. Next.js Server Action Boilerplate" />
              </div>
              <div class="prompt-form-col" style="flex: 1;">
                <label class="field-label">Category</label>
                <select id="prompt-editor-category-select">
                  <option value="Coding">Coding</option>
                  <option value="Security">Security</option>
                  <option value="Writing">Writing</option>
                  <option value="System">System</option>
                  <option value="Custom">Custom</option>
                </select>
              </div>
            </div>
            <div class="prompt-form-row">
              <div class="prompt-form-col" style="flex: 1;">
                <label class="field-label">Tags <span class="field-hint">(comma separated)</span></label>
                <input id="prompt-editor-tags-input" type="text" placeholder="e.g. react, nextjs, backend" />
              </div>
              <div class="prompt-form-col" style="flex: 1;">
                <label class="field-label">Brief Description <span class="field-hint">(optional)</span></label>
                <input id="prompt-editor-desc-input" type="text" placeholder="e.g. Production pattern with error boundary" />
              </div>
            </div>
            <label class="field-label">Prompt Content <span class="required">*</span> <span class="field-hint">(Tip: use {{VARIABLE}} for interactive placeholders)</span></label>
            <textarea id="prompt-editor-content-input" rows="8" placeholder="Type or paste your prompt template here...&#10;&#10;Example:&#10;Please review the following {{LANGUAGE}} code for {{FOCUS_AREA}}:&#10;\`\`\`&#10;{{CODE}}&#10;\`\`\`"></textarea>
          </div>
          <div class="modal-actions prompt-modal-actions">
            <button id="prompt-editor-cancel-btn" class="btn-prompt-secondary">Cancel</button>
            <button id="prompt-editor-save-btn" class="prompt-lib-btn-primary">Save Prompt</button>
          </div>
        </div>
      </div>

      <!-- Prompt Placeholder Fill Modal -->
      <div id="prompt-placeholder-backdrop" class="prompt-lib-backdrop hidden">
        <div id="prompt-placeholder-modal" class="prompt-lib-submodal">
          <div class="prompt-lib-header">
            <div class="prompt-lib-title-group">
              <span class="prompt-lib-icon">⚡</span>
              <div>
                <h2 id="placeholder-modal-title" class="prompt-lib-title">Fill Prompt Placeholders</h2>
                <div id="placeholder-modal-subtitle" class="prompt-lib-subtitle">Customize template variables before dropping into chat</div>
              </div>
            </div>
            <button id="placeholder-close-btn" class="prompt-lib-icon-btn" title="Close">✕</button>
          </div>
          <div class="prompt-placeholder-body" id="prompt-placeholder-fields">
            <!-- Dynamically generated placeholder input fields -->
          </div>
          <div class="modal-actions prompt-modal-actions">
            <button id="placeholder-cancel-btn" class="btn-prompt-secondary">Cancel</button>
            <button id="placeholder-skip-btn" class="prompt-btn-secondary" title="Insert prompt with raw {{VARIABLE}} tags">Insert Raw</button>
            <button id="placeholder-confirm-btn" class="btn-dropin">⚡ Drop-in Prompt</button>
          </div>
        </div>
      </div>
    `;

    const container = document.createElement('div');
    container.id = 'prompt-library-modals-root';
    container.innerHTML = modalHTML;
    document.body.appendChild(container);
  }

  function getBadgeClass(category) {
    const cat = (category || '').toLowerCase();
    if (cat === 'coding') return 'prompt-badge-coding';
    if (cat === 'security') return 'prompt-badge-security';
    if (cat === 'writing') return 'prompt-badge-writing';
    if (cat === 'system') return 'prompt-badge-system';
    return 'prompt-badge-custom';
  }

  function renderCards() {
    const gridEl = document.getElementById('prompt-lib-grid');
    const statsBadge = document.getElementById('prompt-lib-stats-badge');
    if (!gridEl) return;

    let prompts = getAllPrompts();

    // 1. Category Filter
    if (currentCategory === 'favorites') {
      prompts = prompts.filter(p => favoriteIds.has(p.id));
    } else if (currentCategory === 'Custom') {
      prompts = prompts.filter(p => !!p.isCustom);
    } else if (currentCategory !== 'all') {
      prompts = prompts.filter(p => {
        return (p.category && p.category.toLowerCase() === currentCategory.toLowerCase()) ||
               (Array.isArray(p.tags) && p.tags.some(t => t.toLowerCase() === currentCategory.toLowerCase()));
      });
    }

    // 2. Search Query Filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      prompts = prompts.filter(p => {
        const titleMatch = (p.title || '').toLowerCase().includes(q);
        const descMatch = (p.description || '').toLowerCase().includes(q);
        const tagMatch = Array.isArray(p.tags) && p.tags.some(t => t.toLowerCase().includes(q));
        const contentMatch = (p.template || '').toLowerCase().includes(q);
        return titleMatch || descMatch || tagMatch || contentMatch;
      });
    }

    // Update Stats Badge
    if (statsBadge) {
      statsBadge.textContent = `${prompts.length} Prompt${prompts.length === 1 ? '' : 's'}`;
    }

    // Empty State
    if (prompts.length === 0) {
      gridEl.innerHTML = `
        <div class="prompt-grid-empty">
          <div class="prompt-empty-icon">🔍</div>
          <div class="prompt-empty-title">No prompts found</div>
          <div class="prompt-empty-text">No prompt templates match your search or filter. Try a different query or create a new custom prompt!</div>
        </div>
      `;
      return;
    }

    // Build Cards HTML
    gridEl.innerHTML = '';
    prompts.forEach(p => {
      const isFav = favoriteIds.has(p.id);
      const isCustom = !!p.isCustom;
      const badgeClass = getBadgeClass(p.category);

      const card = document.createElement('div');
      card.className = 'prompt-card';
      card.dataset.id = p.id;

      // Extract preview text (first 3-4 lines)
      const previewLines = (p.template || '').split('\n').slice(0, 4).join('\n');

      card.innerHTML = `
        <div class="prompt-card-header">
          <div class="prompt-card-title-group">
            <h3 class="prompt-card-title">${escapeHTML(p.title)}</h3>
            <span class="prompt-badge ${badgeClass}">${escapeHTML(p.category || 'Custom')}</span>
          </div>
          <button class="prompt-star-btn ${isFav ? 'active' : ''}" data-action="favorite" data-id="${p.id}" title="${isFav ? 'Remove from favorites' : 'Add to favorites'}">${isFav ? '★' : '☆'}</button>
        </div>

        ${p.description ? `<div class="prompt-card-desc">${escapeHTML(p.description)}</div>` : ''}

        ${p.tags && p.tags.length ? `
          <div class="prompt-tags-row">
            ${p.tags.map(t => `<span class="prompt-tag">#${escapeHTML(t)}</span>`).join('')}
          </div>
        ` : ''}

        <div class="prompt-preview-wrap">
          <pre class="prompt-preview-text">${escapeHTML(previewLines)}</pre>
          <div class="prompt-preview-fade"></div>
        </div>

        <div class="prompt-card-actions">
          <div class="prompt-actions-left">
            <button class="btn-dropin" data-action="dropin" data-id="${p.id}" title="Inject prompt into active chat">
              ⚡ Drop-in
            </button>
            <button class="btn-prompt-secondary" data-action="copy" data-id="${p.id}" title="Copy prompt to clipboard">
              📋 Copy
            </button>
          </div>
          <div class="prompt-actions-right">
            ${isCustom ? `
              <button class="btn-prompt-icon" data-action="edit" data-id="${p.id}" title="Edit custom prompt">✎</button>
              <button class="btn-prompt-icon danger" data-action="delete" data-id="${p.id}" title="Delete custom prompt">🗑</button>
            ` : ''}
          </div>
        </div>
      `;

      gridEl.appendChild(card);
    });
  }

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // =========================================================================
  // 8. Placeholder Interactive Fill Modal
  // =========================================================================

  function openPlaceholderModal(prompt, onConfirm, onSkip) {
    const backdrop = document.getElementById('prompt-placeholder-backdrop');
    const fieldsContainer = document.getElementById('prompt-placeholder-fields');
    const modalTitle = document.getElementById('placeholder-modal-title');
    const modalSubtitle = document.getElementById('placeholder-modal-subtitle');
    const confirmBtn = document.getElementById('placeholder-confirm-btn');
    const skipBtn = document.getElementById('placeholder-skip-btn');
    const cancelBtn = document.getElementById('placeholder-cancel-btn');
    const closeBtn = document.getElementById('placeholder-close-btn');

    if (!backdrop || !fieldsContainer) return;

    modalTitle.textContent = `Fill: ${prompt.title}`;
    modalSubtitle.textContent = 'Fill in template placeholders or paste clipboard content directly:';

    const placeholders = extractPlaceholders(prompt.template);
    fieldsContainer.innerHTML = '';

    placeholders.forEach(key => {
      const isMultiLine = ['CODE', 'SOURCE_TEXT', 'CONTEXT', 'ERROR_TRACE', 'SYSTEM_SPECIFICATION', 'RAW_PROMPT'].includes(key);

      const fieldCard = document.createElement('div');
      fieldCard.className = 'placeholder-field-card';

      fieldCard.innerHTML = `
        <div class="placeholder-field-header">
          <span class="placeholder-badge">{{${escapeHTML(key)}}}</span>
          <button type="button" class="placeholder-paste-btn" data-paste-for="${escapeHTML(key)}">📋 Paste Clipboard</button>
        </div>
        ${isMultiLine ? `
          <textarea id="ph-input-${escapeHTML(key)}" rows="4" placeholder="Enter or paste ${escapeHTML(key.toLowerCase())}..."></textarea>
        ` : `
          <input type="text" id="ph-input-${escapeHTML(key)}" placeholder="Enter ${escapeHTML(key.toLowerCase())}..." />
        `}
      `;

      fieldsContainer.appendChild(fieldCard);
    });

    // Wire up Paste Clipboard buttons
    fieldsContainer.querySelectorAll('.placeholder-paste-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.pasteFor;
        const input = document.getElementById(`ph-input-${key}`);
        if (!input) return;
        try {
          const clipText = await navigator.clipboard.readText();
          if (clipText) {
            input.value = clipText;
            input.focus();
            showToast(`📋 Pasted into {{${key}}}`);
          }
        } catch (e) {
          showToast('Clipboard access unavailable');
        }
      });
    });

    function cleanUp() {
      backdrop.classList.add('hidden');
      confirmBtn.onclick = null;
      skipBtn.onclick = null;
      cancelBtn.onclick = null;
      closeBtn.onclick = null;
    }

    confirmBtn.onclick = () => {
      const values = {};
      placeholders.forEach(key => {
        const input = document.getElementById(`ph-input-${key}`);
        values[key] = input ? input.value : '';
      });
      cleanUp();
      onConfirm(values);
    };

    skipBtn.onclick = () => {
      cleanUp();
      onSkip();
    };

    cancelBtn.onclick = cleanUp;
    closeBtn.onclick = cleanUp;

    backdrop.classList.remove('hidden');

    // Auto-focus the first field
    if (placeholders.length > 0) {
      setTimeout(() => {
        const firstInput = document.getElementById(`ph-input-${placeholders[0]}`);
        if (firstInput) firstInput.focus();
      }, 50);
    }
  }

  // =========================================================================
  // 9. Custom Prompt Editor Modal
  // =========================================================================

  function openPromptEditor(existingPrompt = null) {
    const backdrop = document.getElementById('prompt-editor-backdrop');
    const titleEl = document.getElementById('prompt-editor-title');
    const idInput = document.getElementById('prompt-editor-id');
    const titleInput = document.getElementById('prompt-editor-title-input');
    const categorySelect = document.getElementById('prompt-editor-category-select');
    const tagsInput = document.getElementById('prompt-editor-tags-input');
    const descInput = document.getElementById('prompt-editor-desc-input');
    const contentInput = document.getElementById('prompt-editor-content-input');

    if (!backdrop) return;

    if (existingPrompt) {
      titleEl.textContent = 'Edit Custom Prompt';
      idInput.value = existingPrompt.id;
      titleInput.value = existingPrompt.title || '';
      categorySelect.value = existingPrompt.category || 'Coding';
      tagsInput.value = (existingPrompt.tags || []).join(', ');
      descInput.value = existingPrompt.description || '';
      contentInput.value = existingPrompt.template || '';
    } else {
      titleEl.textContent = 'Create Custom Prompt';
      idInput.value = '';
      titleInput.value = '';
      categorySelect.value = 'Coding';
      tagsInput.value = '';
      descInput.value = '';
      contentInput.value = '';
    }

    backdrop.classList.remove('hidden');
    setTimeout(() => titleInput.focus(), 50);
  }

  function closePromptEditor() {
    const backdrop = document.getElementById('prompt-editor-backdrop');
    if (backdrop) backdrop.classList.add('hidden');
  }

  function saveCustomPromptFromEditor() {
    const idInput = document.getElementById('prompt-editor-id');
    const titleInput = document.getElementById('prompt-editor-title-input');
    const categorySelect = document.getElementById('prompt-editor-category-select');
    const tagsInput = document.getElementById('prompt-editor-tags-input');
    const descInput = document.getElementById('prompt-editor-desc-input');
    const contentInput = document.getElementById('prompt-editor-content-input');

    const title = titleInput.value.trim();
    const template = contentInput.value.trim();

    if (!title) {
      alert('Please provide a title for your custom prompt.');
      titleInput.focus();
      return;
    }

    if (!template) {
      alert('Please provide content for your prompt template.');
      contentInput.focus();
      return;
    }

    const tags = tagsInput.value
      .split(',')
      .map(t => t.trim().toLowerCase())
      .filter(Boolean);

    const promptId = idInput.value;

    if (promptId) {
      // Editing existing
      const existing = customPrompts.find(p => p.id === promptId);
      if (existing) {
        existing.title = title;
        existing.category = categorySelect.value;
        existing.tags = tags;
        existing.description = descInput.value.trim();
        existing.template = template;
        existing.updatedAt = Date.now();
      }
      showToast(`✓ Updated custom prompt "${title}"`);
    } else {
      // Creating new
      const newPrompt = {
        id: uid(),
        title,
        category: categorySelect.value,
        tags,
        description: descInput.value.trim(),
        template,
        isCustom: true,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      customPrompts.unshift(newPrompt);
      showToast(`✓ Created custom prompt "${title}"`);
    }

    saveCustomPromptsToStorage();
    closePromptEditor();
    renderCards();
  }

  function deleteCustomPrompt(id) {
    const prompt = customPrompts.find(p => p.id === id);
    if (!prompt) return;

    if (!confirm(`Delete custom prompt "${prompt.title}"?`)) {
      return;
    }

    customPrompts = customPrompts.filter(p => p.id !== id);
    favoriteIds.delete(id);
    saveCustomPromptsToStorage();
    saveFavoritesToStorage();
    renderCards();
    showToast(`Deleted custom prompt "${prompt.title}"`);
  }

  function toggleFavorite(id) {
    if (favoriteIds.has(id)) {
      favoriteIds.delete(id);
    } else {
      favoriteIds.add(id);
    }
    saveFavoritesToStorage();
    renderCards();
  }

  // =========================================================================
  // 10. Execution Actions: Drop-in & Copy
  // =========================================================================

  async function triggerDropIn(promptId) {
    const prompt = findPromptById(promptId);
    if (!prompt) return;

    const placeholders = extractPlaceholders(prompt.template);

    if (placeholders.length > 0) {
      // Show placeholder fill modal
      openPlaceholderModal(
        prompt,
        // On Confirm with values:
        async (values) => {
          const filled = interpolateTemplate(prompt.template, values);
          closePromptLibrary();
          await injectTextIntoActiveChat(filled, prompt.title);
        },
        // On Skip / Raw:
        async () => {
          closePromptLibrary();
          await injectTextIntoActiveChat(prompt.template, prompt.title);
        }
      );
    } else {
      // Direct drop-in with 0 extra clicks
      closePromptLibrary();
      await injectTextIntoActiveChat(prompt.template, prompt.title);
    }
  }

  async function triggerCopy(promptId) {
    const prompt = findPromptById(promptId);
    if (!prompt) return;

    const placeholders = extractPlaceholders(prompt.template);

    if (placeholders.length > 0) {
      openPlaceholderModal(
        prompt,
        async (values) => {
          const filled = interpolateTemplate(prompt.template, values);
          await copyToClipboard(filled);
          showToast(`📋 Copied "${prompt.title}" to clipboard!`);
        },
        async () => {
          await copyToClipboard(prompt.template);
          showToast(`📋 Copied "${prompt.title}" to clipboard!`);
        }
      );
    } else {
      await copyToClipboard(prompt.template);
      showToast(`📋 Copied "${prompt.title}" to clipboard!`);
    }
  }

  // =========================================================================
  // 11. Event Handlers & Lifecycle
  // =========================================================================

  function openPromptLibrary(categoryFilter = null) {
    ensureModalsInDOM();
    const backdrop = document.getElementById('prompt-library-backdrop');
    if (!backdrop) return;

    if (categoryFilter) {
      currentCategory = categoryFilter;
      // Update active category pill
      document.querySelectorAll('#prompt-lib-categories .prompt-category-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.category.toLowerCase() === categoryFilter.toLowerCase());
      });
    }

    renderCards();
    backdrop.classList.remove('hidden');

    // Auto-focus search input
    setTimeout(() => {
      const searchInput = document.getElementById('prompt-lib-search-input');
      if (searchInput) searchInput.focus();
    }, 60);
  }

  function closePromptLibrary() {
    const backdrop = document.getElementById('prompt-library-backdrop');
    if (backdrop) backdrop.classList.add('hidden');
    closePromptEditor();
    const phBackdrop = document.getElementById('prompt-placeholder-backdrop');
    if (phBackdrop) phBackdrop.classList.add('hidden');
  }

  function togglePromptLibrary() {
    const backdrop = document.getElementById('prompt-library-backdrop');
    if (backdrop && !backdrop.classList.contains('hidden')) {
      closePromptLibrary();
    } else {
      openPromptLibrary();
    }
  }

  function attachEventListeners() {
    ensureModalsInDOM();

    // 1. Close buttons
    const closeBtn = document.getElementById('prompt-lib-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closePromptLibrary);

    const backdrop = document.getElementById('prompt-library-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closePromptLibrary();
      });
    }

    // 2. New Prompt Button
    const newBtn = document.getElementById('prompt-lib-new-btn');
    if (newBtn) newBtn.addEventListener('click', () => openPromptEditor(null));

    // 3. Search & Clear
    const searchInput = document.getElementById('prompt-lib-search-input');
    const searchClear = document.getElementById('prompt-lib-search-clear');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (searchClear) searchClear.classList.toggle('hidden', !searchQuery);
        renderCards();
      });
    }
    if (searchClear) {
      searchClear.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        searchQuery = '';
        searchClear.classList.add('hidden');
        renderCards();
        if (searchInput) searchInput.focus();
      });
    }

    // 4. Category Pills
    const categoriesContainer = document.getElementById('prompt-lib-categories');
    if (categoriesContainer) {
      categoriesContainer.addEventListener('click', (e) => {
        const pill = e.target.closest('.prompt-category-pill');
        if (!pill) return;

        categoriesContainer.querySelectorAll('.prompt-category-pill').forEach(btn => btn.classList.remove('active'));
        pill.classList.add('active');

        currentCategory = pill.dataset.category;
        renderCards();
      });
    }

    // 5. Card Grid Actions (Delegated)
    const gridEl = document.getElementById('prompt-lib-grid');
    if (gridEl) {
      gridEl.addEventListener('click', (e) => {
        const target = e.target.closest('[data-action]');
        if (!target) return;

        const action = target.dataset.action;
        const id = target.dataset.id;

        if (action === 'dropin') {
          triggerDropIn(id);
        } else if (action === 'copy') {
          triggerCopy(id);
        } else if (action === 'favorite') {
          toggleFavorite(id);
        } else if (action === 'edit') {
          const p = customPrompts.find(item => item.id === id);
          if (p) openPromptEditor(p);
        } else if (action === 'delete') {
          deleteCustomPrompt(id);
        }
      });
    }

    // 6. Custom Prompt Editor Actions
    const editorClose = document.getElementById('prompt-editor-close-btn');
    const editorCancel = document.getElementById('prompt-editor-cancel-btn');
    const editorSave = document.getElementById('prompt-editor-save-btn');
    const editorBackdrop = document.getElementById('prompt-editor-backdrop');

    if (editorClose) editorClose.addEventListener('click', closePromptEditor);
    if (editorCancel) editorCancel.addEventListener('click', closePromptEditor);
    if (editorSave) editorSave.addEventListener('click', saveCustomPromptFromEditor);
    if (editorBackdrop) {
      editorBackdrop.addEventListener('click', (e) => {
        if (e.target === editorBackdrop) closePromptEditor();
      });
    }

    // 7. Global Keyboard Shortcuts: Esc to close, Ctrl+P / Alt+P to toggle
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const phBackdrop = document.getElementById('prompt-placeholder-backdrop');
        const editorBackdrop = document.getElementById('prompt-editor-backdrop');
        const mainBackdrop = document.getElementById('prompt-library-backdrop');

        if (phBackdrop && !phBackdrop.classList.contains('hidden')) {
          phBackdrop.classList.add('hidden');
          e.stopPropagation();
          return;
        }
        if (editorBackdrop && !editorBackdrop.classList.contains('hidden')) {
          editorBackdrop.classList.add('hidden');
          e.stopPropagation();
          return;
        }
        if (mainBackdrop && !mainBackdrop.classList.contains('hidden')) {
          closePromptLibrary();
          e.stopPropagation();
          return;
        }
      }

      // Quick hotkey: Alt+P or Ctrl+Shift+P
      if ((e.altKey && e.key.toLowerCase() === 'p') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        togglePromptLibrary();
      }
    });

    // 8. Ribbon & Drawer Trigger Buttons
    const ribbonBtn = document.getElementById('prompt-library-btn');
    if (ribbonBtn) {
      ribbonBtn.addEventListener('click', () => openPromptLibrary());
    }

    const drawerBtn = document.getElementById('drawer-prompt-lib-btn');
    if (drawerBtn) {
      drawerBtn.addEventListener('click', () => openPromptLibrary());
    }
  }

  // =========================================================================
  // 12. Public API: window.PromptLibrary
  // =========================================================================

  const PromptLibrary = {
    openPromptLibrary,
    closePromptLibrary,
    togglePromptLibrary,
    dropInPrompt: triggerDropIn,
    copyPrompt: triggerCopy,
    saveCustomPrompt: (data) => {
      const p = {
        id: data.id || uid(),
        title: data.title || 'Untitled Prompt',
        category: data.category || 'Custom',
        tags: Array.isArray(data.tags) ? data.tags : [],
        description: data.description || '',
        template: data.template || '',
        isCustom: true,
        createdAt: data.createdAt || Date.now(),
        updatedAt: Date.now()
      };
      const idx = customPrompts.findIndex(item => item.id === p.id);
      if (idx >= 0) {
        customPrompts[idx] = p;
      } else {
        customPrompts.unshift(p);
      }
      saveCustomPromptsToStorage();
      renderCards();
      return p;
    },
    deleteCustomPrompt,
    toggleFavorite,
    getPrompts: getAllPrompts,
    getCuratedPrompts: () => [...CURATED_PROMPTS],
    getCustomPrompts: () => [...customPrompts],
    injectTextIntoActiveChat
  };

  // Expose on window
  window.PromptLibrary = PromptLibrary;

  // Initialize on load
  function init() {
    loadCustomPrompts();
    loadFavorites();
    ensureModalsInDOM();
    attachEventListeners();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
