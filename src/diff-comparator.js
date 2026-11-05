/**
 * MultiAI Hub — Cross-Model AI Output Comparator & Consensus Diff Engine
 * 
 * Provides fast, self-contained word-by-word and line-by-line diffs (LCS-based),
 * automatic extraction from active split webviews, consensus synthesis, similarity scoring,
 * side-by-side & unified views, and 1-click Markdown export.
 */

(function (global) {
  'use strict';

  // =========================================================================
  // 1. SELF-CONTAINED LCS DIFF ENGINE (No external libraries)
  // =========================================================================

  /**
   * Tokenize text into an array of lines.
   */
  function splitLines(text) {
    if (!text) return [];
    return text.split(/\r?\n/);
  }

  /**
   * Tokenize a single line into words, punctuation, and whitespace tokens.
   */
  function splitWords(line) {
    if (!line) return [];
    return line.match(/[a-zA-Z0-9_\u00C0-\u024F\u4E00-\u9FFF]+|[^\s\w]+|\s+/g) || [];
  }

  /**
   * Longest Common Subsequence (LCS) Diff on arrays of tokens (lines or words).
   * Employs common prefix/suffix optimization and integer-mapped fast comparisons.
   *
   * @param {Array} itemsA - Source items
   * @param {Array} itemsB - Target items
   * @returns {Array<{type: 'equal'|'delete'|'insert', itemA?: any, itemB?: any, idxA?: number, idxB?: number}>}
   */
  function lcsDiff(itemsA, itemsB) {
    const N = itemsA.length;
    const M = itemsB.length;

    if (N === 0) {
      return itemsB.map((itemB, idxB) => ({ type: 'insert', itemB, idxB }));
    }
    if (M === 0) {
      return itemsA.map((itemA, idxA) => ({ type: 'delete', itemA, idxA }));
    }

    // Map distinct items to sequential integers for fast scalar comparisons
    const idMap = new Map();
    let nextId = 1;

    const aIds = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const it = itemsA[i];
      let id = idMap.get(it);
      if (!id) {
        id = nextId++;
        idMap.set(it, id);
      }
      aIds[i] = id;
    }

    const bIds = new Int32Array(M);
    for (let j = 0; j < M; j++) {
      const it = itemsB[j];
      let id = idMap.get(it);
      if (!id) {
        id = nextId++;
        idMap.set(it, id);
      }
      bIds[j] = id;
    }

    // Trim common prefix (O(1) work)
    let start = 0;
    while (start < N && start < M && aIds[start] === bIds[start]) {
      start++;
    }

    // Trim common suffix (O(1) work)
    let endA = N - 1;
    let endB = M - 1;
    while (endA >= start && endB >= start && aIds[endA] === bIds[endB]) {
      endA--;
      endB--;
    }

    const prefix = [];
    for (let k = 0; k < start; k++) {
      prefix.push({ type: 'equal', itemA: itemsA[k], itemB: itemsB[k], idxA: k, idxB: k });
    }

    const suffix = [];
    for (let kA = endA + 1, kB = endB + 1; kA < N && kB < M; kA++, kB++) {
      suffix.push({ type: 'equal', itemA: itemsA[kA], itemB: itemsB[kB], idxA: kA, idxB: kB });
    }

    const midA = itemsA.slice(start, endA + 1);
    const midB = itemsB.slice(start, endB + 1);
    const midAIds = aIds.subarray(start, endA + 1);
    const midBIds = bIds.subarray(start, endB + 1);

    const nMid = midA.length;
    const mMid = midB.length;
    const middleDiff = [];

    if (nMid === 0) {
      for (let j = 0; j < mMid; j++) {
        middleDiff.push({ type: 'insert', itemB: midB[j], idxB: start + j });
      }
    } else if (mMid === 0) {
      for (let i = 0; i < nMid; i++) {
        middleDiff.push({ type: 'delete', itemA: midA[i], idxA: start + i });
      }
    } else {
      // Dynamic programming matrix on divergent section
      const stride = mMid + 1;
      const dp = new Int32Array((nMid + 1) * stride);

      for (let i = 1; i <= nMid; i++) {
        const row = i * stride;
        const prevRow = (i - 1) * stride;
        const aVal = midAIds[i - 1];

        for (let j = 1; j <= mMid; j++) {
          if (aVal === midBIds[j - 1]) {
            dp[row + j] = dp[prevRow + j - 1] + 1;
          } else {
            const up = dp[prevRow + j];
            const left = dp[row + j - 1];
            dp[row + j] = up > left ? up : left;
          }
        }
      }

      // Backtrack to recover optimal diff path
      let i = nMid;
      let j = mMid;
      const rev = [];

      while (i > 0 || j > 0) {
        const row = i * stride;
        const prevRow = (i - 1) * stride;

        if (i > 0 && j > 0 && midAIds[i - 1] === midBIds[j - 1]) {
          rev.push({
            type: 'equal',
            itemA: midA[i - 1],
            itemB: midB[j - 1],
            idxA: start + i - 1,
            idxB: start + j - 1
          });
          i--;
          j--;
        } else if (j > 0 && (i === 0 || dp[row + (j - 1)] >= dp[prevRow + j])) {
          rev.push({
            type: 'insert',
            itemB: midB[j - 1],
            idxB: start + j - 1
          });
          j--;
        } else if (i > 0) {
          rev.push({
            type: 'delete',
            itemA: midA[i - 1],
            idxA: start + i - 1
          });
          i--;
        }
      }

      rev.reverse();
      middleDiff.push(...rev);
    }

    return [...prefix, ...middleDiff, ...suffix];
  }

  /**
   * Word-level intra-line diff between two modified lines.
   */
  function diffWordsInLines(lineA, lineB) {
    const wordsA = splitWords(lineA);
    const wordsB = splitWords(lineB);
    const rawDiff = lcsDiff(wordsA, wordsB);

    const tokensA = [];
    const tokensB = [];

    for (const op of rawDiff) {
      if (op.type === 'equal') {
        tokensA.push({ type: 'equal', text: op.itemA });
        tokensB.push({ type: 'equal', text: op.itemB });
      } else if (op.type === 'delete') {
        tokensA.push({ type: 'delete', text: op.itemA });
      } else if (op.type === 'insert') {
        tokensB.push({ type: 'insert', text: op.itemB });
      }
    }

    return { tokensA, tokensB };
  }

  /**
   * Comprehensive line diff with adjacent block pairing and intra-line word diffs.
   *
   * @param {string} textA - Text from Model A
   * @param {string} textB - Text from Model B
   * @returns {Object} Structured diff rows and statistics
   */
  function computeLineDiff(textA, textB) {
    const linesA = splitLines(textA);
    const linesB = splitLines(textB);
    const rawOps = lcsDiff(linesA, linesB);

    const rows = [];
    let lineNumA = 1;
    let lineNumB = 1;

    let idx = 0;
    while (idx < rawOps.length) {
      const op = rawOps[idx];

      if (op.type === 'equal') {
        rows.push({
          type: 'equal',
          lineA: op.itemA,
          lineB: op.itemB,
          numA: lineNumA++,
          numB: lineNumB++
        });
        idx++;
      } else {
        // Collect consecutive deletes and inserts for intelligent pairing
        const delBlock = [];
        const insBlock = [];

        while (idx < rawOps.length && rawOps[idx].type === 'delete') {
          delBlock.push({ text: rawOps[idx].itemA, num: lineNumA++ });
          idx++;
        }
        while (idx < rawOps.length && rawOps[idx].type === 'insert') {
          insBlock.push({ text: rawOps[idx].itemB, num: lineNumB++ });
          idx++;
        }

        const pairsCount = Math.min(delBlock.length, insBlock.length);

        // Pair modified lines and run intra-line word diff
        for (let p = 0; p < pairsCount; p++) {
          const lA = delBlock[p].text;
          const lB = insBlock[p].text;
          const wordDiff = diffWordsInLines(lA, lB);

          rows.push({
            type: 'modify',
            lineA: lA,
            lineB: lB,
            numA: delBlock[p].num,
            numB: insBlock[p].num,
            wordsA: wordDiff.tokensA,
            wordsB: wordDiff.tokensB
          });
        }

        // Remainder deletes (Model A unique)
        for (let p = pairsCount; p < delBlock.length; p++) {
          rows.push({
            type: 'delete',
            lineA: delBlock[p].text,
            lineB: null,
            numA: delBlock[p].num,
            numB: null
          });
        }

        // Remainder inserts (Model B unique)
        for (let p = pairsCount; p < insBlock.length; p++) {
          rows.push({
            type: 'insert',
            lineA: null,
            lineB: insBlock[p].text,
            numA: null,
            numB: insBlock[p].num
          });
        }
      }
    }

    // Calculate diff stats
    let additions = 0;
    let deletions = 0;
    let modifications = 0;
    let equals = 0;

    for (const r of rows) {
      if (r.type === 'insert') additions++;
      else if (r.type === 'delete') deletions++;
      else if (r.type === 'modify') {
        modifications++;
        additions++;
        deletions++;
      } else {
        equals++;
      }
    }

    return {
      rows,
      stats: {
        totalRows: rows.length,
        linesA: linesA.length,
        linesB: linesB.length,
        additions,
        deletions,
        modifications,
        equals
      }
    };
  }

  // =========================================================================
  // 2. CONSENSUS SYNTHESIZER & SIMILARITY SCORING
  // =========================================================================

  /**
   * Tokenize text into normalized lowercase alphanumeric words.
   */
  function normalizeTokens(text) {
    if (!text) return [];
    return (text.toLowerCase().match(/[a-z0-9_\u00C0-\u024F\u4E00-\u9FFF]+/g) || []);
  }

  /**
   * Calculate Sørensen-Dice similarity score based on word-level LCS.
   * Returns integer percentage (0 to 100).
   */
  function calculateSimilarity(textA, textB) {
    const tokensA = normalizeTokens(textA);
    const tokensB = normalizeTokens(textB);

    if (tokensA.length === 0 && tokensB.length === 0) return 100;
    if (tokensA.length === 0 || tokensB.length === 0) return 0;

    // LCS count on tokens
    const diff = lcsDiff(tokensA, tokensB);
    let common = 0;
    for (const d of diff) {
      if (d.type === 'equal') common++;
    }

    const similarity = Math.round((2 * common) / (tokensA.length + tokensB.length) * 100);
    return Math.min(100, Math.max(0, similarity));
  }

  /**
   * Extract semantic points (bullet items, code blocks, or substantive sentences).
   */
  function extractSemanticPoints(text) {
    if (!text) return [];
    const lines = splitLines(text);
    const points = [];

    let inCode = false;
    let codeLang = '';
    let codeBuffer = [];

    for (const rawLine of lines) {
      const line = rawLine.trim();

      if (line.startsWith('```')) {
        if (!inCode) {
          inCode = true;
          codeLang = line.slice(3).trim();
          codeBuffer = [];
        } else {
          inCode = false;
          points.push({
            type: 'code',
            lang: codeLang || 'code',
            content: codeBuffer.join('\n'),
            summary: `Code snippet (${codeLang || 'text'}, ${codeBuffer.length} lines)`
          });
        }
        continue;
      }

      if (inCode) {
        codeBuffer.push(rawLine);
        continue;
      }

      if (!line) continue;

      // Bullet points or numbered lists
      if (/^[-*•]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
        const clean = line.replace(/^[-*•\d.]\s+/, '').trim();
        if (clean.length > 5) {
          points.push({ type: 'bullet', content: clean, summary: clean });
        }
        continue;
      }

      // Standalone headers or substantive sentences
      if (line.startsWith('#')) {
        const clean = line.replace(/^#+\s*/, '').trim();
        if (clean.length > 3) {
          points.push({ type: 'header', content: clean, summary: clean });
        }
        continue;
      }

      if (line.length > 28) {
        points.push({ type: 'sentence', content: line, summary: line });
      }
    }

    return points;
  }

  /**
   * Compute token Jaccard overlap between two strings.
   */
  function tokenOverlap(str1, str2) {
    const t1 = new Set(normalizeTokens(str1));
    const t2 = new Set(normalizeTokens(str2));
    if (t1.size === 0 || t2.size === 0) return 0;

    let intersect = 0;
    for (const w of t1) {
      if (t2.has(w)) intersect++;
    }
    const union = t1.size + t2.size - intersect;
    return union > 0 ? (intersect / union) : 0;
  }

  /**
   * Synthesize consensus: Key Agreement Points vs Points of Divergence.
   */
  function generateConsensusSummary(textA, textB, diffResult) {
    const similarity = calculateSimilarity(textA, textB);
    const pointsA = extractSemanticPoints(textA);
    const pointsB = extractSemanticPoints(textB);

    const agreementPoints = [];
    const matchedBIndexes = new Set();
    const uniqueA = [];

    for (const pA of pointsA) {
      let bestMatchIdx = -1;
      let highestScore = 0;

      for (let j = 0; j < pointsB.length; j++) {
        if (matchedBIndexes.has(j)) continue;
        const pB = pointsB[j];

        let score = 0;
        if (pA.type === 'code' && pB.type === 'code') {
          score = pA.lang === pB.lang ? 0.8 : 0.4;
        } else {
          score = tokenOverlap(pA.content, pB.content);
        }

        if (score > highestScore) {
          highestScore = score;
          bestMatchIdx = j;
        }
      }

      // Overlap threshold for consensus
      if (highestScore >= 0.45 && bestMatchIdx >= 0) {
        matchedBIndexes.add(bestMatchIdx);
        agreementPoints.push({
          topic: pA.summary,
          detailA: pA.content,
          detailB: pointsB[bestMatchIdx].content,
          overlapScore: Math.round(highestScore * 100)
        });
      } else {
        uniqueA.push(pA.summary);
      }
    }

    const uniqueB = [];
    for (let j = 0; j < pointsB.length; j++) {
      if (!matchedBIndexes.has(j)) {
        uniqueB.push(pointsB[j].summary);
      }
    }

    // Words & reading metrics
    const wordsA = normalizeTokens(textA).length;
    const wordsB = normalizeTokens(textB).length;

    return {
      similarity,
      agreementPoints: agreementPoints.slice(0, 8),
      uniqueA: uniqueA.slice(0, 6),
      uniqueB: uniqueB.slice(0, 6),
      statsA: {
        words: wordsA,
        chars: textA.length,
        readingTimeMin: Math.ceil(wordsA / 200)
      },
      statsB: {
        words: wordsB,
        chars: textB.length,
        readingTimeMin: Math.ceil(wordsB / 200)
      }
    };
  }

  // =========================================================================
  // 3. IN-WEBVIEW EXTRACTION SCRIPTS
  // =========================================================================

  /**
   * Code executed inside the target webview to locate the latest assistant turn.
   */
  function buildAssistantExtractionScript() {
    return `
(function() {
  function roleFor(el) {
    let blob = (el.className || '') + ' ' + (el.tagName || '');
    if (el.getAttribute) {
      blob += ' ' + (el.getAttribute('data-message-author-role') || '');
      blob += ' ' + (el.getAttribute('data-testid') || '');
      blob += ' ' + (el.getAttribute('aria-label') || '');
      blob += ' ' + (el.getAttribute('data-role') || '');
    }
    let n = el.parentElement;
    for (let i = 0; n && i < 2; i++, n = n.parentElement) {
      blob += ' ' + (n.className || '') + ' ' + (n.tagName || '');
    }
    blob = blob.toLowerCase();
    if (/\\buser\\b|\\bhuman\\b|\\byou\\b|\\bquery\\b/.test(blob)) return 'user';
    if (/\\bassistant\\b|\\bmodel\\b|\\bbot\\b|response|\\bclaude\\b|\\bgemini\\b|\\bchatgpt\\b|\\bai\\b|\\bdeepseek\\b/.test(blob)) return 'assistant';
    return null;
  }

  // 1. Direct targeted assistant selectors for major LLMs
  const candidateSelectors = [
    // Claude
    '.font-claude-message',
    'div[data-is-streaming]',
    '[data-message-author-role="assistant"]',
    // ChatGPT
    'div[data-message-author-role="assistant"]',
    'div.agent-turn',
    // Gemini
    'model-response',
    '[data-test-id="model-response-text"]',
    '.model-response-text',
    'message-content.model',
    // DeepSeek
    '.ds-markdown',
    'div[class*="assistant-message"]',
    'div[class*="chat-message-assistant"]',
    // Mistral / Perplexity / Poe / Qwen
    'div[data-message-role="assistant"]',
    '.mistral-message',
    '.prose.dark\\\\:prose-invert',
    '.message-assistant',
    '.chat-message-bubble'
  ];

  for (const sel of candidateSelectors) {
    try {
      const els = Array.from(document.querySelectorAll(sel));
      if (els.length > 0) {
        for (let k = els.length - 1; k >= 0; k--) {
          const t = (els[k].innerText || '').trim();
          if (t.length > 20) {
            return { ok: true, text: t, role: 'assistant', source: sel };
          }
        }
      }
    } catch (e) {}
  }

  // 2. Structured turns scan
  try {
    const turns = Array.from(document.querySelectorAll([
      '[data-message-author-role]',
      '[data-testid*="turn"]',
      '[data-testid*="message"]',
      'user-query, model-response',
      '.font-user-message, .font-claude-message'
    ].join(',')));

    if (turns.length > 0) {
      for (let k = turns.length - 1; k >= 0; k--) {
        const el = turns[k];
        if (roleFor(el) === 'assistant') {
          const t = (el.innerText || '').trim();
          if (t.length > 15) {
            return { ok: true, text: t, role: 'assistant', source: 'turns-scan' };
          }
        }
      }
    }
  } catch (e) {}

  // 3. Fallback: Main content / article
  const mains = ['main article', 'main', 'article', '[role="main"]', '#chat-container', '.chat-container'];
  for (const sel of mains) {
    const el = document.querySelector(sel);
    if (el && el.innerText && el.innerText.trim().length > 40) {
      return { ok: true, text: el.innerText.trim().slice(-12000), role: 'main-container', source: sel };
    }
  }

  // 4. Document body fallback
  const bodyTxt = (document.body ? document.body.innerText : '').trim();
  if (bodyTxt.length > 20) {
    return { ok: true, text: bodyTxt.slice(-8000), role: 'body-fallback', source: 'body' };
  }

  return { ok: false, text: '', error: 'No response text detected on screen.' };
})();
`;
  }

  // =========================================================================
  // 4. UI BUILDER & MODAL DOM COMPONENT
  // =========================================================================

  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeHtmlFragment(str) {
    return escapeHtml(str);
  }

  /**
   * Helper to highlight search keywords in diff text.
   */
  function highlightSearchQuery(text, query) {
    if (!query || !text) return escapeHtml(text);
    const escaped = escapeHtml(text);
    const q = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(${q})`, 'gi');
    return escaped.replace(re, '<mark class="diff-highlight-search">$1</mark>');
  }

  /**
   * DiffComparator Singleton Controller
   */
  class DiffComparatorController {
    constructor() {
      this.modalEl = null;
      this.toastEl = null;

      this.modelA = {
        id: null,
        label: 'Model A',
        service: 'claude',
        color: '#D97757',
        text: '',
        timestamp: null
      };

      this.modelB = {
        id: null,
        label: 'Model B',
        service: 'chatgpt',
        color: '#8FD9C4',
        text: '',
        timestamp: null
      };

      this.viewMode = 'split'; // 'split' | 'unified'
      this.filterDifferencesOnly = false;
      this.searchQuery = '';
      this.consensusCollapsed = false;
      this.rawDrawerOpen = false;

      this.currentDiff = null;
      this.currentConsensus = null;

      this.accountsCache = [];
      this.initTimeout = null;
    }

    /**
     * Initializes DOM elements and event hooks.
     */
    init() {
      if (typeof document === 'undefined') return;

      this.injectStylesIfNeeded();
      this.ensureModalDOM();
      this.bindShortcuts();
      this.refreshAccounts();
    }

    /**
     * Injects diff-comparator.css link if missing.
     */
    injectStylesIfNeeded() {
      if (!document.querySelector('link[href*="diff-comparator.css"]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'diff-comparator.css';
        document.head.appendChild(link);
      }
    }

    /**
     * Read accounts list from hub or global scope.
     */
    async refreshAccounts() {
      try {
        if (typeof global.accounts !== 'undefined' && Array.isArray(global.accounts)) {
          this.accountsCache = global.accounts;
        } else if (global.hub && global.hub.getAccounts) {
          this.accountsCache = await global.hub.getAccounts();
        }
      } catch (e) {
        this.accountsCache = [];
      }
      this.populateAccountDropdowns();
    }

    /**
     * Create comparison modal markup if not already present.
     */
    ensureModalDOM() {
      let modal = document.getElementById('diff-comparison-modal');
      if (modal) {
        this.modalEl = modal;
        return;
      }

      modal = document.createElement('div');
      modal.id = 'diff-comparison-modal';
      modal.className = 'hidden';

      modal.innerHTML = `
        <div class="diff-modal-container">
          <!-- Header Bar -->
          <header class="diff-modal-header">
            <div class="diff-header-left">
              <div class="diff-brand-badge">
                <span class="diff-brand-icon">⚖</span>
                <span>Cross-Model AI Comparator</span>
              </div>

              <!-- Model Pickers -->
              <div class="diff-model-selectors-bar">
                <div class="diff-model-picker">
                  <span class="diff-model-tag model-a">Model A</span>
                  <select id="diff-select-model-a" class="diff-select" title="Select Model A"></select>
                </div>

                <button id="diff-swap-models-btn" class="diff-swap-btn" title="Swap Model A &amp; Model B">⇄</button>

                <div class="diff-model-picker">
                  <span class="diff-model-tag model-b">Model B</span>
                  <select id="diff-select-model-b" class="diff-select" title="Select Model B"></select>
                </div>
              </div>

              <!-- Similarity Metric Badge -->
              <div id="diff-similarity-badge" class="diff-similarity-badge medium">
                <span class="diff-sim-dot"></span>
                <span id="diff-sim-text">--% Agreement</span>
              </div>
            </div>

            <div class="diff-header-right">
              <!-- View Mode Segmented Controls -->
              <div class="diff-segmented-btn-group">
                <button id="diff-view-split-btn" class="diff-seg-btn active" title="Side-by-side synchronized diff">◫ Side-by-Side</button>
                <button id="diff-view-unified-btn" class="diff-seg-btn" title="Unified sequential diff">≡ Unified</button>
              </div>

              <!-- Differences Only Checkbox -->
              <label class="diff-filter-label" title="Hide identical unchanged sections">
                <input id="diff-filter-diffs-chk" type="checkbox" />
                <span>Diffs Only</span>
              </label>

              <!-- Actions -->
              <button id="diff-extract-btn" class="diff-icon-btn primary" title="Extract latest responses from active tabs">⟳ Pull Latest</button>
              <button id="diff-edit-toggle-btn" class="diff-icon-btn" title="Toggle manual text edit drawer">✎ Edit</button>

              <button id="diff-close-btn" class="diff-close-btn" title="Close Comparison (Esc)">✕</button>
            </div>
          </header>

          <!-- Consensus & Insights Dashboard Banner -->
          <section id="diff-consensus-banner" class="diff-consensus-banner">
            <div id="diff-consensus-toggle" class="diff-consensus-toggle-row">
              <div class="diff-consensus-title-wrap">
                <span class="diff-consensus-chevron">▼</span>
                <span>Executive Consensus &amp; Divergence Analysis</span>
              </div>
              <div class="diff-metrics-pill-row">
                <div class="diff-metric-item">
                  <span>Model A:</span>
                  <span id="diff-metric-words-a" class="diff-metric-value">0 words</span>
                </div>
                <span>•</span>
                <div class="diff-metric-item">
                  <span>Model B:</span>
                  <span id="diff-metric-words-b" class="diff-metric-value">0 words</span>
                </div>
                <span>•</span>
                <div class="diff-metric-item">
                  <span>Additions:</span>
                  <span id="diff-metric-adds" class="diff-metric-value" style="color: #4ade80;">+0</span>
                </div>
                <span>•</span>
                <div class="diff-metric-item">
                  <span>Deletions:</span>
                  <span id="diff-metric-dels" class="diff-metric-value" style="color: #f87171;">-0</span>
                </div>
              </div>
            </div>

            <div class="diff-consensus-details">
              <!-- Shared Agreement Points -->
              <div class="diff-insight-card agreement">
                <div class="diff-insight-card-header">
                  <span>🟢 Shared Consensus Points</span>
                  <span id="diff-agreement-badge" class="diff-insight-badge green">0 points</span>
                </div>
                <ul id="diff-agreement-list" class="diff-insight-list"></ul>
              </div>

              <!-- Model A Unique Points -->
              <div class="diff-insight-card unique-a">
                <div class="diff-insight-card-header">
                  <span id="diff-unique-a-label">🔴 Model A Unique Points</span>
                  <span id="diff-unique-a-badge" class="diff-insight-badge red">0 unique</span>
                </div>
                <ul id="diff-unique-a-list" class="diff-insight-list"></ul>
              </div>

              <!-- Model B Unique Points -->
              <div class="diff-insight-card unique-b">
                <div class="diff-insight-card-header">
                  <span id="diff-unique-b-label">🔵 Model B Unique Points</span>
                  <span id="diff-unique-b-badge" class="diff-insight-badge blue">0 unique</span>
                </div>
                <ul id="diff-unique-b-list" class="diff-insight-list"></ul>
              </div>
            </div>
          </section>

          <!-- Search & Filter Sub-bar -->
          <div class="diff-search-subbar">
            <div class="diff-search-input-wrap">
              <span>🔍</span>
              <input id="diff-search-input" type="text" placeholder="Filter diff lines or search code…" />
              <span id="diff-match-count" class="diff-match-count"></span>
            </div>

            <div class="diff-legend-row">
              <div class="diff-legend-item">
                <span class="diff-legend-swatch del"></span>
                <span>Model A Only (-)</span>
              </div>
              <div class="diff-legend-item">
                <span class="diff-legend-swatch add"></span>
                <span>Model B Only (+)</span>
              </div>
              <div class="diff-legend-item">
                <span class="diff-legend-swatch equal"></span>
                <span>Identical / Shared</span>
              </div>
            </div>
          </div>

          <!-- Diff Viewer Canvas -->
          <div id="diff-viewer-canvas" class="diff-viewer-canvas">
            <!-- Dynamically populated table/grid -->
          </div>

          <!-- Raw Manual Text Input Drawer (Collapsible) -->
          <div id="diff-raw-drawer" class="diff-raw-drawer">
            <div class="diff-raw-pane">
              <div class="diff-raw-pane-label">
                <span id="diff-raw-label-a">Model A Text</span>
                <button id="diff-raw-clear-a-btn" class="diff-search-nav-btn">Clear</button>
              </div>
              <textarea id="diff-raw-text-a" class="diff-raw-textarea" placeholder="Paste or edit Model A response text here…"></textarea>
            </div>
            <div class="diff-raw-pane">
              <div class="diff-raw-pane-label">
                <span id="diff-raw-label-b">Model B Text</span>
                <button id="diff-raw-clear-b-btn" class="diff-search-nav-btn">Clear</button>
              </div>
              <textarea id="diff-raw-text-b" class="diff-raw-textarea" placeholder="Paste or edit Model B response text here…"></textarea>
            </div>
          </div>

          <!-- Footer Toolbar -->
          <footer class="diff-modal-footer">
            <div class="diff-footer-info">
              <span id="diff-footer-status-dot" class="diff-footer-status-dot"></span>
              <span id="diff-footer-status-text">Ready</span>
            </div>

            <div class="diff-footer-actions">
              <button id="diff-copy-consensus-btn" class="diff-icon-btn" title="Copy bulleted consensus summary to clipboard">📋 Copy Consensus</button>
              <button id="diff-copy-markdown-btn" class="diff-icon-btn" title="Copy complete markdown diff report to clipboard">📋 Copy Markdown</button>
              <button id="diff-export-file-btn" class="diff-icon-btn" title="Export markdown comparison report to disk">⬇ Export .md</button>
              <button id="diff-footer-close-btn" class="diff-icon-btn">Close</button>
            </div>
          </footer>
        </div>
      `;

      document.body.appendChild(modal);
      this.modalEl = modal;

      // Toast notification for Diff Comparator
      let toast = document.getElementById('diff-comparator-toast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'diff-comparator-toast';
        toast.className = 'diff-toast hidden';
        document.body.appendChild(toast);
      }
      this.toastEl = toast;

      this.bindModalEvents();
    }

    /**
     * Binds UI events to modal elements.
     */
    bindModalEvents() {
      const selectA = document.getElementById('diff-select-model-a');
      const selectB = document.getElementById('diff-select-model-b');
      const swapBtn = document.getElementById('diff-swap-models-btn');
      const closeBtn = document.getElementById('diff-close-btn');
      const footerCloseBtn = document.getElementById('diff-footer-close-btn');
      const splitBtn = document.getElementById('diff-view-split-btn');
      const unifiedBtn = document.getElementById('diff-view-unified-btn');
      const diffsOnlyChk = document.getElementById('diff-filter-diffs-chk');
      const extractBtn = document.getElementById('diff-extract-btn');
      const searchInput = document.getElementById('diff-search-input');
      const consensusToggle = document.getElementById('diff-consensus-toggle');
      const editToggleBtn = document.getElementById('diff-edit-toggle-btn');

      const copyMarkdownBtn = document.getElementById('diff-copy-markdown-btn');
      const copyConsensusBtn = document.getElementById('diff-copy-consensus-btn');
      const exportFileBtn = document.getElementById('diff-export-file-btn');

      const rawTextA = document.getElementById('diff-raw-text-a');
      const rawTextB = document.getElementById('diff-raw-text-b');
      const clearA = document.getElementById('diff-raw-clear-a-btn');
      const clearB = document.getElementById('diff-raw-clear-b-btn');

      if (closeBtn) closeBtn.onclick = () => this.closeComparisonModal();
      if (footerCloseBtn) footerCloseBtn.onclick = () => this.closeComparisonModal();

      if (selectA) {
        selectA.onchange = () => {
          this.setTabA(selectA.value, true);
        };
      }

      if (selectB) {
        selectB.onchange = () => {
          this.setTabB(selectB.value, true);
        };
      }

      if (swapBtn) {
        swapBtn.onclick = () => this.swapModels();
      }

      if (splitBtn && unifiedBtn) {
        splitBtn.onclick = () => this.setViewMode('split');
        unifiedBtn.onclick = () => this.setViewMode('unified');
      }

      if (diffsOnlyChk) {
        diffsOnlyChk.onchange = () => {
          this.filterDifferencesOnly = diffsOnlyChk.checked;
          this.renderDiff();
        };
      }

      if (extractBtn) {
        extractBtn.onclick = () => {
          this.extractResponses(this.modelA.id, this.modelB.id);
        };
      }

      if (searchInput) {
        searchInput.oninput = () => {
          this.searchQuery = searchInput.value.trim();
          this.renderDiff();
        };
      }

      if (consensusToggle) {
        consensusToggle.onclick = () => {
          this.consensusCollapsed = !this.consensusCollapsed;
          const banner = document.getElementById('diff-consensus-banner');
          if (banner) banner.classList.toggle('collapsed', this.consensusCollapsed);
        };
      }

      if (editToggleBtn) {
        editToggleBtn.onclick = () => {
          this.rawDrawerOpen = !this.rawDrawerOpen;
          const drawer = document.getElementById('diff-raw-drawer');
          if (drawer) drawer.classList.toggle('open', this.rawDrawerOpen);
        };
      }

      if (rawTextA) {
        rawTextA.oninput = () => {
          this.modelA.text = rawTextA.value;
          this.runDiffCalculation();
        };
      }

      if (rawTextB) {
        rawTextB.oninput = () => {
          this.modelB.text = rawTextB.value;
          this.runDiffCalculation();
        };
      }

      if (clearA) {
        clearA.onclick = () => {
          rawTextA.value = '';
          this.modelA.text = '';
          this.runDiffCalculation();
        };
      }

      if (clearB) {
        clearB.onclick = () => {
          rawTextB.value = '';
          this.modelB.text = '';
          this.runDiffCalculation();
        };
      }

      if (copyMarkdownBtn) {
        copyMarkdownBtn.onclick = () => this.copyMarkdownReport();
      }

      if (copyConsensusBtn) {
        copyConsensusBtn.onclick = () => this.copyConsensusSummary();
      }

      if (exportFileBtn) {
        exportFileBtn.onclick = () => this.exportMarkdownFile();
      }

      // External trigger buttons (Ribbon & Broadcast bar)
      const ribbonCompareBtn = document.getElementById('diff-compare-btn');
      if (ribbonCompareBtn) {
        ribbonCompareBtn.onclick = () => this.openComparisonModal();
      }

      const broadcastCompareBtn = document.getElementById('broadcast-compare-btn');
      if (broadcastCompareBtn) {
        broadcastCompareBtn.onclick = () => this.openComparisonModal();
      }

      // Close modal on backdrop click
      this.modalEl.onclick = (e) => {
        if (e.target === this.modalEl) {
          this.closeComparisonModal();
        }
      };
    }

    /**
     * Binds keyboard shortcuts (Ctrl+Alt+D, Esc).
     */
    bindShortcuts() {
      if (typeof window === 'undefined') return;

      window.addEventListener('keydown', (e) => {
        // Esc closes modal
        if (e.key === 'Escape' && this.modalEl && !this.modalEl.classList.contains('hidden')) {
          e.preventDefault();
          this.closeComparisonModal();
          return;
        }

        // Ctrl+Alt+D or Ctrl+Shift+C opens comparison
        const mod = e.ctrlKey || e.metaKey;
        if (mod && (e.key.toLowerCase() === 'd' && e.altKey)) {
          e.preventDefault();
          this.openComparisonModal();
        }
      });
    }

    /**
     * Populates Account dropdowns for Model A and Model B.
     */
    populateAccountDropdowns() {
      const selectA = document.getElementById('diff-select-model-a');
      const selectB = document.getElementById('diff-select-model-b');
      if (!selectA || !selectB) return;

      const optsA = [];
      const optsB = [];

      for (const acc of this.accountsCache) {
        const label = escapeHtml(acc.label || acc.service || 'Unnamed Tab');
        const srv = escapeHtml(acc.service || 'chat');
        optsA.push(`<option value="${acc.id}">[${srv}] ${label}</option>`);
        optsB.push(`<option value="${acc.id}">[${srv}] ${label}</option>`);
      }

      if (this.accountsCache.length === 0) {
        optsA.push(`<option value="">No active accounts</option>`);
        optsB.push(`<option value="">No active accounts</option>`);
      }

      selectA.innerHTML = optsA.join('');
      selectB.innerHTML = optsB.join('');

      if (this.modelA.id) selectA.value = this.modelA.id;
      if (this.modelB.id) selectB.value = this.modelB.id;
    }

    /**
     * Auto-detect and select default left/right split tabs or active tabs.
     */
    autoDetectSplitTabs() {
      if (!this.accountsCache || this.accountsCache.length === 0) return;

      // Check if split mode is currently active
      const isSplit = Boolean(
        document.querySelector('.stage-top-ribbon #split-view-btn.toggled') ||
        document.querySelector('#webview-host.split-mode')
      );

      const splitWvs = Array.from(document.querySelectorAll('#webview-host webview.split-active'));

      if (isSplit && splitWvs.length >= 2) {
        const id1 = splitWvs[0].dataset.id;
        const id2 = splitWvs[1].dataset.id;
        this.setTabA(id1, false);
        this.setTabB(id2, false);
        return;
      }

      // Check pinned accounts for split view
      const pinned = this.accountsCache.filter(a => a.pinnedSplit);
      if (pinned.length >= 2) {
        this.setTabA(pinned[0].id, false);
        this.setTabB(pinned[1].id, false);
        return;
      }

      // Fallback: Active tab + next tab
      let activeAcc = null;
      if (typeof global.activeAccount === 'function') {
        activeAcc = global.activeAccount();
      }

      if (activeAcc) {
        this.setTabA(activeAcc.id, false);
        const other = this.accountsCache.find(a => a.id !== activeAcc.id) || this.accountsCache[0];
        this.setTabB(other ? other.id : activeAcc.id, false);
      } else {
        this.setTabA(this.accountsCache[0]?.id, false);
        this.setTabB(this.accountsCache[1]?.id || this.accountsCache[0]?.id, false);
      }
    }

    /**
     * Set Model A tab account.
     */
    setTabA(accountId, shouldExtract = true) {
      if (!accountId) return;
      const acc = this.accountsCache.find(a => a.id === accountId);
      if (!acc) return;

      this.modelA.id = acc.id;
      this.modelA.label = acc.label || acc.service;
      this.modelA.service = acc.service;

      const selectA = document.getElementById('diff-select-model-a');
      if (selectA) selectA.value = acc.id;

      const rawLabelA = document.getElementById('diff-raw-label-a');
      if (rawLabelA) rawLabelA.textContent = `Model A (${acc.label || acc.service})`;

      const uniqueLabelA = document.getElementById('diff-unique-a-label');
      if (uniqueLabelA) uniqueLabelA.textContent = `🔴 ${escapeHtml(acc.label || 'Model A')} Unique`;

      if (shouldExtract) {
        this.extractSingleTab('A', acc.id);
      }
    }

    /**
     * Set Model B tab account.
     */
    setTabB(accountId, shouldExtract = true) {
      if (!accountId) return;
      const acc = this.accountsCache.find(a => a.id === accountId);
      if (!acc) return;

      this.modelB.id = acc.id;
      this.modelB.label = acc.label || acc.service;
      this.modelB.service = acc.service;

      const selectB = document.getElementById('diff-select-model-b');
      if (selectB) selectB.value = acc.id;

      const rawLabelB = document.getElementById('diff-raw-label-b');
      if (rawLabelB) rawLabelB.textContent = `Model B (${acc.label || acc.service})`;

      const uniqueLabelB = document.getElementById('diff-unique-b-label');
      if (uniqueLabelB) uniqueLabelB.textContent = `🔵 ${escapeHtml(acc.label || 'Model B')} Unique`;

      if (shouldExtract) {
        this.extractSingleTab('B', acc.id);
      }
    }

    /**
     * Swap Model A and Model B.
     */
    swapModels() {
      const tempModel = { ...this.modelA };
      this.modelA = { ...this.modelB };
      this.modelB = tempModel;

      this.setTabA(this.modelA.id, false);
      this.setTabB(this.modelB.id, false);

      const rawTextA = document.getElementById('diff-raw-text-a');
      const rawTextB = document.getElementById('diff-raw-text-b');
      if (rawTextA) rawTextA.value = this.modelA.text || '';
      if (rawTextB) rawTextB.value = this.modelB.text || '';

      this.runDiffCalculation();
    }

    /**
     * Set View Mode ('split' or 'unified').
     */
    setViewMode(mode) {
      this.viewMode = mode === 'unified' ? 'unified' : 'split';

      const splitBtn = document.getElementById('diff-view-split-btn');
      const unifiedBtn = document.getElementById('diff-view-unified-btn');

      if (splitBtn) splitBtn.classList.toggle('active', this.viewMode === 'split');
      if (unifiedBtn) unifiedBtn.classList.toggle('active', this.viewMode === 'unified');

      this.renderDiff();
    }

    /**
     * Extracts text from a single webview.
     */
    async extractFromWebview(accountId) {
      if (!accountId) return { ok: false, text: '', error: 'No account ID' };

      let wv = null;
      if (typeof global.getWebview === 'function') {
        wv = global.getWebview(accountId);
      }
      if (!wv) {
        wv = document.querySelector(`#webview-host webview[data-id="${accountId}"]`);
      }

      if (!wv) {
        return { ok: false, text: '', error: 'Webview element not found for tab.' };
      }

      try {
        const script = buildAssistantExtractionScript();
        const result = await wv.executeJavaScript(script);
        if (result && result.ok && result.text) {
          return { ok: true, text: result.text.trim(), source: result.source };
        }
        return { ok: false, text: '', error: result?.error || 'Empty response transcript' };
      } catch (err) {
        return { ok: false, text: '', error: err.message || 'Execution failed' };
      }
    }

    /**
     * Extract from a single tab slot ('A' or 'B').
     */
    async extractSingleTab(slot, accountId) {
      this.updateStatus(`Extracting from Model ${slot}…`, true);
      const res = await this.extractFromWebview(accountId);

      if (slot === 'A') {
        if (res.ok) {
          this.modelA.text = res.text;
          this.modelA.timestamp = Date.now();
        } else {
          this.showToast(`Model A: ${res.error || 'Could not extract text'}`);
        }
        const rawTextA = document.getElementById('diff-raw-text-a');
        if (rawTextA) rawTextA.value = this.modelA.text || '';
      } else {
        if (res.ok) {
          this.modelB.text = res.text;
          this.modelB.timestamp = Date.now();
        } else {
          this.showToast(`Model B: ${res.error || 'Could not extract text'}`);
        }
        const rawTextB = document.getElementById('diff-raw-text-b');
        if (rawTextB) rawTextB.value = this.modelB.text || '';
      }

      this.updateStatus('Responses extracted', false);
      this.runDiffCalculation();
    }

    /**
     * Extract latest responses from both active webviews in parallel.
     */
    async extractResponses(idA, idB) {
      const targetA = idA || this.modelA.id;
      const targetB = idB || this.modelB.id;

      this.updateStatus('Extracting latest model outputs…', true);

      const [resA, resB] = await Promise.all([
        this.extractFromWebview(targetA),
        this.extractFromWebview(targetB)
      ]);

      if (resA.ok) {
        this.modelA.text = resA.text;
        this.modelA.timestamp = Date.now();
      } else {
        this.showToast(`Model A: ${resA.error || 'Could not extract'}`);
      }

      if (resB.ok) {
        this.modelB.text = resB.text;
        this.modelB.timestamp = Date.now();
      } else {
        this.showToast(`Model B: ${resB.error || 'Could not extract'}`);
      }

      const rawTextA = document.getElementById('diff-raw-text-a');
      const rawTextB = document.getElementById('diff-raw-text-b');
      if (rawTextA) rawTextA.value = this.modelA.text || '';
      if (rawTextB) rawTextB.value = this.modelB.text || '';

      this.updateStatus('Extracted and synchronized', false);
      this.runDiffCalculation();
    }

    /**
     * Runs diff computation and consensus synthesis on modelA.text and modelB.text.
     */
    runDiffCalculation() {
      const textA = this.modelA.text || '';
      const textB = this.modelB.text || '';

      this.currentDiff = computeLineDiff(textA, textB);
      this.currentConsensus = generateConsensusSummary(textA, textB, this.currentDiff);

      this.updateConsensusUI();
      this.renderDiff();
    }

    /**
     * Updates consensus dashboard banner and badges.
     */
    updateConsensusUI() {
      if (!this.currentConsensus || !this.currentDiff) return;

      const { similarity, agreementPoints, uniqueA, uniqueB, statsA, statsB } = this.currentConsensus;
      const { stats } = this.currentDiff;

      // Similarity Badge
      const simBadge = document.getElementById('diff-similarity-badge');
      const simText = document.getElementById('diff-sim-text');
      if (simBadge && simText) {
        simText.textContent = `${similarity}% Agreement`;
        simBadge.className = 'diff-similarity-badge ' + (
          similarity >= 70 ? 'high' : similarity >= 45 ? 'medium' : 'low'
        );
      }

      // Metrics Row
      const wordAEl = document.getElementById('diff-metric-words-a');
      const wordBEl = document.getElementById('diff-metric-words-b');
      const addsEl = document.getElementById('diff-metric-adds');
      const delsEl = document.getElementById('diff-metric-dels');

      if (wordAEl) wordAEl.textContent = `${statsA.words.toLocaleString()} words`;
      if (wordBEl) wordBEl.textContent = `${statsB.words.toLocaleString()} words`;
      if (addsEl) addsEl.textContent = `+${stats.additions}`;
      if (delsEl) delsEl.textContent = `-${stats.deletions}`;

      // Shared Consensus Points List
      const agreeList = document.getElementById('diff-agreement-list');
      const agreeBadge = document.getElementById('diff-agreement-badge');
      if (agreeList && agreeBadge) {
        agreeBadge.textContent = `${agreementPoints.length} points`;
        if (agreementPoints.length === 0) {
          agreeList.innerHTML = `<li class="diff-insight-empty">No direct high-confidence consensus points found.</li>`;
        } else {
          agreeList.innerHTML = agreementPoints.map(p => `
            <li>
              <strong>${escapeHtml(p.topic.slice(0, 100))}</strong>
              ${p.topic.length > 100 ? '…' : ''}
            </li>
          `).join('');
        }
      }

      // Unique A List
      const uniqueAList = document.getElementById('diff-unique-a-list');
      const uniqueABadge = document.getElementById('diff-unique-a-badge');
      if (uniqueAList && uniqueABadge) {
        uniqueABadge.textContent = `${uniqueA.length} unique`;
        if (uniqueA.length === 0) {
          uniqueAList.innerHTML = `<li class="diff-insight-empty">No unique points isolated in Model A.</li>`;
        } else {
          uniqueAList.innerHTML = uniqueA.map(u => `<li>${escapeHtml(u)}</li>`).join('');
        }
      }

      // Unique B List
      const uniqueBList = document.getElementById('diff-unique-b-list');
      const uniqueBBadge = document.getElementById('diff-unique-b-badge');
      if (uniqueBList && uniqueBBadge) {
        uniqueBBadge.textContent = `${uniqueB.length} unique`;
        if (uniqueB.length === 0) {
          uniqueBList.innerHTML = `<li class="diff-insight-empty">No unique points isolated in Model B.</li>`;
        } else {
          uniqueBList.innerHTML = uniqueB.map(u => `<li>${escapeHtml(u)}</li>`).join('');
        }
      }
    }

    /**
     * Renders diff rows to the viewer canvas.
     */
    renderDiff() {
      const canvas = document.getElementById('diff-viewer-canvas');
      if (!canvas || !this.currentDiff) return;

      const query = this.searchQuery;
      const diffsOnly = this.filterDifferencesOnly;

      let filteredRows = this.currentDiff.rows;
      if (diffsOnly) {
        filteredRows = filteredRows.filter(r => r.type !== 'equal');
      }

      let matchCount = 0;
      if (query) {
        filteredRows = filteredRows.filter(r => {
          const textA = r.lineA || '';
          const textB = r.lineB || '';
          const matchA = textA.toLowerCase().includes(query.toLowerCase());
          const matchB = textB.toLowerCase().includes(query.toLowerCase());
          if (matchA || matchB) matchCount++;
          return matchA || matchB;
        });
      }

      const matchCountEl = document.getElementById('diff-match-count');
      if (matchCountEl) {
        matchCountEl.textContent = query ? `${matchCount} matches` : '';
      }

      if (filteredRows.length === 0) {
        canvas.innerHTML = `
          <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: #64748b; font-size: 13px; gap: 8px;">
            <span>${diffsOnly ? '✨ Outputs are identical! No differences found.' : 'No matching diff lines.'}</span>
          </div>
        `;
        return;
      }

      if (this.viewMode === 'split') {
        this.renderSideBySide(canvas, filteredRows, query);
      } else {
        this.renderUnified(canvas, filteredRows, query);
      }
    }

    /**
     * Render Side-by-Side Split Diff.
     */
    renderSideBySide(canvas, rows, query) {
      const labelA = escapeHtml(this.modelA.label || 'Model A');
      const labelB = escapeHtml(this.modelB.label || 'Model B');

      let html = `
        <div class="diff-split-column-header">
          <div class="diff-col-head left">
            <span>🔴 Model A:</span>
            <strong>${labelA}</strong>
          </div>
          <div class="diff-col-head right">
            <span>🟢 Model B:</span>
            <strong>${labelB}</strong>
          </div>
        </div>
        <table class="diff-table">
          <tbody>
      `;

      for (const row of rows) {
        html += `<tr class="diff-row ${row.type}">`;

        // Left Side (Model A)
        html += `<td class="diff-split-left">`;
        if (row.type === 'insert') {
          html += `<div class="diff-cell-content diff-spacer-cell"></div>`;
        } else if (row.type === 'modify') {
          const wordsHtml = row.wordsA.map(w => {
            if (w.type === 'delete') {
              return `<span class="diff-word-del">${highlightSearchQuery(w.text, query)}</span>`;
            }
            return highlightSearchQuery(w.text, query);
          }).join('');

          html += `
            <div class="diff-cell-content">
              <span class="diff-gutter-num">${row.numA}</span>
              <span class="diff-gutter-mark">-</span>
              <span class="diff-code-text">${wordsHtml}</span>
            </div>
          `;
        } else {
          // 'equal' or 'delete'
          const mark = row.type === 'delete' ? '-' : ' ';
          html += `
            <div class="diff-cell-content">
              <span class="diff-gutter-num">${row.numA ?? ''}</span>
              <span class="diff-gutter-mark">${mark}</span>
              <span class="diff-code-text">${highlightSearchQuery(row.lineA, query)}</span>
            </div>
          `;
        }
        html += `</td>`;

        // Right Side (Model B)
        html += `<td class="diff-split-right">`;
        if (row.type === 'delete') {
          html += `<div class="diff-cell-content diff-spacer-cell"></div>`;
        } else if (row.type === 'modify') {
          const wordsHtml = row.wordsB.map(w => {
            if (w.type === 'insert') {
              return `<span class="diff-word-add">${highlightSearchQuery(w.text, query)}</span>`;
            }
            return highlightSearchQuery(w.text, query);
          }).join('');

          html += `
            <div class="diff-cell-content">
              <span class="diff-gutter-num">${row.numB}</span>
              <span class="diff-gutter-mark">+</span>
              <span class="diff-code-text">${wordsHtml}</span>
            </div>
          `;
        } else {
          // 'equal' or 'insert'
          const mark = row.type === 'insert' ? '+' : ' ';
          html += `
            <div class="diff-cell-content">
              <span class="diff-gutter-num">${row.numB ?? ''}</span>
              <span class="diff-gutter-mark">${mark}</span>
              <span class="diff-code-text">${highlightSearchQuery(row.lineB, query)}</span>
            </div>
          `;
        }
        html += `</td>`;

        html += `</tr>`;
      }

      html += `</tbody></table>`;
      canvas.innerHTML = html;
    }

    /**
     * Render Unified Diff View.
     */
    renderUnified(canvas, rows, query) {
      let html = `<div class="diff-unified-container">`;

      for (const row of rows) {
        if (row.type === 'equal') {
          html += `
            <div class="diff-unified-row equal">
              <div class="diff-gutter-num-dual">
                <span class="diff-gutter-old">${row.numA}</span>
                <span class="diff-gutter-new">${row.numB}</span>
              </div>
              <span class="diff-gutter-mark"> </span>
              <span class="diff-code-text">${highlightSearchQuery(row.lineA, query)}</span>
            </div>
          `;
        } else if (row.type === 'modify') {
          // Deleted line
          const wordsDel = row.wordsA.map(w => {
            if (w.type === 'delete') {
              return `<span class="diff-word-del">${highlightSearchQuery(w.text, query)}</span>`;
            }
            return highlightSearchQuery(w.text, query);
          }).join('');

          html += `
            <div class="diff-unified-row delete">
              <div class="diff-gutter-num-dual">
                <span class="diff-gutter-old">${row.numA}</span>
                <span class="diff-gutter-new"> </span>
              </div>
              <span class="diff-gutter-mark">-</span>
              <span class="diff-code-text">${wordsDel}</span>
            </div>
          `;

          // Added line
          const wordsAdd = row.wordsB.map(w => {
            if (w.type === 'insert') {
              return `<span class="diff-word-add">${highlightSearchQuery(w.text, query)}</span>`;
            }
            return highlightSearchQuery(w.text, query);
          }).join('');

          html += `
            <div class="diff-unified-row insert">
              <div class="diff-gutter-num-dual">
                <span class="diff-gutter-old"> </span>
                <span class="diff-gutter-new">${row.numB}</span>
              </div>
              <span class="diff-gutter-mark">+</span>
              <span class="diff-code-text">${wordsAdd}</span>
            </div>
          `;
        } else if (row.type === 'delete') {
          html += `
            <div class="diff-unified-row delete">
              <div class="diff-gutter-num-dual">
                <span class="diff-gutter-old">${row.numA}</span>
                <span class="diff-gutter-new"> </span>
              </div>
              <span class="diff-gutter-mark">-</span>
              <span class="diff-code-text">${highlightSearchQuery(row.lineA, query)}</span>
            </div>
          `;
        } else if (row.type === 'insert') {
          html += `
            <div class="diff-unified-row insert">
              <div class="diff-gutter-num-dual">
                <span class="diff-gutter-old"> </span>
                <span class="diff-gutter-new">${row.numB}</span>
              </div>
              <span class="diff-gutter-mark">+</span>
              <span class="diff-code-text">${highlightSearchQuery(row.lineB, query)}</span>
            </div>
          `;
        }
      }

      html += `</div>`;
      canvas.innerHTML = html;
    }

    /**
     * Update status bar text and icon.
     */
    updateStatus(message, isLoading = false) {
      const dot = document.getElementById('diff-footer-status-dot');
      const text = document.getElementById('diff-footer-status-text');
      if (dot) dot.className = 'diff-footer-status-dot' + (isLoading ? ' loading' : '');
      if (text) text.textContent = message;
    }

    /**
     * Display a floating toast notification.
     */
    showToast(message, duration = 2800) {
      if (!this.toastEl) return;
      this.toastEl.textContent = message;
      this.toastEl.classList.remove('hidden');

      if (this.toastTimeout) clearTimeout(this.toastTimeout);
      this.toastTimeout = setTimeout(() => {
        this.toastEl.classList.add('hidden');
      }, duration);
    }

    // =========================================================================
    // 5. EXPORT & SHARING
    // =========================================================================

    /**
     * Generates a structured Markdown comparison report.
     */
    buildMarkdownReport() {
      const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
      const labelA = this.modelA.label || 'Model A';
      const labelB = this.modelB.label || 'Model B';
      const sim = this.currentConsensus ? this.currentConsensus.similarity : calculateSimilarity(this.modelA.text, this.modelB.text);

      let md = `# Cross-Model AI Output Comparison & Consensus\n\n`;
      md += `**Date:** ${now}  \n`;
      md += `**Model A:** ${labelA} (${this.modelA.service || 'AI'})  \n`;
      md += `**Model B:** ${labelB} (${this.modelB.service || 'AI'})  \n`;
      md += `**Consensus Agreement Score:** **${sim}%**  \n\n`;

      if (this.currentConsensus) {
        md += `## 1. Executive Consensus & Divergence\n\n`;
        md += `### 🟢 Shared Consensus Points\n`;
        if (this.currentConsensus.agreementPoints.length === 0) {
          md += `*No direct 1:1 consensus points identified.*\n\n`;
        } else {
          for (const p of this.currentConsensus.agreementPoints) {
            md += `- **${p.topic}**\n`;
          }
          md += `\n`;
        }

        md += `### 🔴 Model A Unique Points (${labelA})\n`;
        if (this.currentConsensus.uniqueA.length === 0) {
          md += `*None isolated.*\n\n`;
        } else {
          for (const u of this.currentConsensus.uniqueA) {
            md += `- ${u}\n`;
          }
          md += `\n`;
        }

        md += `### 🔵 Model B Unique Points (${labelB})\n`;
        if (this.currentConsensus.uniqueB.length === 0) {
          md += `*None isolated.*\n\n`;
        } else {
          for (const u of this.currentConsensus.uniqueB) {
            md += `- ${u}\n`;
          }
          md += `\n`;
        }
      }

      md += `## 2. Unified Diff\n\n\`\`\`diff\n`;
      if (this.currentDiff && this.currentDiff.rows) {
        for (const row of this.currentDiff.rows) {
          if (row.type === 'equal') {
            md += `  ${row.lineA}\n`;
          } else if (row.type === 'modify') {
            md += `- ${row.lineA}\n`;
            md += `+ ${row.lineB}\n`;
          } else if (row.type === 'delete') {
            md += `- ${row.lineA}\n`;
          } else if (row.type === 'insert') {
            md += `+ ${row.lineB}\n`;
          }
        }
      }
      md += `\`\`\`\n\n`;

      md += `## 3. Raw Model Responses\n\n`;
      md += `### Model A: ${labelA}\n\n${this.modelA.text || '*(Empty response)*'}\n\n`;
      md += `---\n\n`;
      md += `### Model B: ${labelB}\n\n${this.modelB.text || '*(Empty response)*'}\n\n`;

      return md;
    }

    /**
     * Copy complete markdown diff report to clipboard.
     */
    async copyMarkdownReport() {
      const md = this.buildMarkdownReport();
      try {
        await navigator.clipboard.writeText(md);
        this.showToast('📋 Full comparison report copied to clipboard!');
      } catch (e) {
        this.showToast('Failed to copy to clipboard.');
      }
    }

    /**
     * Copy consensus summary only.
     */
    async copyConsensusSummary() {
      if (!this.currentConsensus) return;
      const { similarity, agreementPoints, uniqueA, uniqueB } = this.currentConsensus;
      const labelA = this.modelA.label || 'Model A';
      const labelB = this.modelB.label || 'Model B';

      let text = `Consensus Agreement: ${similarity}%\n\n`;
      text += `Shared Points:\n` + agreementPoints.map(p => `• ${p.topic}`).join('\n') + `\n\n`;
      text += `${labelA} Unique:\n` + uniqueA.map(u => `• ${u}`).join('\n') + `\n\n`;
      text += `${labelB} Unique:\n` + uniqueB.map(u => `• ${u}`).join('\n');

      try {
        await navigator.clipboard.writeText(text);
        this.showToast('📋 Consensus summary copied to clipboard!');
      } catch (e) {
        this.showToast('Failed to copy consensus summary.');
      }
    }

    /**
     * Export markdown comparison report to disk.
     */
    async exportMarkdownFile() {
      const md = this.buildMarkdownReport();
      const safeA = (this.modelA.label || 'modelA').toLowerCase().replace(/[^a-z0-9]/g, '-');
      const safeB = (this.modelB.label || 'modelB').toLowerCase().replace(/[^a-z0-9]/g, '-');
      const dateStr = new Date().toISOString().slice(0, 10);
      const suggestedName = `diff-${safeA}-vs-${safeB}-${dateStr}.md`;

      if (global.hub && global.hub.exportChatMarkdown) {
        try {
          const res = await global.hub.exportChatMarkdown(md, suggestedName);
          if (res && res.ok) {
            this.showToast(`Saved to ${res.filePath}`);
            return;
          }
        } catch (e) {}
      }

      // Browser Blob fallback
      try {
        const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = suggestedName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        this.showToast(`Saved ${suggestedName}`);
      } catch (e) {
        this.showToast('Could not save markdown file.');
      }
    }

    // =========================================================================
    // 6. PUBLIC API ENTRY POINTS
    // =========================================================================

    /**
     * Opens the Comparison Modal and auto-populates tabs.
     */
    async openComparisonModal(options = {}) {
      this.ensureModalDOM();
      await this.refreshAccounts();

      if (options.modelAId && options.modelBId) {
        this.setTabA(options.modelAId, false);
        this.setTabB(options.modelBId, false);
      } else {
        this.autoDetectSplitTabs();
      }

      this.modalEl.classList.remove('hidden');

      // Auto-extract latest responses from the selected tabs
      await this.extractResponses(this.modelA.id, this.modelB.id);

      // Focus search input
      const searchInput = document.getElementById('diff-search-input');
      if (searchInput) searchInput.focus();
    }

    /**
     * Closes the Comparison Modal.
     */
    closeComparisonModal() {
      if (this.modalEl) {
        this.modalEl.classList.add('hidden');
      }
    }
  }

  // Create singleton instance
  const instance = new DiffComparatorController();

  // Export to global window object
  const publicAPI = {
    openComparisonModal: (opts) => instance.openComparisonModal(opts),
    closeComparisonModal: () => instance.closeComparisonModal(),
    extractResponses: (idA, idB) => instance.extractResponses(idA, idB),
    computeDiff: (tA, tB) => computeLineDiff(tA, tB),
    calculateSimilarity: (tA, tB) => calculateSimilarity(tA, tB),
    generateConsensusSummary: (tA, tB, diffRes) => generateConsensusSummary(tA, tB, diffRes),
    exportMarkdown: () => instance.exportMarkdownFile(),
    copyToClipboard: () => instance.copyMarkdownReport(),
    setTabA: (id) => instance.setTabA(id, true),
    setTabB: (id) => instance.setTabB(id, true),
    setViewMode: (mode) => instance.setViewMode(mode),
    swapModels: () => instance.swapModels(),
    init: () => instance.init()
  };

  if (typeof window !== 'undefined') {
    window.DiffComparator = publicAPI;

    // Auto-init once DOM is ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => instance.init());
    } else {
      instance.init();
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      DiffComparator: publicAPI,
      lcsDiff,
      splitLines,
      splitWords,
      computeLineDiff,
      calculateSimilarity,
      generateConsensusSummary
    };
  }

})(typeof window !== 'undefined' ? window : globalThis);
