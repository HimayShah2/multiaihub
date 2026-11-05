/**
 * MultiAI Hub — Automated Multi-Model Chaining & AI Pipeline Engine
 * =============================================================================
 * Enables automated, multi-agent reasoning workflows across different AI tabs
 * (Claude, Gemini, ChatGPT, DeepSeek, and custom models).
 *
 * Core Capabilities:
 * - Chained Multi-Step Reasoning Pipelines (e.g. Ideate -> Architect -> Security Audit)
 * - Dynamic Variable Interpolation ({{INPUT}}, {{PREVIOUS_OUTPUT}}, {{STEP_N_OUTPUT}})
 * - Intelligent Output Extraction & Generation Completion Detection (Stop button + text stability)
 * - Visual Stepper with Live Pulsating Nodes & Progress Meter
 * - Interactive Controls: Pause, Resume, Cancel, and Instant Manual Accept
 * - Final Result Hub with 1-Click Markdown Export and Cross-Tab Handoff
 * =============================================================================
 */

(function (global) {
  'use strict';

  // =========================================================================
  // 1. Preset Workflow Templates
  // =========================================================================

  const PIPELINE_PRESETS = [
    {
      id: 'preset-ideate-implement',
      name: 'Ideate & Implement',
      icon: '💡',
      description: 'Query Gemini for creative brainstorming -> feed output to Claude for code architecture -> feed code to DeepSeek for security & edge case audit.',
      flowText: 'Gemini ➔ Claude ➔ DeepSeek',
      recommendedInput: 'Build a high-performance distributed task queue in Node.js & Redis with automatic retries and dead-letter queues.',
      steps: [
        {
          id: 'step_ideate',
          name: 'Creative Brainstorming & Concepts',
          preferredService: 'gemini',
          promptTemplate: `You are an expert creative innovator and product architect. Brainstorm 5 distinct, high-impact architectural concepts and design approaches for the following requirement:

### Problem Statement / Goal:
{{INPUT}}

For each concept, outline:
1. Core approach & architectural philosophy
2. Key advantages and performance characteristics
3. Differentiators vs. naive implementations
4. Potential trade-offs

Conclude with a clear recommendation on the single best concept to carry forward into production implementation.`,
          autoSubmit: true,
          timeoutSeconds: 90
        },
        {
          id: 'step_architect',
          name: 'System Architecture & Implementation',
          preferredService: 'claude',
          promptTemplate: `You are a Principal Software Architect. Review the following brainstormed concepts and synthesize them into a concrete, production-grade technical specification and implementation:

### Brainstormed Concepts:
{{PREVIOUS_OUTPUT}}

### Implementation Requirements:
1. Adopt the recommended concept and detail the concrete component design and state flow.
2. Provide idiomatic, modular interface contracts, data models, and core execution code.
3. Include comprehensive error boundaries, resiliency policies (circuit breaker, backoff retries), and graceful degradation.`,
          autoSubmit: true,
          timeoutSeconds: 120
        },
        {
          id: 'step_audit',
          name: 'Security, Concurrency & Edge Case Audit',
          preferredService: 'deepseek',
          promptTemplate: `You are a ruthless code auditor and security engineer. Perform an exhaustive review of the technical architecture and implementation provided below:

### Architecture & Implementation Under Review:
{{PREVIOUS_OUTPUT}}

### Audit Scope:
1. **Security Vulnerabilities**: Identify any injection points, auth flaws, denial-of-service risks, or memory leaks.
2. **Race Conditions & Concurrency**: Check for locking hazards, clock drift, or unhandled parallel state collisions.
3. **Hardened Refinements**: Provide concrete code patches for the identified flaws and production readiness sign-off.`,
          autoSubmit: true,
          timeoutSeconds: 90
        }
      ]
    },
    {
      id: 'preset-verify-refine',
      name: 'Verify & Refine',
      icon: '🛡️',
      description: 'Send prompt to Claude -> send Claude\'s answer to ChatGPT to find subtle flaws & blind spots -> send critique back to Claude to produce the finalized, bulletproof answer.',
      flowText: 'Claude ➔ ChatGPT ➔ Claude',
      recommendedInput: 'Design an end-to-end multi-tenant authentication and authorization system using JWT and session cookies.',
      steps: [
        {
          id: 'step_initial_solution',
          name: 'Initial Solution & Thesis',
          preferredService: 'claude',
          promptTemplate: `Provide a rigorous, comprehensive solution for the following challenge from first principles:

{{INPUT}}

Detail all assumptions, architecture decisions, and code specifications.`,
          autoSubmit: true,
          timeoutSeconds: 90
        },
        {
          id: 'step_flaw_critique',
          name: 'Red-Teaming & Flaw Detection',
          preferredService: 'chatgpt',
          promptTemplate: `You are an elite adversary and critical reviewer. Heavily scrutinize the proposed solution below:

### Proposed Solution:
{{PREVIOUS_OUTPUT}}

### Critical Review Directives:
1. Identify subtle edge cases, invalid assumptions, or hidden failure modes.
2. Highlight areas that lack clarity, scalability, or maintainability.
3. Rank the top 3 most critical flaws that must be remedied.`,
          autoSubmit: true,
          timeoutSeconds: 90
        },
        {
          id: 'step_final_refinement',
          name: 'Definitive Refined Solution',
          preferredService: 'claude',
          promptTemplate: `You previously formulated an initial solution, which has undergone adversarial review. Address every critique and deliver the perfected final answer:

### Identified Critiques & Flaws:
{{PREVIOUS_OUTPUT}}

### Your Original Solution:
{{STEP_1_OUTPUT}}

Produce the finalized, bulletproof production deliverable addressing all valid concerns.`,
          autoSubmit: true,
          timeoutSeconds: 120
        }
      ]
    },
    {
      id: 'preset-consensus-check',
      name: 'Dual Model Consensus',
      icon: '⚖️',
      description: 'Broadcast problem to Claude & Gemini independently -> combine both responses into a synthesis prompt sent to ChatGPT/DeepSeek to find consensus and resolve conflicts.',
      flowText: 'Claude ➔ Gemini ➔ ChatGPT',
      recommendedInput: 'Should our tech stack migrate from REST to GraphQL, or should we adopt gRPC for internal services and REST for public APIs?',
      steps: [
        {
          id: 'step_claude_eval',
          name: 'Independent Analysis A (Claude)',
          preferredService: 'claude',
          promptTemplate: `Analyze the following strategic decision thoroughly:

### Question:
{{INPUT}}

Provide your structured perspective:
1. Core recommendation and technical justification
2. Key trade-offs, operational overhead, and developer velocity impacts
3. Real-world architectural benchmarks`,
          autoSubmit: true,
          timeoutSeconds: 90
        },
        {
          id: 'step_gemini_eval',
          name: 'Independent Analysis B (Gemini)',
          preferredService: 'gemini',
          promptTemplate: `Analyze the following strategic decision independently:

### Question:
{{INPUT}}

Provide your structured perspective:
1. Core recommendation and architectural evaluation
2. Hidden pitfalls, cloud infrastructure costs, and latency factors
3. Counter-arguments to common industry conventions`,
          autoSubmit: true,
          timeoutSeconds: 90
        },
        {
          id: 'step_synthesis_consensus',
          name: 'Consensus Synthesis & Final Verdict',
          preferredService: 'chatgpt',
          promptTemplate: `You are an executive Chief Technology Officer. Synthesize these two independent evaluations from top AI models to formulate a unified, authoritative consensus verdict:

### Strategic Decision:
{{INPUT}}

### Analysis A (Claude):
{{STEP_1_OUTPUT}}

### Analysis B (Gemini):
{{STEP_2_OUTPUT}}

### Synthesis Directives:
1. **Points of Strong Agreement**: Where do both perspectives align?
2. **Key Divergences & Conflict Analysis**: Where do they disagree, and which perspective is more sound?
3. **Definitive Consensus Verdict**: Deliver the final, unambiguous recommendation and phased rollout plan.`,
          autoSubmit: true,
          timeoutSeconds: 120
        }
      ]
    },
    {
      id: 'preset-architect-review',
      name: 'Architect & Review',
      icon: '🏛️',
      description: 'Claude generates the complete system architecture -> DeepSeek stress-tests security & concurrency -> ChatGPT formulates the executive rollout roadmap.',
      flowText: 'Claude ➔ DeepSeek ➔ ChatGPT',
      recommendedInput: 'Design a real-time collaborative document editor with offline-first capabilities using CRDTs.',
      steps: [
        {
          id: 'step_system_arch',
          name: 'System Architecture Design',
          preferredService: 'claude',
          promptTemplate: `Design a comprehensive, enterprise-ready system architecture for:

{{INPUT}}

Include state management, network protocol (WebSocket / WebRTC), conflict resolution algorithms, and data persistence models.`,
          autoSubmit: true,
          timeoutSeconds: 120
        },
        {
          id: 'step_stress_audit',
          name: 'Security & Concurrency Stress Test',
          preferredService: 'deepseek',
          promptTemplate: `Perform a deep technical stress test and security audit on this architecture:

### Architecture:
{{PREVIOUS_OUTPUT}}

Identify data corruption vectors, high-concurrency race conditions, and propose mathematical or algorithmic safeguards.`,
          autoSubmit: true,
          timeoutSeconds: 90
        },
        {
          id: 'step_exec_roadmap',
          name: 'Executive Production Roadmap',
          preferredService: 'chatgpt',
          promptTemplate: `Synthesize the architecture and stress audit into an actionable, phased production roadmap:

### Architecture:
{{STEP_1_OUTPUT}}

### Security & Stress Findings:
{{PREVIOUS_OUTPUT}}

Provide an executive milestone breakdown (MVP, Beta, Production Hardening) with risk mitigation gates.`,
          autoSubmit: true,
          timeoutSeconds: 90
        }
      ]
    },
    {
      id: 'preset-draft-polish',
      name: 'Draft & Polish',
      icon: '✍️',
      description: 'Gemini drafts expressive creative content -> ChatGPT refines structure and clarity -> Claude provides executive editorial polish.',
      flowText: 'Gemini ➔ ChatGPT ➔ Claude',
      recommendedInput: 'Write a persuasive launch announcement for MultiAI Hub targeting software engineers and AI power users.',
      steps: [
        {
          id: 'step_rapid_draft',
          name: 'Creative First Draft',
          preferredService: 'gemini',
          promptTemplate: `Write a compelling, expressive, and detailed first draft for:

{{INPUT}}

Focus on vibrant storytelling, core value propositions, and engaging hooks.`,
          autoSubmit: true,
          timeoutSeconds: 90
        },
        {
          id: 'step_structural_edit',
          name: 'Structural Editing & Clarity',
          preferredService: 'chatgpt',
          promptTemplate: `Edit and refine this draft for maximum punch, clarity, and structural momentum:

### First Draft:
{{PREVIOUS_OUTPUT}}

Eliminate passive phrasing, strengthen verbs, and organize with captivating headers and bullets.`,
          autoSubmit: true,
          timeoutSeconds: 90
        },
        {
          id: 'step_executive_polish',
          name: 'Executive Editorial Polish',
          preferredService: 'claude',
          promptTemplate: `Deliver the final, publication-grade editorial polish for this piece:

### Polished Draft:
{{PREVIOUS_OUTPUT}}

Ensure intellectual sophistication, perfect rhythm, and pristine typographical formatting.`,
          autoSubmit: true,
          timeoutSeconds: 90
        }
      ]
    }
  ];

  // =========================================================================
  // 2. State & Storage Management
  // =========================================================================

  const STORAGE_KEY_CUSTOM_PIPELINES = 'multiai_custom_pipelines_v1';

  let customPipelines = [];
  let currentPipeline = null;

  // Execution Engine Runtime State
  const executionState = {
    status: 'idle', // 'idle' | 'running' | 'paused' | 'completed' | 'cancelled' | 'error'
    currentStepIndex: -1,
    pipeline: null,
    stepResults: [],
    startTime: null,
    stepStartTime: null,
    timerInterval: null,
    pollInterval: null,
    manualAdvanceTrigger: null,
    isManualAdvancing: false
  };

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function loadCustomPipelines() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_PIPELINES);
      customPipelines = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(customPipelines)) customPipelines = [];
    } catch (_) {
      customPipelines = [];
    }
  }

  function saveCustomPipelines() {
    try {
      localStorage.setItem(STORAGE_KEY_CUSTOM_PIPELINES, JSON.stringify(customPipelines));
    } catch (e) {
      console.warn('[AIPipeline] Failed to save custom pipelines to localStorage:', e);
    }
  }

  // =========================================================================
  // 3. Environment & Tab Helpers
  // =========================================================================

  function getAccounts() {
    try {
      if (window.hubAPI && typeof window.hubAPI.getAccounts === 'function') {
        const accs = window.hubAPI.getAccounts();
        if (Array.isArray(accs)) return accs;
      }
    } catch (_) {}
    if (Array.isArray(window.accounts)) return window.accounts;
    return [];
  }

  function getServices() {
    try {
      if (window.hubAPI && typeof window.hubAPI.getServices === 'function') {
        const s = window.hubAPI.getServices();
        if (s) return s;
      }
    } catch (_) {}
    if (window.SERVICES) return window.SERVICES;
    return {
      claude: { label: 'Claude', color: '#D97757' },
      gemini: { label: 'Gemini', color: '#4E8FF7' },
      deepseek: { label: 'DeepSeek', color: '#3FBF8F' },
      chatgpt: { label: 'ChatGPT', color: '#8FD9C4' },
      perplexity: { label: 'Perplexity', color: '#2FB6A6' },
      mistral: { label: 'Mistral', color: '#FF7B00' },
      custom: { label: 'Custom URL', color: '#8A8D98' }
    };
  }

  function getWebviewForAccount(accountId) {
    if (!accountId) return null;
    return document.querySelector(`#webview-host webview[data-id="${accountId}"]`);
  }

  function switchToAccount(accountId) {
    if (!accountId) return;
    try {
      if (window.hubAPI && typeof window.hubAPI.switchTo === 'function') {
        window.hubAPI.switchTo(accountId);
        return;
      }
    } catch (_) {}

    if (typeof window.switchTo === 'function') {
      window.switchTo(accountId);
    }
  }

  /**
   * Find the best matching account ID for a requested service (e.g. 'gemini', 'claude').
   */
  function findBestAccountForService(serviceKey, fallbackIndex = 0) {
    const accounts = getAccounts();
    if (!accounts.length) return null;

    if (serviceKey) {
      const match = accounts.find(a => (a.service || '').toLowerCase() === serviceKey.toLowerCase());
      if (match) return match.id;
    }

    const safeIdx = Math.min(fallbackIndex, accounts.length - 1);
    return accounts[safeIdx]?.id || accounts[0]?.id || null;
  }

  function showToast(message, duration = 3000) {
    const el = document.getElementById('capsule-toast') || document.getElementById('pipe-toast');
    if (!el) {
      console.log('[Pipeline]', message);
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(el._pipeToastTimer);
    el._pipeToastTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, duration);
  }

  // =========================================================================
  // 4. Webview Injection & Completion Detection Engine
  // =========================================================================

  /**
   * Script injected into guest webview to insert text and submit prompt.
   */
  function buildGuestSubmitScript(text, autoSubmit) {
    const encoded = JSON.stringify(text);
    const submit = autoSubmit ? 'true' : 'false';

    return `
(function() {
  const text = ${encoded};
  const autoSubmit = ${submit};

  function fireEnter(el) {
    ['keydown', 'keypress', 'keyup'].forEach(type => {
      el.dispatchEvent(new KeyboardEvent(type, {
        key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
        bubbles: true, cancelable: true
      }));
    });
  }

  function fireInputEvents(el) {
    try {
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    } catch (_) {}
  }

  function tryClickSendButton() {
    const sendSelectors = [
      'button[aria-label*="Send" i]',
      'button[data-testid*="send" i]',
      'button[aria-label*="Submit" i]',
      'button[title*="Send" i]',
      'button.send-button',
      '#send-button',
      'button[data-testid="fruitjuice-send-button"]',
      'button[aria-label*="Prompt" i]'
    ];
    for (const sel of sendSelectors) {
      const btn = document.querySelector(sel);
      if (btn && !btn.disabled && (btn.offsetParent !== null || btn.offsetWidth > 0)) {
        btn.click();
        return true;
      }
    }
    return false;
  }

  // 1. Contenteditable inputs (Claude ProseMirror, ChatGPT prompt-textarea, Gemini rich-textarea, Lexical)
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

      if (autoSubmit) {
        setTimeout(() => {
          const clicked = tryClickSendButton();
          if (!clicked) fireEnter(el);
        }, 120);
      }
      return { success: true, target: 'contenteditable', selector: sel };
    }
  }

  // 2. Candidate Textareas (DeepSeek #chat-input, Mistral, Perplexity, etc.)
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

    if (autoSubmit) {
      setTimeout(() => {
        const clicked = tryClickSendButton();
        if (!clicked) fireEnter(textarea);
      }, 120);
    }
    return { success: true, target: 'textarea' };
  }

  return { success: false, reason: 'no_input_element_found' };
})();
`;
  }

  /**
   * Script to check generation status and extract latest assistant response text.
   */
  function buildGuestInspectionScript() {
    return `
(function() {
  // 1. Check for active Stop / Cancel / Pause button (streaming indicator)
  const stopButtons = Array.from(document.querySelectorAll(
    'button[aria-label*="Stop" i], button[data-testid*="stop" i], button[title*="Stop" i], ' +
    'button[aria-label*="Cancel" i], .stop-generating-button, [aria-label*="Pause" i]'
  )).filter(b => b.offsetParent !== null || b.offsetWidth > 0);

  const hasStopBtn = stopButtons.length > 0;
  const hasStreamingClass = !!document.querySelector('.result-streaming, .streaming, [data-is-streaming="true"], .typing-indicator');
  const isGenerating = hasStopBtn || hasStreamingClass;

  // 2. Locate assistant responses in DOM
  const assistantSelectors = [
    '[data-message-author-role="assistant"]',
    '.font-claude-message',
    'model-response',
    '.chat-message-assistant',
    '.markdown.prose',
    '[data-testid*="assistant"]',
    '.ds-markdown'
  ];

  let nodes = Array.from(document.querySelectorAll(assistantSelectors.join(',')))
    .filter(n => (n.innerText || '').trim().length > 0);

  let lastText = '';
  if (nodes.length > 0) {
    lastText = (nodes[nodes.length - 1].innerText || '').trim();
  } else {
    // Fallback: search outermost articles or content sections
    const articles = Array.from(document.querySelectorAll('article, main section, div[role="presentation"]'));
    for (let i = articles.length - 1; i >= 0; i--) {
      const t = (articles[i].innerText || '').trim();
      if (t.length > 40) {
        lastText = t;
        break;
      }
    }
    if (!lastText && document.body) {
      lastText = (document.body.innerText || '').slice(-3000).trim();
    }
  }

  return {
    isGenerating: isGenerating,
    text: lastText,
    charCount: lastText.length
  };
})();
`;
  }

  // =========================================================================
  // 5. Template Interpolation Engine
  // =========================================================================

  /**
   * Replaces placeholders like {{INPUT}}, {{PREVIOUS_OUTPUT}}, {{STEP_1_OUTPUT}}
   */
  function interpolateTemplate(template, globalInput, stepResults) {
    let result = template || '';

    // 1. Global Input
    result = result.replace(/{{\s*INPUT\s*}}/gi, globalInput || '');
    result = result.replace(/{{\s*TOPIC\s*}}/gi, globalInput || '');

    // 2. Previous Output (immediately preceding step)
    const prevResult = stepResults.length > 0 ? stepResults[stepResults.length - 1] : null;
    const prevOutput = prevResult ? prevResult.output : '';
    result = result.replace(/{{\s*PREVIOUS_OUTPUT\s*}}/gi, prevOutput);

    // 3. Specific Step Outputs: {{STEP_1_OUTPUT}}, {{STEP_2_OUTPUT}}, etc.
    stepResults.forEach((res, idx) => {
      const stepNum = idx + 1;
      const re = new RegExp(`{{\\s*STEP_${stepNum}_OUTPUT\\s*}}`, 'gi');
      result = result.replace(re, res.output || '');
    });

    // 4. Combined outputs: {{ALL_PREVIOUS_OUTPUTS}}
    if (/{{\s*ALL_PREVIOUS_OUTPUTS\s*}}/i.test(result)) {
      const combined = stepResults.map((r, i) => `### Step ${i + 1} (${r.stepName || 'Output'}):\n${r.output}`).join('\n\n---\n\n');
      result = result.replace(/{{\s*ALL_PREVIOUS_OUTPUTS\s*}}/gi, combined);
    }

    return result;
  }

  // =========================================================================
  // 6. Pipeline Execution Engine
  // =========================================================================

  async function executePipeline(pipelineConfig) {
    if (!pipelineConfig || !Array.isArray(pipelineConfig.steps) || pipelineConfig.steps.length === 0) {
      alert('Please configure at least one step in the pipeline.');
      return;
    }

    // Initialize Execution State
    executionState.status = 'running';
    executionState.pipeline = JSON.parse(JSON.stringify(pipelineConfig));
    executionState.stepResults = [];
    executionState.currentStepIndex = 0;
    executionState.startTime = Date.now();
    executionState.isManualAdvancing = false;

    // Switch Modal UI to Runner tab
    switchModalTab('runner');
    renderRunnerView();
    startMasterTimer();

    // Run steps sequentially
    try {
      while (executionState.currentStepIndex < executionState.pipeline.steps.length) {
        if (executionState.status === 'cancelled') break;

        // Check if paused
        while (executionState.status === 'paused') {
          await new Promise(resolve => setTimeout(resolve, 300));
          if (executionState.status === 'cancelled') break;
        }
        if (executionState.status === 'cancelled') break;

        const stepIdx = executionState.currentStepIndex;
        const step = executionState.pipeline.steps[stepIdx];

        await executeStep(step, stepIdx);

        if (executionState.status === 'cancelled' || executionState.status === 'error') {
          break;
        }

        executionState.currentStepIndex++;
      }

      if (executionState.status !== 'cancelled' && executionState.status !== 'error') {
        executionState.status = 'completed';
        showToast('✓ AI Pipeline completed successfully!');
      }
    } catch (err) {
      console.error('[AIPipeline] Pipeline execution error:', err);
      executionState.status = 'error';
      showToast(`❌ Pipeline error: ${err.message}`);
    } finally {
      stopMasterTimer();
      renderRunnerView();
      populateResultsHub();
    }
  }

  async function executeStep(step, stepIndex) {
    const totalSteps = executionState.pipeline.steps.length;
    const globalInput = executionState.pipeline.globalInput || '';

    // Interpolate prompt
    const promptToSend = interpolateTemplate(step.promptTemplate, globalInput, executionState.stepResults);

    // Resolve Account ID
    let accountId = step.accountId;
    if (!accountId) {
      accountId = findBestAccountForService(step.preferredService, stepIndex);
    }

    const accounts = getAccounts();
    const targetAccount = accounts.find(a => a.id === accountId) || accounts[0];
    const services = getServices();
    const svc = services[targetAccount?.service] || services.custom || { label: 'AI', color: '#6e6bff' };

    // Record Step Execution Start
    const currentResult = {
      stepId: step.id,
      stepIndex: stepIndex,
      stepName: step.name || `Step ${stepIndex + 1}`,
      accountId: targetAccount ? targetAccount.id : null,
      accountLabel: targetAccount ? targetAccount.label : 'Active Session',
      serviceLabel: svc.label,
      serviceColor: svc.color || '#6e6bff',
      injectedPrompt: promptToSend,
      output: '',
      status: 'running',
      startTime: Date.now(),
      endTime: null,
      durationMs: 0
    };

    executionState.stepStartTime = Date.now();
    renderRunnerView(currentResult, `Switching to ${targetAccount?.label || 'Tab'}...`);

    // 1. Switch to Target Tab
    if (targetAccount?.id) {
      switchToAccount(targetAccount.id);
      await new Promise(r => setTimeout(r, 650)); // Allow tab rendering & focus
    }

    const wv = targetAccount ? getWebviewForAccount(targetAccount.id) : null;
    if (!wv) {
      throw new Error(`Webview for session "${targetAccount?.label || step.name}" is not loaded.`);
    }

    // 2. Measure baseline state before injection
    let baselineInspection = null;
    try {
      baselineInspection = await wv.executeJavaScript(buildGuestInspectionScript()).catch(() => null);
    } catch (_) {}
    const baselineLength = baselineInspection ? baselineInspection.charCount : 0;
    const baselineText = baselineInspection ? baselineInspection.text : '';

    renderRunnerView(currentResult, `Injecting prompt into ${svc.label}...`);

    // 3. Inject Prompt & Auto Submit
    const autoSubmit = step.autoSubmit !== false;
    await wv.executeJavaScript(buildGuestSubmitScript(promptToSend, autoSubmit)).catch(e => {
      console.warn('[AIPipeline] Injection warning:', e);
    });

    // 4. Wait for response generation & completion
    renderRunnerView(currentResult, `Waiting for ${svc.label} response...`);

    const timeoutSec = step.timeoutSeconds || 90;
    const maxWaitMs = timeoutSec * 1000;
    const pollIntervalMs = 750;

    let elapsed = 0;
    let hasStartedGenerating = false;
    let lastObservedText = '';
    let stableChecksCount = 0;
    let manualCompleted = false;

    // Set up manual advance promise hook
    const manualPromise = new Promise(resolve => {
      executionState.manualAdvanceTrigger = () => {
        manualCompleted = true;
        resolve();
      };
    });

    const completionPromise = new Promise((resolve) => {
      executionState.pollInterval = setInterval(async () => {
        if (executionState.status === 'paused') return;
        if (executionState.status === 'cancelled') {
          clearInterval(executionState.pollInterval);
          resolve();
          return;
        }

        elapsed += pollIntervalMs;

        let inspection = null;
        try {
          inspection = await wv.executeJavaScript(buildGuestInspectionScript()).catch(() => null);
        } catch (_) {}

        if (inspection) {
          const currentText = inspection.text || '';
          const isGenerating = inspection.isGenerating;

          // Detect when response has started streaming/growing
          if (!hasStartedGenerating) {
            if (isGenerating || currentText !== baselineText || inspection.charCount > baselineLength + 20) {
              hasStartedGenerating = true;
            }
          }

          // Update live preview in Runner UI
          if (currentText && currentText !== baselineText) {
            currentResult.output = currentText;
            renderLiveRunnerPreview(currentText);
          }

          if (hasStartedGenerating) {
            // Check for text stability
            if (currentText === lastObservedText && currentText.length > 30) {
              stableChecksCount++;
            } else {
              stableChecksCount = 0;
            }
            lastObservedText = currentText;

            // Stable condition: Stop button is gone AND text hasn't changed for >= 3 intervals (~2.2s)
            if (!isGenerating && stableChecksCount >= 3) {
              clearInterval(executionState.pollInterval);
              resolve();
              return;
            }
          }
        }

        // Timeout fallback
        if (elapsed >= maxWaitMs) {
          clearInterval(executionState.pollInterval);
          resolve();
        }
      }, pollIntervalMs);
    });

    // Wait for either automatic completion, manual user advance, or timeout
    await Promise.race([completionPromise, manualPromise]);

    if (executionState.pollInterval) {
      clearInterval(executionState.pollInterval);
      executionState.pollInterval = null;
    }

    // 5. Final output snapshot
    let finalInspection = null;
    try {
      finalInspection = await wv.executeJavaScript(buildGuestInspectionScript()).catch(() => null);
    } catch (_) {}

    if (finalInspection && finalInspection.text && finalInspection.text !== baselineText) {
      currentResult.output = finalInspection.text;
    } else if (!currentResult.output) {
      currentResult.output = lastObservedText || '(No distinct text captured from session)';
    }

    currentResult.endTime = Date.now();
    currentResult.durationMs = currentResult.endTime - currentResult.startTime;
    currentResult.status = 'completed';

    executionState.stepResults.push(currentResult);
  }

  function pausePipeline() {
    if (executionState.status === 'running') {
      executionState.status = 'paused';
      renderRunnerView();
      showToast('❚❚ Pipeline execution paused');
    }
  }

  function resumePipeline() {
    if (executionState.status === 'paused') {
      executionState.status = 'running';
      renderRunnerView();
      showToast('▶ Resuming pipeline execution');
    }
  }

  function cancelPipeline() {
    if (executionState.status === 'running' || executionState.status === 'paused') {
      executionState.status = 'cancelled';
      if (executionState.pollInterval) {
        clearInterval(executionState.pollInterval);
        executionState.pollInterval = null;
      }
      stopMasterTimer();
      renderRunnerView();
      populateResultsHub();
      showToast('✕ Pipeline execution cancelled');
    }
  }

  function acceptCurrentStepManually() {
    if (typeof executionState.manualAdvanceTrigger === 'function') {
      showToast('⚡ Advancing to next step...');
      executionState.manualAdvanceTrigger();
    }
  }

  // =========================================================================
  // 7. Timer & Progress Indicators
  // =========================================================================

  function startMasterTimer() {
    stopMasterTimer();
    executionState.timerInterval = setInterval(() => {
      updateRunnerTimers();
    }, 500);
  }

  function stopMasterTimer() {
    if (executionState.timerInterval) {
      clearInterval(executionState.timerInterval);
      executionState.timerInterval = null;
    }
  }

  function formatDuration(ms) {
    if (!ms || ms < 0) return '0s';
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  function updateRunnerTimers() {
    const elapsedEl = document.getElementById('pipe-runner-elapsed');
    if (elapsedEl && executionState.startTime) {
      const elapsed = Date.now() - executionState.startTime;
      elapsedEl.textContent = formatDuration(elapsed);
    }
  }

  // =========================================================================
  // 8. Markdown Export & Report Generator
  // =========================================================================

  function generatePipelineReportMarkdown() {
    const pipe = executionState.pipeline || currentPipeline;
    const results = executionState.stepResults || [];
    const title = pipe?.name || 'Multi-Model AI Pipeline Report';
    const totalDuration = results.reduce((acc, r) => acc + (r.durationMs || 0), 0);

    let md = `# ${title}\n\n`;
    md += `_Executed via MultiAI Hub Orchestration Engine on ${new Date().toLocaleString()}_\n\n`;
    md += `- **Total Duration:** ${formatDuration(totalDuration)}\n`;
    md += `- **Steps Completed:** ${results.length} of ${pipe?.steps?.length || results.length}\n`;
    md += `- **Status:** ${executionState.status.toUpperCase()}\n\n`;

    if (pipe?.globalInput) {
      md += `## Initial Objective / Problem Statement\n\n`;
      md += `> ${pipe.globalInput.split('\n').join('\n> ')}\n\n`;
    }

    // Step-by-step breakdown
    md += `## Execution Timeline & Outputs\n\n`;

    results.forEach((res, i) => {
      md += `### Step ${i + 1}: ${res.stepName} (${res.serviceLabel})\n\n`;
      md += `- **Session:** \`${res.accountLabel}\`\n`;
      md += `- **Duration:** ${formatDuration(res.durationMs)}\n\n`;

      md += `<details>\n<summary><strong>View Injected Prompt</strong></summary>\n\n`;
      md += `\`\`\`text\n${res.injectedPrompt}\n\`\`\`\n\n`;
      md += `</details>\n\n`;

      md += `#### Output Response:\n\n${res.output}\n\n---\n\n`;
    });

    return md;
  }

  async function exportReportMarkdown() {
    const md = generatePipelineReportMarkdown();
    const suggested = `ai-pipeline-report-${new Date().toISOString().slice(0, 10)}.md`;

    try {
      if (window.hub && typeof window.hub.exportChatMarkdown === 'function') {
        const res = await window.hub.exportChatMarkdown(md, suggested);
        if (res && res.ok) {
          showToast(`✓ Report exported to: ${res.filePath}`);
          return;
        }
      }
    } catch (_) {}

    // Fallback: Clipboard copy & browser download
    try {
      await navigator.clipboard.writeText(md);
      showToast('📋 Copied full Markdown report to clipboard!');
    } catch (_) {}

    // Trigger blob download
    try {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = suggested;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (_) {}
  }

  // =========================================================================
  // 9. DOM Construction & Modal Rendering
  // =========================================================================

  function ensureModalInDOM() {
    if (document.getElementById('ai-pipeline-backdrop')) return;

    const backdrop = document.createElement('div');
    backdrop.id = 'ai-pipeline-backdrop';
    backdrop.className = 'hidden';

    backdrop.innerHTML = `
      <div id="ai-pipeline-modal">
        <!-- Header -->
        <div class="pipe-header">
          <div class="pipe-title-group">
            <div class="pipe-header-icon">🔗</div>
            <div>
              <div class="pipe-header-title">
                Multi-Model AI Pipeline Engine
                <span class="pipe-header-badge">Orchestrator</span>
              </div>
              <div class="pipe-header-subtitle">Chain autonomous multi-agent reasoning across Claude, Gemini, ChatGPT & DeepSeek</div>
            </div>
          </div>

          <div class="pipe-header-right">
            <nav class="pipe-nav-tabs">
              <button class="pipe-nav-tab active" data-tab="builder">🔨 Builder</button>
              <button class="pipe-nav-tab" data-tab="runner">
                ⚡ Runner <span id="pipe-nav-runner-badge" class="tab-badge hidden"></span>
              </button>
              <button class="pipe-nav-tab" data-tab="results">📊 Results Hub</button>
              <button class="pipe-nav-tab" data-tab="presets">📚 Presets</button>
            </nav>
            <button id="pipe-close-btn" class="pipe-close-btn" title="Close (Esc)">✕</button>
          </div>
        </div>

        <!-- Stepper Progression Ribbon -->
        <div class="pipe-stepper-wrap">
          <div id="pipe-stepper" class="pipe-stepper">
            <!-- Dynamically populated step nodes -->
          </div>
        </div>

        <!-- Body Panels -->
        <div class="pipe-body">
          <!-- 1. Builder Panel -->
          <div id="pipe-panel-builder" class="pipe-panel">
            <div class="pipe-builder-header">
              <div class="pipe-builder-preset-bar">
                <span class="pipe-label-sm">Quick Preset:</span>
                <select id="pipe-preset-quick-select" class="pipe-preset-select">
                  <option value="">-- Load a Workflow Template --</option>
                  ${PIPELINE_PRESETS.map(p => `<option value="${p.id}">${p.icon} ${p.name}</option>`).join('')}
                </select>
              </div>
              <div style="display: flex; gap: 8px;">
                <button id="pipe-save-custom-btn" class="pipe-btn-secondary" title="Save configuration as a reusable pipeline">💾 Save Pipeline</button>
                <button id="pipe-reset-builder-btn" class="pipe-btn-secondary" title="Reset all steps to empty">↺ Reset</button>
              </div>
            </div>

            <!-- Global Input Card -->
            <div class="pipe-global-input-card">
              <div class="pipe-card-title-row">
                <span class="pipe-card-title">🎯 Global Problem / Input Topic</span>
                <span class="pipe-card-hint">Referenced via <code>{{INPUT}}</code> in any step</span>
              </div>
              <textarea id="pipe-global-input" class="pipe-global-textarea" placeholder="Type your core problem, codebase question, or prompt brief here..."></textarea>
            </div>

            <!-- Steps List -->
            <div id="pipe-steps-container" class="pipe-steps-container">
              <!-- Dynamically populated step cards -->
            </div>

            <button id="pipe-add-step-btn" class="pipe-add-step-btn">
              <span>+</span> Add Another Chained Step
            </button>
          </div>

          <!-- 2. Runner Panel -->
          <div id="pipe-panel-runner" class="pipe-panel hidden">
            <div class="pipe-runner-meta">
              <div style="display: flex; align-items: center; gap: 10px;">
                <span id="pipe-runner-status-chip" class="pipe-status-chip">Idle</span>
                <span id="pipe-runner-current-hint" style="font-size: 12.5px; color: #cbd5e1;">Ready to launch</span>
              </div>
              <div style="display: flex; align-items: center; gap: 14px;">
                <span class="pipe-timer-text">Elapsed: <strong id="pipe-runner-elapsed">0s</strong></span>
              </div>
            </div>

            <div class="pipe-progress-wrap">
              <div class="pipe-progress-track">
                <div id="pipe-runner-progress-bar" class="pipe-progress-bar"></div>
              </div>
              <div class="pipe-progress-meta">
                <span id="pipe-runner-step-counter">Step 0 of 0</span>
                <span id="pipe-runner-progress-pct">0%</span>
              </div>
            </div>

            <!-- Active Step Card -->
            <div class="pipe-runner-active-card">
              <div class="pipe-runner-card-top">
                <div style="display: flex; align-items: center; gap: 10px;">
                  <span id="pipe-runner-active-model" class="pipe-active-model-badge">
                    <span class="model-dot" style="background:#6e6bff;"></span> Ready
                  </span>
                  <span id="pipe-runner-active-step-title" style="font-size: 13px; font-weight: 600; color: #f1f5f9;">No step running</span>
                </div>
                <button id="pipe-runner-accept-btn" class="pipe-btn-secondary" style="font-size: 11.5px; padding: 4px 10px; color: #93c5fd;" title="Immediately accept current output and advance">
                  ⚡ Accept &amp; Continue
                </button>
              </div>

              <!-- Live Stream Terminal Box -->
              <div class="pipe-card-title-row" style="margin-top: 10px;">
                <span class="pipe-card-title" style="font-size: 12px; color: #94a3b8;">Live Stream &amp; Extracted Response:</span>
              </div>
              <div id="pipe-live-preview" class="pipe-live-preview-box">
                <span class="pipe-preview-placeholder">Live model responses and stream updates will appear here...</span>
              </div>
            </div>

            <!-- Runner Controls -->
            <div class="pipe-runner-controls">
              <div class="pipe-runner-controls-left">
                <button id="pipe-ctrl-pause-btn" class="pipe-btn-secondary">❚❚ Pause</button>
                <button id="pipe-ctrl-resume-btn" class="pipe-btn-secondary hidden">▶ Resume</button>
                <button id="pipe-ctrl-cancel-btn" class="pipe-btn-danger">✕ Cancel Execution</button>
              </div>
              <div class="pipe-runner-controls-right">
                <button id="pipe-ctrl-view-results-btn" class="pipe-btn-secondary">View Results Hub ➔</button>
              </div>
            </div>
          </div>

          <!-- 3. Results Hub Panel -->
          <div id="pipe-panel-results" class="pipe-panel hidden">
            <div class="pipe-results-header">
              <div class="pipe-results-summary-info">
                <div id="pipe-results-title" class="pipe-results-title">Pipeline Results Timeline</div>
                <div id="pipe-results-meta" class="pipe-results-meta">
                  <span>Completed: 0 steps</span>
                  <span>Duration: 0s</span>
                </div>
              </div>
              <div style="display: flex; gap: 8px;">
                <button id="pipe-export-md-btn" class="pipe-btn-primary">📥 Export Markdown</button>
                <button id="pipe-copy-report-btn" class="pipe-btn-secondary">📋 Copy Report</button>
              </div>
            </div>

            <!-- Dropdown to inject final result into any tab -->
            <div style="display: flex; align-items: center; gap: 10px; background: #191b24; padding: 10px 14px; border-radius: 8px; margin-bottom: 16px; border: 1px solid rgba(255,255,255,0.06);">
              <span style="font-size: 12px; color: #94a3b8;">Send Final Output to Tab:</span>
              <select id="pipe-handoff-target-select" class="pipe-tab-select" style="max-width: 250px;"></select>
              <button id="pipe-handoff-go-btn" class="pipe-btn-secondary" style="padding: 5px 12px; font-size: 12px;">⚡ Handoff</button>
            </div>

            <!-- Steps Results List -->
            <div id="pipe-results-list">
              <!-- Dynamically populated step result cards -->
            </div>
          </div>

          <!-- 4. Presets Panel -->
          <div id="pipe-panel-presets" class="pipe-panel hidden">
            <div style="margin-bottom: 16px;">
              <h3 style="margin: 0 0 6px 0; font-size: 15px; color: #f1f5f9;">Built-In Multi-Agent Workflow Templates</h3>
              <p style="margin: 0; font-size: 12px; color: #94a3b8;">Select a pre-configured pipeline to orchestrate multi-model reasoning with 1 click.</p>
            </div>

            <div class="pipe-presets-grid">
              ${PIPELINE_PRESETS.map(p => `
                <div class="pipe-preset-card" data-preset-id="${p.id}">
                  <div class="pipe-preset-top">
                    <span class="pipe-preset-icon">${p.icon}</span>
                    <span class="pipe-preset-name">${p.name}</span>
                  </div>
                  <div class="pipe-preset-desc">${p.description}</div>
                  <div class="pipe-preset-flow">
                    <span class="pipe-preset-flow-step">${p.flowText}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="pipe-footer">
          <div class="pipe-footer-left">
            <span id="pipe-footer-info">MultiAI Hub Pipeline Engine</span>
          </div>
          <div class="pipe-footer-right">
            <button id="pipe-footer-cancel-btn" class="pipe-btn-secondary">Close</button>
            <button id="pipe-footer-start-btn" class="pipe-btn-primary">▶ Start Pipeline</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    attachModalEvents();
  }

  // =========================================================================
  // 10. Modal Event Handlers & View Synchronization
  // =========================================================================

  function attachModalEvents() {
    const backdrop = document.getElementById('ai-pipeline-backdrop');
    const closeBtn = document.getElementById('pipe-close-btn');
    const footerCancel = document.getElementById('pipe-footer-cancel-btn');
    const footerStart = document.getElementById('pipe-footer-start-btn');
    const addStepBtn = document.getElementById('pipe-add-step-btn');
    const presetSelect = document.getElementById('pipe-preset-quick-select');
    const saveCustomBtn = document.getElementById('pipe-save-custom-btn');
    const resetBuilderBtn = document.getElementById('pipe-reset-builder-btn');

    // Tab buttons
    document.querySelectorAll('.pipe-nav-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        switchModalTab(tab);
      });
    });

    if (closeBtn) closeBtn.addEventListener('click', closePipelineModal);
    if (footerCancel) footerCancel.addEventListener('click', closePipelineModal);

    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closePipelineModal();
      });
    }

    if (footerStart) {
      footerStart.addEventListener('click', () => {
        syncCurrentPipelineFromBuilder();
        executePipeline(currentPipeline);
      });
    }

    if (addStepBtn) {
      addStepBtn.addEventListener('click', () => {
        syncCurrentPipelineFromBuilder();
        const accounts = getAccounts();
        const nextIdx = currentPipeline.steps.length;
        const fallbackAcc = accounts[nextIdx % accounts.length];

        currentPipeline.steps.push({
          id: 'step_' + uid(),
          name: `Step ${nextIdx + 1}`,
          accountId: fallbackAcc ? fallbackAcc.id : null,
          promptTemplate: `Review and transform the previous output:\n\n### Previous Step Output:\n{{PREVIOUS_OUTPUT}}\n\n### Next Directive:\nProvide recommendations and optimizations.`,
          autoSubmit: true,
          timeoutSeconds: 90
        });

        renderBuilderStepCards();
        renderStepper();
      });
    }

    if (presetSelect) {
      presetSelect.addEventListener('change', () => {
        const presetId = presetSelect.value;
        if (presetId) loadPresetIntoBuilder(presetId);
      });
    }

    if (resetBuilderBtn) {
      resetBuilderBtn.addEventListener('click', () => {
        if (confirm('Reset pipeline steps?')) {
          loadPresetIntoBuilder('preset-ideate-implement');
        }
      });
    }

    if (saveCustomBtn) {
      saveCustomBtn.addEventListener('click', () => {
        syncCurrentPipelineFromBuilder();
        const name = prompt('Enter a name for this custom pipeline:', currentPipeline.name || 'My Custom Pipeline');
        if (name) {
          currentPipeline.name = name;
          currentPipeline.id = 'custom_' + uid();
          customPipelines.unshift(JSON.parse(JSON.stringify(currentPipeline)));
          saveCustomPipelines();
          showToast(`✓ Saved custom pipeline "${name}"!`);
        }
      });
    }

    // Runner Controls
    const pauseBtn = document.getElementById('pipe-ctrl-pause-btn');
    const resumeBtn = document.getElementById('pipe-ctrl-resume-btn');
    const cancelBtn = document.getElementById('pipe-ctrl-cancel-btn');
    const acceptBtn = document.getElementById('pipe-runner-accept-btn');
    const viewResultsBtn = document.getElementById('pipe-ctrl-view-results-btn');

    if (pauseBtn) pauseBtn.addEventListener('click', pausePipeline);
    if (resumeBtn) resumeBtn.addEventListener('click', resumePipeline);
    if (cancelBtn) cancelBtn.addEventListener('click', cancelPipeline);
    if (acceptBtn) acceptBtn.addEventListener('click', acceptCurrentStepManually);
    if (viewResultsBtn) viewResultsBtn.addEventListener('click', () => switchModalTab('results'));

    // Results Controls
    const exportMdBtn = document.getElementById('pipe-export-md-btn');
    const copyReportBtn = document.getElementById('pipe-copy-report-btn');
    const handoffBtn = document.getElementById('pipe-handoff-go-btn');

    if (exportMdBtn) exportMdBtn.addEventListener('click', exportReportMarkdown);
    if (copyReportBtn) copyReportBtn.addEventListener('click', () => {
      const md = generatePipelineReportMarkdown();
      navigator.clipboard.writeText(md);
      showToast('📋 Copied full Markdown report to clipboard!');
    });

    if (handoffBtn) {
      handoffBtn.addEventListener('click', async () => {
        const targetSel = document.getElementById('pipe-handoff-target-select');
        const targetId = targetSel ? targetSel.value : null;
        if (!targetId) {
          alert('Select a destination tab to hand off the pipeline output.');
          return;
        }

        const results = executionState.stepResults;
        const lastOutput = results.length > 0 ? results[results.length - 1].output : '';
        if (!lastOutput) {
          alert('No pipeline output available to hand off.');
          return;
        }

        const handoffText = `### Multi-Model Pipeline Result Handoff\n\n${lastOutput}`;
        switchToAccount(targetId);
        const wv = getWebviewForAccount(targetId);
        if (wv) {
          setTimeout(async () => {
            await wv.executeJavaScript(buildGuestSubmitScript(handoffText, false)).catch(() => null);
            showToast('✓ Handed off pipeline result to tab!');
            closePipelineModal();
          }, 300);
        }
      });
    }

    // Preset cards delegation
    const presetsGrid = document.querySelector('.pipe-presets-grid');
    if (presetsGrid) {
      presetsGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.pipe-preset-card');
        if (card && card.dataset.presetId) {
          loadPresetIntoBuilder(card.dataset.presetId);
          switchModalTab('builder');
        }
      });
    }
  }

  function switchModalTab(tabName) {
    document.querySelectorAll('.pipe-nav-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    const panels = ['builder', 'runner', 'results', 'presets'];
    panels.forEach(p => {
      const el = document.getElementById(`pipe-panel-${p}`);
      if (el) el.classList.toggle('hidden', p !== tabName);
    });

    // Update footer actions
    const footerStart = document.getElementById('pipe-footer-start-btn');
    if (footerStart) {
      if (tabName === 'builder') {
        footerStart.classList.remove('hidden');
        footerStart.textContent = '▶ Start Pipeline';
      } else if (tabName === 'results') {
        footerStart.classList.remove('hidden');
        footerStart.textContent = '🔄 Re-run Pipeline';
      } else {
        footerStart.classList.add('hidden');
      }
    }

    if (tabName === 'results') {
      populateResultsHub();
    }
  }

  // =========================================================================
  // 11. Builder Rendering & Reordering
  // =========================================================================

  function loadPresetIntoBuilder(presetId) {
    const preset = PIPELINE_PRESETS.find(p => p.id === presetId) || PIPELINE_PRESETS[0];
    const clone = JSON.parse(JSON.stringify(preset));

    const accounts = getAccounts();

    // Map steps to best available open accounts
    clone.steps.forEach((step, idx) => {
      step.accountId = findBestAccountForService(step.preferredService, idx);
    });

    currentPipeline = clone;
    currentPipeline.globalInput = preset.recommendedInput || '';

    const globalInputEl = document.getElementById('pipe-global-input');
    if (globalInputEl) globalInputEl.value = currentPipeline.globalInput;

    const presetSelect = document.getElementById('pipe-preset-quick-select');
    if (presetSelect) presetSelect.value = presetId;

    renderBuilderStepCards();
    renderStepper();
    showToast(`✓ Loaded preset "${preset.name}"`);
  }

  function syncCurrentPipelineFromBuilder() {
    if (!currentPipeline) {
      currentPipeline = { id: 'pipe_' + uid(), name: 'Custom Pipeline', steps: [] };
    }

    const globalInputEl = document.getElementById('pipe-global-input');
    if (globalInputEl) {
      currentPipeline.globalInput = globalInputEl.value;
    }

    // Read step cards
    const stepCards = document.querySelectorAll('.pipe-step-card');
    const newSteps = [];

    stepCards.forEach((card, idx) => {
      const stepId = card.dataset.stepId;
      const nameInput = card.querySelector('.pipe-step-name-input');
      const tabSelect = card.querySelector('.pipe-tab-select');
      const textarea = card.querySelector('.pipe-prompt-textarea');
      const autoSubmitCb = card.querySelector('.pipe-step-autosubmit-cb');
      const timeoutInput = card.querySelector('.pipe-step-timeout-input');

      newSteps.push({
        id: stepId || 'step_' + uid(),
        name: nameInput ? nameInput.value : `Step ${idx + 1}`,
        accountId: tabSelect ? tabSelect.value : null,
        promptTemplate: textarea ? textarea.value : '',
        autoSubmit: autoSubmitCb ? autoSubmitCb.checked : true,
        timeoutSeconds: timeoutInput ? (parseInt(timeoutInput.value, 10) || 90) : 90
      });
    });

    currentPipeline.steps = newSteps;
  }

  function renderBuilderStepCards() {
    const container = document.getElementById('pipe-steps-container');
    if (!container || !currentPipeline) return;

    container.innerHTML = '';
    const accounts = getAccounts();
    const services = getServices();

    currentPipeline.steps.forEach((step, idx) => {
      const card = document.createElement('div');
      card.className = 'pipe-step-card';
      card.dataset.stepId = step.id;
      card.dataset.index = idx;
      card.draggable = true;

      // Card Header
      const header = document.createElement('div');
      header.className = 'pipe-step-header';

      const headerLeft = document.createElement('div');
      headerLeft.className = 'pipe-step-header-left';

      const dragHandle = document.createElement('span');
      dragHandle.className = 'pipe-drag-handle';
      dragHandle.textContent = '⋮⋮';
      dragHandle.title = 'Drag to reorder step';

      const indexBadge = document.createElement('span');
      indexBadge.className = 'pipe-step-index-badge';
      indexBadge.textContent = `Step ${idx + 1}`;

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'pipe-step-name-input';
      nameInput.value = step.name || `Step ${idx + 1}`;

      headerLeft.appendChild(dragHandle);
      headerLeft.appendChild(indexBadge);
      headerLeft.appendChild(nameInput);

      // Card Header Right (Tab Selector & Actions)
      const headerRight = document.createElement('div');
      headerRight.className = 'pipe-step-header-right';

      const tabSelect = document.createElement('select');
      tabSelect.className = 'pipe-tab-select';

      accounts.forEach(acc => {
        const opt = document.createElement('option');
        opt.value = acc.id;
        const s = services[acc.service] || services.custom || { label: acc.service || 'AI' };
        opt.textContent = `${acc.label} (${s.label})`;
        if (acc.id === step.accountId) opt.selected = true;
        tabSelect.appendChild(opt);
      });

      // Move Up / Move Down buttons
      const upBtn = document.createElement('button');
      upBtn.className = 'pipe-step-btn-icon';
      upBtn.innerHTML = '▲';
      upBtn.title = 'Move step up';
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => moveStep(idx, idx - 1));

      const downBtn = document.createElement('button');
      downBtn.className = 'pipe-step-btn-icon';
      downBtn.innerHTML = '▼';
      downBtn.title = 'Move step down';
      downBtn.disabled = idx === currentPipeline.steps.length - 1;
      downBtn.addEventListener('click', () => moveStep(idx, idx + 1));

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'pipe-step-btn-icon danger';
      deleteBtn.innerHTML = '✕';
      deleteBtn.title = 'Delete step';
      deleteBtn.addEventListener('click', () => {
        if (currentPipeline.steps.length <= 1) {
          alert('The pipeline must have at least one step.');
          return;
        }
        syncCurrentPipelineFromBuilder();
        currentPipeline.steps.splice(idx, 1);
        renderBuilderStepCards();
        renderStepper();
      });

      headerRight.appendChild(tabSelect);
      headerRight.appendChild(upBtn);
      headerRight.appendChild(downBtn);
      headerRight.appendChild(deleteBtn);

      header.appendChild(headerLeft);
      header.appendChild(headerRight);
      card.appendChild(header);

      // Prompt Textarea Wrap
      const promptWrap = document.createElement('div');
      promptWrap.className = 'pipe-prompt-wrap';

      const textarea = document.createElement('textarea');
      textarea.className = 'pipe-prompt-textarea';
      textarea.rows = 4;
      textarea.placeholder = 'Define prompt template for this step... Use {{PREVIOUS_OUTPUT}} to inject previous answer.';
      textarea.value = step.promptTemplate || '';

      // Quick Tag Pills
      const tagsRow = document.createElement('div');
      tagsRow.className = 'pipe-placeholder-tags';

      const tagLabel = document.createElement('span');
      tagLabel.className = 'pipe-tag-label';
      tagLabel.textContent = 'Insert Tag:';
      tagsRow.appendChild(tagLabel);

      const availableTags = [
        '{{INPUT}}',
        '{{PREVIOUS_OUTPUT}}',
        `{{STEP_1_OUTPUT}}`
      ];

      if (idx >= 2) {
        availableTags.push(`{{STEP_${idx}_OUTPUT}}`);
      }

      availableTags.forEach(tag => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'pipe-tag-pill';
        pill.textContent = tag;
        pill.addEventListener('click', () => {
          const start = textarea.selectionStart;
          const end = textarea.selectionEnd;
          const text = textarea.value;
          textarea.value = text.slice(0, start) + tag + text.slice(end);
          textarea.focus();
          textarea.selectionStart = textarea.selectionEnd = start + tag.length;
        });
        tagsRow.appendChild(pill);
      });

      promptWrap.appendChild(textarea);
      promptWrap.appendChild(tagsRow);
      card.appendChild(promptWrap);

      // Sub-Row (Auto submit & Timeout)
      const subRow = document.createElement('div');
      subRow.className = 'pipe-step-subrow';

      const cbLabel = document.createElement('label');
      cbLabel.className = 'pipe-step-checkbox-label';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'pipe-step-autosubmit-cb';
      cb.checked = step.autoSubmit !== false;
      cbLabel.appendChild(cb);
      cbLabel.appendChild(document.createTextNode(' Auto-send prompt upon tab switch'));

      const timeoutLabel = document.createElement('label');
      timeoutLabel.className = 'pipe-step-timeout-label';
      timeoutLabel.appendChild(document.createTextNode('Timeout: '));
      const timeoutInput = document.createElement('input');
      timeoutInput.type = 'number';
      timeoutInput.className = 'pipe-step-timeout-input';
      timeoutInput.value = step.timeoutSeconds || 90;
      timeoutInput.min = 10;
      timeoutInput.max = 300;
      timeoutLabel.appendChild(timeoutInput);
      timeoutLabel.appendChild(document.createTextNode('s'));

      subRow.appendChild(cbLabel);
      subRow.appendChild(timeoutLabel);
      card.appendChild(subRow);

      // Drag and Drop Event Listeners
      card.addEventListener('dragstart', (e) => {
        card.classList.add('dragging');
        e.dataTransfer.setData('text/plain', String(idx));
      });

      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        document.querySelectorAll('.pipe-step-card').forEach(c => c.classList.remove('drag-over'));
      });

      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        card.classList.add('drag-over');
      });

      card.addEventListener('dragleave', () => {
        card.classList.remove('drag-over');
      });

      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        const fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
        const toIdx = idx;
        if (!isNaN(fromIdx) && fromIdx !== toIdx) {
          moveStep(fromIdx, toIdx);
        }
      });

      container.appendChild(card);
    });
  }

  function moveStep(fromIdx, toIdx) {
    syncCurrentPipelineFromBuilder();
    if (fromIdx < 0 || fromIdx >= currentPipeline.steps.length || toIdx < 0 || toIdx >= currentPipeline.steps.length) {
      return;
    }
    const [moved] = currentPipeline.steps.splice(fromIdx, 1);
    currentPipeline.steps.splice(toIdx, 0, moved);
    renderBuilderStepCards();
    renderStepper();
  }

  // =========================================================================
  // 12. Stepper & Runner Progress UI
  // =========================================================================

  function renderStepper() {
    const stepperEl = document.getElementById('pipe-stepper');
    if (!stepperEl) return;

    const pipeline = executionState.pipeline || currentPipeline;
    if (!pipeline || !Array.isArray(pipeline.steps)) {
      stepperEl.innerHTML = '';
      return;
    }

    const accounts = getAccounts();
    const services = getServices();
    const activeIdx = executionState.status === 'running' || executionState.status === 'paused' ? executionState.currentStepIndex : -1;

    let html = '';

    pipeline.steps.forEach((step, idx) => {
      const acc = accounts.find(a => a.id === step.accountId);
      const svc = services[acc?.service] || services.custom || { label: 'AI', color: '#6e6bff' };

      const isCompleted = idx < executionState.stepResults.length && executionState.stepResults[idx].status === 'completed';
      const isActive = idx === activeIdx;
      const isPaused = isActive && executionState.status === 'paused';

      let stateClass = '';
      let badgeContent = `${idx + 1}`;

      if (isCompleted) {
        stateClass = 'completed';
        badgeContent = '✓';
      } else if (isActive) {
        stateClass = isPaused ? 'paused active' : 'active';
      }

      html += `
        <div class="pipe-step-node ${stateClass}" data-step-idx="${idx}">
          <div class="pipe-step-num">${badgeContent}</div>
          <div class="pipe-step-details">
            <span class="pipe-step-node-title">${step.name || `Step ${idx + 1}`}</span>
            <span class="pipe-step-node-model">
              <span class="model-dot" style="background: ${svc.color};"></span>
              ${acc ? acc.label : svc.label}
            </span>
          </div>
        </div>
      `;

      if (idx < pipeline.steps.length - 1) {
        const connectorFill = isCompleted ? '100%' : '0%';
        html += `
          <div class="pipe-connector-line">
            <div class="pipe-connector-line-fill" style="width: ${connectorFill};"></div>
          </div>
        `;
      }
    });

    stepperEl.innerHTML = html;
  }

  function renderRunnerView(activeResult = null, customHint = null) {
    const statusChip = document.getElementById('pipe-runner-status-chip');
    const currentHint = document.getElementById('pipe-runner-current-hint');
    const progressBar = document.getElementById('pipe-runner-progress-bar');
    const stepCounter = document.getElementById('pipe-runner-step-counter');
    const progressPct = document.getElementById('pipe-runner-progress-pct');
    const runnerBadge = document.getElementById('pipe-nav-runner-badge');

    const pauseBtn = document.getElementById('pipe-ctrl-pause-btn');
    const resumeBtn = document.getElementById('pipe-ctrl-resume-btn');

    const totalSteps = executionState.pipeline ? executionState.pipeline.steps.length : 0;
    const currentIdx = executionState.currentStepIndex;

    renderStepper();

    if (runnerBadge) {
      runnerBadge.classList.toggle('hidden', executionState.status !== 'running');
    }

    if (pauseBtn && resumeBtn) {
      pauseBtn.classList.toggle('hidden', executionState.status === 'paused');
      resumeBtn.classList.toggle('hidden', executionState.status !== 'paused');
    }

    if (statusChip) {
      statusChip.className = `pipe-status-chip ${executionState.status}`;
      statusChip.textContent = executionState.status.toUpperCase();
    }

    // Progress Bar
    const completedCount = executionState.stepResults.filter(r => r.status === 'completed').length;
    const pct = totalSteps > 0 ? Math.min(100, Math.round((completedCount / totalSteps) * 100)) : 0;

    if (progressBar) progressBar.style.width = `${pct}%`;
    if (progressPct) progressPct.textContent = `${pct}%`;
    if (stepCounter) {
      stepCounter.textContent = totalSteps > 0
        ? `Step ${Math.min(currentIdx + 1, totalSteps)} of ${totalSteps}`
        : '0 of 0';
    }

    if (currentHint) {
      if (customHint) {
        currentHint.textContent = customHint;
      } else if (executionState.status === 'running') {
        currentHint.textContent = `Running Step ${currentIdx + 1} of ${totalSteps}...`;
      } else if (executionState.status === 'completed') {
        currentHint.textContent = `All ${totalSteps} pipeline steps finished!`;
      } else if (executionState.status === 'paused') {
        currentHint.textContent = `Execution paused on step ${currentIdx + 1}.`;
      } else if (executionState.status === 'cancelled') {
        currentHint.textContent = 'Execution cancelled by user.';
      } else {
        currentHint.textContent = 'Ready to execute.';
      }
    }

    // Active Card Model Badge
    const activeModelBadge = document.getElementById('pipe-runner-active-model');
    const activeStepTitle = document.getElementById('pipe-runner-active-step-title');

    if (activeResult) {
      if (activeModelBadge) {
        activeModelBadge.innerHTML = `<span class="model-dot" style="background:${activeResult.serviceColor}"></span> ${activeResult.accountLabel} (${activeResult.serviceLabel})`;
      }
      if (activeStepTitle) {
        activeStepTitle.textContent = activeResult.stepName;
      }
    }
  }

  function renderLiveRunnerPreview(text) {
    const previewBox = document.getElementById('pipe-live-preview');
    if (!previewBox) return;

    if (!text) {
      previewBox.innerHTML = '<span class="pipe-preview-placeholder">Awaiting response from model...</span>';
      return;
    }

    previewBox.textContent = text;
    previewBox.scrollTop = previewBox.scrollHeight;
  }

  // =========================================================================
  // 13. Results Hub Population
  // =========================================================================

  function populateResultsHub() {
    const titleEl = document.getElementById('pipe-results-title');
    const metaEl = document.getElementById('pipe-results-meta');
    const listEl = document.getElementById('pipe-results-list');
    const targetSelect = document.getElementById('pipe-handoff-target-select');

    if (!listEl) return;

    const pipeline = executionState.pipeline || currentPipeline;
    const results = executionState.stepResults || [];
    const totalDuration = results.reduce((a, b) => a + (b.durationMs || 0), 0);

    if (titleEl) {
      titleEl.textContent = pipeline ? `${pipeline.name} — Report` : 'Pipeline Results';
    }
    if (metaEl) {
      metaEl.innerHTML = `
        <span>✓ ${results.length} step(s) completed</span>
        <span>⏱ Total Duration: ${formatDuration(totalDuration)}</span>
        <span>Status: <strong style="color: #60a5fa;">${executionState.status.toUpperCase()}</strong></span>
      `;
    }

    // Populate Target Select for Handoff
    if (targetSelect) {
      const accounts = getAccounts();
      const services = getServices();
      targetSelect.innerHTML = '';
      accounts.forEach(a => {
        const opt = document.createElement('option');
        opt.value = a.id;
        const s = services[a.service] || services.custom || { label: 'AI' };
        opt.textContent = `${a.label} (${s.label})`;
        targetSelect.appendChild(opt);
      });
    }

    listEl.innerHTML = '';

    if (results.length === 0) {
      listEl.innerHTML = `
        <div style="padding: 40px 20px; text-align: center; color: #64748b; font-size: 13px;">
          No pipeline execution results yet.<br>
          <span style="opacity: 0.8;">Switch to <strong>🔨 Builder</strong> and click <strong>▶ Start Pipeline</strong> to run.</span>
        </div>
      `;
      return;
    }

    results.forEach((res, idx) => {
      const isFinal = idx === results.length - 1;
      const card = document.createElement('div');
      card.className = `pipe-result-step-card ${isFinal ? 'final-synthesis' : ''}`;

      card.innerHTML = `
        <div class="pipe-result-step-header">
          <div class="pipe-result-step-header-left">
            <span class="pipe-step-index-badge">Step ${idx + 1}</span>
            <span class="pipe-result-step-title">${res.stepName}</span>
            <span class="pipe-active-model-badge" style="font-size: 11.5px; padding: 2px 7px;">
              <span class="model-dot" style="background:${res.serviceColor}"></span>
              ${res.accountLabel}
            </span>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 11.5px; color: #94a3b8; font-family: monospace;">${formatDuration(res.durationMs)}</span>
            <button class="pipe-btn-secondary pipe-copy-step-btn" style="padding: 3px 8px; font-size: 11px;">Copy Output</button>
          </div>
        </div>

        <div style="padding: 12px 16px 0 16px;">
          <div class="pipe-prompt-accordion">
            <div class="pipe-prompt-accordion-toggle">
              <span>View Injected Prompt</span>
              <span>▼</span>
            </div>
            <div class="pipe-prompt-accordion-body hidden">${res.injectedPrompt}</div>
          </div>
        </div>

        <div class="pipe-result-step-content">${escapeHTML(res.output)}</div>
      `;

      // Copy Step Button
      const copyBtn = card.querySelector('.pipe-copy-step-btn');
      if (copyBtn) {
        copyBtn.addEventListener('click', () => {
          navigator.clipboard.writeText(res.output);
          showToast(`📋 Copied output of ${res.stepName}!`);
        });
      }

      // Accordion toggle
      const accToggle = card.querySelector('.pipe-prompt-accordion-toggle');
      const accBody = card.querySelector('.pipe-prompt-accordion-body');
      if (accToggle && accBody) {
        accToggle.addEventListener('click', () => {
          accBody.classList.toggle('hidden');
          accToggle.querySelector('span:last-child').textContent = accBody.classList.contains('hidden') ? '▼' : '▲';
        });
      }

      listEl.appendChild(card);
    });
  }

  function escapeHTML(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // =========================================================================
  // 14. Public API: window.AIPipeline
  // =========================================================================

  function openPipelineModal(presetOrPipeline = null) {
    ensureModalInDOM();
    const backdrop = document.getElementById('ai-pipeline-backdrop');
    if (!backdrop) return;

    if (presetOrPipeline) {
      if (typeof presetOrPipeline === 'string') {
        loadPresetIntoBuilder(presetOrPipeline);
      } else if (typeof presetOrPipeline === 'object') {
        currentPipeline = JSON.parse(JSON.stringify(presetOrPipeline));
        renderBuilderStepCards();
        renderStepper();
      }
    } else if (!currentPipeline) {
      loadPresetIntoBuilder('preset-ideate-implement');
    } else {
      renderBuilderStepCards();
      renderStepper();
    }

    backdrop.classList.remove('hidden');
  }

  function closePipelineModal() {
    const backdrop = document.getElementById('ai-pipeline-backdrop');
    if (backdrop) backdrop.classList.add('hidden');
  }

  function togglePipelineModal() {
    const backdrop = document.getElementById('ai-pipeline-backdrop');
    if (backdrop && !backdrop.classList.contains('hidden')) {
      closePipelineModal();
    } else {
      openPipelineModal();
    }
  }

  const AIPipeline = {
    openPipelineModal,
    closePipelineModal,
    togglePipelineModal,
    executePipeline,
    pausePipeline,
    resumePipeline,
    cancelPipeline,
    getPresets: () => [...PIPELINE_PRESETS],
    getSavedPipelines: () => [...customPipelines],
    saveCustomPipeline: (pipe) => {
      if (!pipe.id) pipe.id = 'custom_' + uid();
      customPipelines.unshift(pipe);
      saveCustomPipelines();
      return pipe;
    },
    deleteCustomPipeline: (id) => {
      customPipelines = customPipelines.filter(p => p.id !== id);
      saveCustomPipelines();
    },
    exportReportMarkdown,
    getState: () => ({ ...executionState })
  };

  global.AIPipeline = AIPipeline;

  // =========================================================================
  // 15. Initialization & Global Listeners
  // =========================================================================

  function init() {
    loadCustomPipelines();
    ensureModalInDOM();

    // Hotkey: Alt+O or Ctrl+Shift+O
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const backdrop = document.getElementById('ai-pipeline-backdrop');
        if (backdrop && !backdrop.classList.contains('hidden')) {
          closePipelineModal();
          e.stopPropagation();
          return;
        }
      }

      if ((e.altKey && e.key.toLowerCase() === 'o') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'o')) {
        e.preventDefault();
        togglePipelineModal();
      }
    });

    // Wire ribbon button if present in DOM
    const ribbonBtn = document.getElementById('ai-pipeline-btn');
    if (ribbonBtn) {
      ribbonBtn.addEventListener('click', () => openPipelineModal());
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})(typeof window !== 'undefined' ? window : globalThis);
