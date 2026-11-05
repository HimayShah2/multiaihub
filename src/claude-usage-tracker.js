/**
 * Claude Usage Tracker - In-Page Content Script for MultiAI Hub
 * Safely tracks 5-hour rolling limit, 7-day weekly limit, reset countdown timers,
 * model detection, and token usage inside claude.ai WITHOUT monkeypatching window.fetch.
 */

(function () {
  if (window.__CLAUDE_USAGE_TRACKER_INSTALLED__) return;
  window.__CLAUDE_USAGE_TRACKER_INSTALLED__ = true;

  let currentUsage = null;
  let isFetching = false;
  let cachedOrgId = null;
  let expanded = false;

  // Format countdown duration: "Xh Ym" or "Ym"
  function formatCountdown(targetMs) {
    if (!targetMs) return 'Not set';
    const diff = targetMs - Date.now();
    if (diff <= 0) return 'Resetting…';
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${Math.max(1, mins)}m`;
  }

  // Format local clock time: "4:30 PM"
  function formatClockTime(targetMs) {
    if (!targetMs) return '';
    try {
      const d = new Date(targetMs);
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  // Get color for percentage
  function getProgressColor(pct) {
    if (pct >= 85) return '#ef4444'; // Red
    if (pct >= 60) return '#f59e0b'; // Amber
    return '#22c55e'; // Green
  }

  // Get active organization ID
  async function getOrgId() {
    if (cachedOrgId) return cachedOrgId;
    for (const c of document.cookie.split(';')) {
      const [k, v] = c.trim().split('=');
      if (k === 'lastActiveOrg' && v) {
        cachedOrgId = v;
        return v;
      }
    }
    try {
      const res = await fetch('/api/organizations', { credentials: 'include' });
      if (res.ok) {
        const orgs = await res.json();
        if (Array.isArray(orgs) && orgs.length > 0) {
          cachedOrgId = orgs[0].uuid || orgs[0].id;
          return cachedOrgId;
        }
      }
    } catch (e) {
      // Ignore network errors
    }
    return null;
  }

  // Read model picker from Claude DOM
  function detectCurrentModel() {
    const picker = document.querySelector('[data-testid="model-selector-dropdown"]') ||
                   document.querySelector('button[aria-haspopup="menu"]');
    if (!picker) return 'Claude 3.7 Sonnet';
    const txt = (picker.getAttribute('aria-label') || picker.textContent || '').trim();
    if (txt) {
      if (/opus/i.test(txt)) return 'Claude Opus';
      if (/sonnet/i.test(txt)) return 'Claude Sonnet';
      if (/haiku/i.test(txt)) return 'Claude Haiku';
      return txt.replace(/^Model:\s*/i, '');
    }
    return 'Claude 3.7 Sonnet';
  }

  // Fetch usage from Claude's internal API
  async function fetchUsage() {
    if (isFetching) return;
    isFetching = true;
    try {
      const orgId = await getOrgId();
      if (!orgId) {
        isFetching = false;
        return;
      }

      const res = await fetch(`/api/organizations/${orgId}/usage`, { credentials: 'include' });
      if (!res.ok) {
        isFetching = false;
        return;
      }

      const data = await res.json();
      let session = null;
      let weekly = null;
      let sonnetWeekly = null;
      let opusWeekly = null;

      // Parse limits array (preferred in new Claude API)
      if (Array.isArray(data.limits)) {
        for (const entry of data.limits) {
          const val = {
            percentage: Math.round(entry.percent || 0),
            resetsAt: entry.resets_at ? new Date(entry.resets_at).getTime() : null
          };
          if (entry.kind === 'session') {
            session = val;
          } else if (entry.kind === 'weekly_all' || entry.kind === 'weekly') {
            weekly = val;
          } else if (entry.kind === 'weekly_scoped') {
            const m = entry.scope?.model?.display_name?.toLowerCase() || '';
            if (m.includes('sonnet')) sonnetWeekly = val;
            else if (m.includes('opus')) opusWeekly = val;
          }
        }
      }

      // Fallback to top-level fields (legacy format)
      if (!session && data.five_hour) {
        session = {
          percentage: Math.round(data.five_hour.utilization || 0),
          resetsAt: data.five_hour.resets_at ? new Date(data.five_hour.resets_at).getTime() : null
        };
      }
      if (!weekly && data.seven_day) {
        weekly = {
          percentage: Math.round(data.seven_day.utilization || 0),
          resetsAt: data.seven_day.resets_at ? new Date(data.seven_day.resets_at).getTime() : null
        };
      }
      if (!sonnetWeekly && data.seven_day_sonnet) {
        sonnetWeekly = {
          percentage: Math.round(data.seven_day_sonnet.utilization || 0),
          resetsAt: data.seven_day_sonnet.resets_at ? new Date(data.seven_day_sonnet.resets_at).getTime() : null
        };
      }
      if (!opusWeekly && data.seven_day_opus) {
        opusWeekly = {
          percentage: Math.round(data.seven_day_opus.utilization || 0),
          resetsAt: data.seven_day_opus.resets_at ? new Date(data.seven_day_opus.resets_at).getTime() : null
        };
      }

      // Spend / Extra Usage
      let extraUsage = null;
      if (data.spend?.enabled) {
        extraUsage = {
          used: ((data.spend.used?.amount_minor || 0) / 100).toFixed(2),
          limit: ((data.spend.limit?.amount_minor || data.spend.cap?.money?.amount_minor || 0) / 100).toFixed(2)
        };
      } else if (data.extra_usage?.is_enabled) {
        extraUsage = {
          used: ((data.extra_usage.used_credits || 0) / 100).toFixed(2),
          limit: ((data.extra_usage.monthly_limit || 0) / 100).toFixed(2)
        };
      }

      const model = detectCurrentModel();

      // Estimated messages left
      let msgsLeft = null;
      if (session) {
        const estCap = 45; // standard Sonnet ~45 msgs per 5h
        const remainingPct = Math.max(0, 100 - session.percentage);
        msgsLeft = Math.round((remainingPct / 100) * estCap);
      }

      // Estimate current thread tokens
      const textLen = document.body ? document.body.innerText.length : 0;
      const threadTokens = Math.ceil(textLen / 4);

      currentUsage = {
        orgId,
        session,
        weekly,
        sonnetWeekly,
        opusWeekly,
        extraUsage,
        model,
        msgsLeft,
        threadTokens,
        timestamp: Date.now()
      };

      // Notify parent MultiAI Hub via console message
      console.log('__CLAUDE_USAGE_PAYLOAD__:' + JSON.stringify(currentUsage));

      updateWidgetUI();
    } catch (e) {
      console.warn('[Claude Usage Tracker] Fetch failed:', e);
    } finally {
      isFetching = false;
    }
  }

  // Create or update in-page floating widget
  function ensureWidget() {
    let widget = document.getElementById('claude-usage-tracker-inpage');
    if (widget) return widget;

    widget = document.createElement('div');
    widget.id = 'claude-usage-tracker-inpage';
    widget.innerHTML = `
      <style>
        #claude-usage-tracker-inpage {
          position: fixed;
          bottom: 12px;
          right: 18px;
          z-index: 999999;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          font-size: 11.5px;
          color: #e5e5e5;
          user-select: none;
          box-shadow: 0 4px 16px rgba(0,0,0,0.35);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 8px;
          background: rgba(30, 30, 28, 0.94);
          backdrop-filter: blur(10px);
          transition: all 0.2s ease;
        }
        #claude-usage-tracker-inpage:hover {
          border-color: rgba(217, 119, 87, 0.4);
        }
        .cut-pill {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 6px 11px;
          cursor: pointer;
        }
        .cut-accent {
          color: #d97757;
          font-weight: 700;
          font-size: 13px;
        }
        .cut-progress-track {
          width: 58px;
          height: 5px;
          background: rgba(255,255,255,0.14);
          border-radius: 3px;
          overflow: hidden;
          position: relative;
        }
        .cut-progress-bar {
          height: 100%;
          border-radius: 3px;
          transition: width 0.3s ease, background 0.3s ease;
        }
        .cut-tag {
          background: rgba(255,255,255,0.08);
          padding: 2px 5px;
          border-radius: 4px;
          color: #bbb;
          font-size: 10.5px;
        }
        .cut-toggle-icon {
          color: #888;
          font-size: 10px;
          margin-left: 2px;
          transition: transform 0.2s;
        }
        .cut-card {
          border-top: 1px solid rgba(255,255,255,0.08);
          padding: 10px 12px;
          display: none;
          flex-direction: column;
          gap: 9px;
          width: 250px;
        }
        .cut-card.open {
          display: flex;
        }
        .cut-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .cut-label {
          color: #aaa;
          font-size: 11px;
        }
        .cut-val {
          font-weight: 600;
          color: #fff;
        }
        .cut-hint {
          font-size: 10px;
          color: #888;
        }
        .cut-refresh-btn {
          background: rgba(255,255,255,0.1);
          border: none;
          color: #ccc;
          border-radius: 4px;
          padding: 3px 8px;
          cursor: pointer;
          font-size: 10px;
          transition: background 0.2s;
        }
        .cut-refresh-btn:hover {
          background: rgba(217, 119, 87, 0.4);
          color: #fff;
        }
      </style>
      <div class="cut-pill" id="cut-pill-toggle" title="Click to view full Claude usage details">
        <span class="cut-accent">⚡</span>
        <span id="cut-pill-session" style="font-weight: 600;">5h: --%</span>
        <div class="cut-progress-track">
          <div id="cut-pill-bar" class="cut-progress-bar" style="width: 0%; background: #22c55e;"></div>
        </div>
        <span id="cut-pill-reset" style="color: #aaa;">Resets in --</span>
        <span id="cut-pill-msgs" class="cut-tag">-- msgs</span>
        <span class="cut-toggle-icon" id="cut-arrow">▾</span>
      </div>
      <div class="cut-card" id="cut-card-details">
        <div class="cut-row">
          <span style="font-weight: 700; color: #d97757;">Claude Usage Tracker</span>
          <button class="cut-refresh-btn" id="cut-card-refresh">⟳ Refresh</button>
        </div>
        <div class="cut-row">
          <span class="cut-label">⚡ 5-Hour Session</span>
          <span class="cut-val" id="cut-detail-session-pct">--%</span>
        </div>
        <div class="cut-progress-track" style="width: 100%; height: 6px;">
          <div id="cut-detail-session-bar" class="cut-progress-bar" style="width: 0%; background: #22c55e;"></div>
        </div>
        <div class="cut-row">
          <span class="cut-hint" id="cut-detail-session-msgs">~-- messages remaining</span>
          <span class="cut-hint" id="cut-detail-session-reset">Resets in: --</span>
        </div>

        <div class="cut-row" style="margin-top: 4px;">
          <span class="cut-label">📅 7-Day Weekly</span>
          <span class="cut-val" id="cut-detail-weekly-pct">--%</span>
        </div>
        <div class="cut-progress-track" style="width: 100%; height: 6px;">
          <div id="cut-detail-weekly-bar" class="cut-progress-bar" style="width: 0%; background: #22c55e;"></div>
        </div>
        <div class="cut-row">
          <span class="cut-hint">Weekly quota</span>
          <span class="cut-hint" id="cut-detail-weekly-reset">Resets in: --</span>
        </div>

        <div class="cut-row" id="cut-spend-row" style="display: none; margin-top: 4px;">
          <span class="cut-label">💳 Extra Spend</span>
          <span class="cut-val" id="cut-detail-spend">$0.00 / $0.00</span>
        </div>

        <div class="cut-row" style="border-top: 1px solid rgba(255,255,255,0.06); padding-top: 6px;">
          <span class="cut-hint">Model: <strong id="cut-detail-model" style="color: #ddd;">Sonnet</strong></span>
          <span class="cut-hint">Chat: <strong id="cut-detail-tokens" style="color: #ddd;">~0 tok</strong></span>
        </div>
      </div>
    `;

    document.body.appendChild(widget);

    const toggle = widget.querySelector('#cut-pill-toggle');
    const details = widget.querySelector('#cut-card-details');
    const arrow = widget.querySelector('#cut-arrow');
    const refreshBtn = widget.querySelector('#cut-card-refresh');

    toggle.addEventListener('click', () => {
      expanded = !expanded;
      details.classList.toggle('open', expanded);
      arrow.textContent = expanded ? '▴' : '▾';
    });

    refreshBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fetchUsage();
    });

    return widget;
  }

  // Update in-page widget elements
  function updateWidgetUI() {
    ensureWidget();
    if (!currentUsage) return;

    const { session, weekly, extraUsage, model, msgsLeft, threadTokens } = currentUsage;

    // Pill
    const pillSession = document.getElementById('cut-pill-session');
    const pillBar = document.getElementById('cut-pill-bar');
    const pillReset = document.getElementById('cut-pill-reset');
    const pillMsgs = document.getElementById('cut-pill-msgs');

    if (session) {
      const pct = session.percentage;
      const color = getProgressColor(pct);
      if (pillSession) pillSession.textContent = `5h: ${pct}%`;
      if (pillBar) {
        pillBar.style.width = `${Math.min(100, pct)}%`;
        pillBar.style.background = color;
      }
      if (pillReset) pillReset.textContent = formatCountdown(session.resetsAt);
      if (pillMsgs) pillMsgs.textContent = msgsLeft !== null ? `~${msgsLeft} msgs` : `${100 - pct}% left`;
    } else {
      if (pillSession) pillSession.textContent = '5h: 0%';
      if (pillBar) pillBar.style.width = '0%';
      if (pillReset) pillReset.textContent = 'Ready';
      if (pillMsgs) pillMsgs.textContent = 'Active';
    }

    // Detail card
    const dSessionPct = document.getElementById('cut-detail-session-pct');
    const dSessionBar = document.getElementById('cut-detail-session-bar');
    const dSessionMsgs = document.getElementById('cut-detail-session-msgs');
    const dSessionReset = document.getElementById('cut-detail-session-reset');

    if (session) {
      const pct = session.percentage;
      const color = getProgressColor(pct);
      if (dSessionPct) dSessionPct.textContent = `${pct}%`;
      if (dSessionBar) {
        dSessionBar.style.width = `${Math.min(100, pct)}%`;
        dSessionBar.style.background = color;
      }
      if (dSessionMsgs) dSessionMsgs.textContent = msgsLeft !== null ? `~${msgsLeft} messages left` : `${100 - pct}% remaining`;
      if (dSessionReset) {
        const clock = formatClockTime(session.resetsAt);
        dSessionReset.textContent = `Resets: ${formatCountdown(session.resetsAt)} ${clock ? '(' + clock + ')' : ''}`;
      }
    }

    const dWeeklyPct = document.getElementById('cut-detail-weekly-pct');
    const dWeeklyBar = document.getElementById('cut-detail-weekly-bar');
    const dWeeklyReset = document.getElementById('cut-detail-weekly-reset');

    if (weekly) {
      const pct = weekly.percentage;
      const color = getProgressColor(pct);
      if (dWeeklyPct) dWeeklyPct.textContent = `${pct}%`;
      if (dWeeklyBar) {
        dWeeklyBar.style.width = `${Math.min(100, pct)}%`;
        dWeeklyBar.style.background = color;
      }
      if (dWeeklyReset) dWeeklyReset.textContent = `Resets: ${formatCountdown(weekly.resetsAt)}`;
    }

    const spendRow = document.getElementById('cut-spend-row');
    const dSpend = document.getElementById('cut-detail-spend');
    if (extraUsage && spendRow && dSpend) {
      spendRow.style.display = 'flex';
      dSpend.textContent = `$${extraUsage.used} / $${extraUsage.limit}`;
    }

    const dModel = document.getElementById('cut-detail-model');
    if (dModel) dModel.textContent = model;

    const dTokens = document.getElementById('cut-detail-tokens');
    if (dTokens) dTokens.textContent = `~${(threadTokens || 0).toLocaleString()} tok`;
  }

  // Update countdown clock every second without hammering the network
  setInterval(() => {
    if (!currentUsage) return;
    if (currentUsage.session && currentUsage.session.resetsAt) {
      const pillReset = document.getElementById('cut-pill-reset');
      if (pillReset) pillReset.textContent = formatCountdown(currentUsage.session.resetsAt);
      const dSessionReset = document.getElementById('cut-detail-session-reset');
      if (dSessionReset) {
        const clock = formatClockTime(currentUsage.session.resetsAt);
        dSessionReset.textContent = `Resets: ${formatCountdown(currentUsage.session.resetsAt)} ${clock ? '(' + clock + ')' : ''}`;
      }
    }
  }, 1000);

  // Hook message sending passively to refresh usage after user sends a prompt
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      const target = e.target;
      if (target && (target.getAttribute('contenteditable') === 'true' || target.tagName === 'TEXTAREA')) {
        setTimeout(fetchUsage, 4500);
      }
    }
  }, true);

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button[aria-label*="Send"], button[data-testid*="send"]');
    if (btn) {
      setTimeout(fetchUsage, 4500);
    }
  }, true);

  // Initial fetch and regular 30s polling
  setTimeout(fetchUsage, 1200);
  setInterval(fetchUsage, 30000);
})();
