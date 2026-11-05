# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Claude Usage Tracker is a browser extension (Chrome, Firefox, Electron) that monitors and displays token usage statistics for claude.ai conversations. It tracks usage across session (5-hour), weekly, and model-specific limits using data from Claude's `/usage` API endpoint.

## PR / Codex conventions

Work goes through a PR, not straight onto `main`.

1. `git switch main && git pull --rebase`
2. `git switch -c type/slug`
3. Make the change, verify it in a real browser (see below).
4. Commit, push, `gh pr create` with a conventional-commits title (`feat:`, `fix:`, `refactor:`, `perf:`, `chore:`, `docs:`, `ci:`, `build:`, `style:`).
5. Codex review loop until thumbs-up — but **check in with the user before starting it**. Open the PR,
   report the link, and wait; don't poll or trigger Codex on your own initiative.

Opening or undrafting a PR is supposed to auto-trigger Codex, but it often fails. Poll without
`--trigger` first (it costs 2 cycles and avoids a duplicate request when the auto-trigger did fire);
if that exits `no_review_in_progress`, re-run with `--trigger`. Expect to need it more often than not.

Poll: `bash common/scripts/poll-codex.sh <pr> [--trigger] [--read]`, via the Bash tool with `run_in_background: true` and a long timeout (~480000).
- `--trigger`: post `@codex review` first, retry if no 👀 ack within 30s.
- `--read`: snapshot current state (approved? comments?) and exit immediately. No polling.
- No flag: exits after 2 poll cycles if no 👀 ack (i.e. no review in progress).

React + resolve in one shot: `bash common/scripts/codex-react.sh <pr> <PRRC_id> <up|down|none>`.

React **up** on a valid finding even when accepting-by-design or deferring it; react **down** only for findings that are actually wrong. Then trigger the next pass with context: `bash common/scripts/poll-codex.sh <pr> --trigger --message="Note: ..."`. On a valid finding, consider other bugs of the same class. New comments from a pass = `current - baseline_comments` in the poll output; don't re-examine old comments.

Landing is a squash merge. To bring an open branch up to date use `git fetch origin && git merge origin/main`, not rebase — a force-push orphans Codex review threads.

Both scripts resolve the repo via `gh repo view`, so they carry between repos unchanged.

## Build & Test

Building and testing is done manually by the developer. After editing `shared/dataclasses.js`, the generated content-script twin (`content-components/ui_dataclasses.js`) must be regenerated via `node scripts/build-dataclasses.js`. Never edit the generated file directly.

Shared code lives in the `common/` git submodule ([claude-ext-common](https://github.com/lugia19/claude-ext-common), shared with Claude QoL): clone with `--recurse-submodules`. Read `common/README.md` before changing anything there: its files are loaded by both extensions, and the MAIN world, page DOM and language keys are shared between them. Commit and push changes in `common/` first, then commit the new submodule pointer here.

i18n check: `node common/scripts/check-i18n.js --tables i18n --src content-components --src popup.js --src background.js --src bg-components --src shared --src debug.js`

Linting: `npx eslint .` (or `npm run lint`). The config is the shared `common/eslint.base.cjs`: cross-file globals are derived from the manifests, `popup.html` and the background's import graph, so never add `/* global */` headers (see common/README.md, Linting).

For side-by-side browser debugging, `node common/scripts/mirror-debug.js` copies the repo into `debug\chrome`, `debug\firefox`, and `debug\electron`, each with its own `manifest.json` taken from the matching `manifest_<target>.json`, so all three can be loaded unpacked at once. Add `--watch` (or double-click `mirror-debug.bat`, or run the "Mirror Debug Folders (Watch)" VS Code task) to re-sync on every save. Syncing is incremental and prunes deleted files. `debug/` is gitignored and excluded from eslint and `web-ext build`.

These must be **copies, not links**. Chrome resolves each file's real path and refuses to serve anything rooted outside the extension folder, so a symlinked/junctioned folder loads but nothing in it works; Firefox follows a linked `manifest.json` and re-roots the extension at the repo.

### Logging

Always on, via the shared logger (`common/log/logger.js`): `Log(level?, ...args)` in content scripts and `RawLog(sender, ...args)` (wrapped per module as `Log`) in the background both write to the console and to `storage.local.debug_logs` (last 1000 entries). There is no debug mode to enable any more. View them with the shared viewer (`common/log/viewer.html`): the settings modal's "View debug logs" button (in-page overlay, works on Electron), the popup link, or the action context menu.

### Debugging in a Real Browser

Load `debug\chrome` as an unpacked extension in the normal Chrome profile, then drive that
already-running instance with the chrome-devtools MCP — the plugin runs with `--auto-connect`, so it
attaches to the existing browser instead of launching its own. That keeps you on a profile that is
already logged into claude.ai with the extension installed.

The debug folders are copies, so edits only reach them on the next sync — run `mirror-debug.js --watch`
(see above) while iterating. After a sync, reload the extension from `chrome://extensions` (and refresh
the page for content script changes) to pick the edits up.

Do not use `web-ext run` — it starts a separate browser instance with no claude.ai session, which is
useless for anything that needs to be logged in.

## Architecture

### Execution Contexts

The extension runs across three isolated contexts that communicate via message passing:

1. **Background script** (`background.js` + `bg-components/`) - Service worker (Chrome) or background script (Firefox/Electron). Handles the page's requests as reported by the fetch hook, counts tokens, fetches usage data, manages storage.

2. **Content scripts** (`content-components/`) - Injected into claude.ai pages. Each UI component is a self-managing "actor" that listens for messages from background and manages its own DOM lifecycle. Load order matters (defined in manifest).

3. **Injected page-context scripts** (`injections/`) - Run in the page's JS context (not extension context) to intercept fetch() calls, using the shared `ClaudeExtNet` helpers (`common/net/net.js`, loaded first in MAIN; versioned, the newest copy of either extension wins, see common/README.md). `injections/request-hook.js` is how the tracker sees the page's requests on **every** platform (there are no webRequest observers): it posts `claudeUsageTrackerRequest` messages that `content-components/request_relay.js` forwards to the background's `interceptedRequest`/`interceptedResponse` handlers, which call `onBeforeRequestHandler`/`onCompletedHandler` (the completion POST arrives with its body already parsed). New triggers go in its URL lists. The SSE watcher also reports via `window.postMessage`, to `sse_bridge.js`.

### Background Components

- `bg-components/claude-api.js` - `ClaudeAPI` and `ConversationAPI` classes for HTTP calls to claude.ai endpoints. `ClaudeAPI(orgId, fetchImpl)` is container-agnostic — `fetchImpl` is supplied by the active `ContainerStrategy` (see Multi-account & Containers)
- `bg-components/container-strategy.js` - Owns **all** platform/container logic behind one boundary (see Multi-account & Containers)
- `bg-components/tokenManagement.js` - Token counting using o200k_base tokenizer, `TokenStorageManager` for org tracking (TTL'd `knownOrgsV2` set of recently-seen orgs)
- `bg-components/utils.js` - `CONFIG` object (thresholds, model weights, estimated caps), `StoredMap` (async storage wrapper with TTL), logging utilities
- `bg-components/electron-compat.js` - Electron notification compatibility

### Content Script Components (load order)

1. `common/i18n/all.js`, `i18n/all.js`, `common/i18n/i18n-core.js` - string tables (the `all.js` bundles are generated from the `<lang>.js` files) and `localize()` (see Localization)
2. `common/ui/components.js`, `common/ui/cards.js` - the shared UI kit (`ClaudeModal`, `createClaude*` controls, `createClaudeTooltip`, `createLanguageSelect`, `isMobileLayout`) and notification cards (`FloatingCard`, `initNotificationCards`)
3. `content_utils.js` - Foundation: logging, `sendBackgroundMessage()`, DOM helpers, color constants, `CONFIG` reference, `ProgressBar`. Also migrates the old language override (`localeReady`) and persists `lastLang` to storage
4. `electron_reciever.js` - Electron bridge: forwards intercepted request events to background
5. `ui_dataclasses.js` - **Generated file** from `shared/dataclasses.js`. `UsageData` and `ConversationData` classes
6. `notification_card.js` - the settings modal (`showSettingsModal`, opened by the `ut:toggleSettings` event), the version/rate cards via `initNotificationCards`, and the donation milestone card
7. `usage_ui.js` - `UsageUI` actor: sidebar progress bars + chat area quota display
8. `length_ui.js` - `LengthUI` actor: conversation length, message cost, estimated messages remaining

### Localization

UI strings use the shared i18n in `common/i18n/` (see `common/README.md`), in the 10 languages claude.ai supports (`en` base/fallback, plus `fr, de, hi, id, it, ja, ko, pt-BR, es`). Tracker strings are the dotted-key tables in `i18n/<lang>.js` (`en.js` is the source of truth; every key goes into all 10); `shared.*` keys belong to common and must not be defined here. Manifests, the popup and background load the generated `i18n/all.js` (and common's `common/i18n/all.js`), not the per-language files: edit those, then run `node common/scripts/build-i18n.js` and commit the bundle (`mirror-debug.js` rebuilds before every sync; `check-i18n.js` flags a stale bundle). The main entry point is `localize(key, vars)`. The language is resolved synchronously from claude.ai's localStorage, **shared with Claude QoL**: the `claude_ext_language` override (the settings modal's language select), then the account locale cache `claude_ext_locale_cache` (refreshed after 24h by `refreshAccountLocale()` from `applyLocale()`, and on a language change by `common/i18n/account-locale-watcher.js` in MAIN, which reads the PUT body; claude.ai reloads the page itself), then `navigator.language`. `applyLocale()` persists the result as `lastLang` in `browser.storage.local`: the popup (`pinLocale(lastLang)`) and background (`translate(lastLang, key)`, from side-effect imports of the tables and core) can't see claude.ai's localStorage. Context-menu titles are intentionally left in English.

### Data Flow

When a user sends a message: the fetch hook reports the POST → background captures a usage snapshot → response arrives → background fetches fresh `/usage` data + conversation metrics → pushes `updateUsage` and `updateConversationData` messages to content scripts → UI actors update their displays.

### Key Data Classes (`shared/dataclasses.js`)

- **`UsageData`** - Usage percentages per limit type (session, weekly, sonnetWeekly, opusWeekly) with reset timestamps. Key methods: `getActiveLimits()`, `getMaxedLimits()`, `getLimitingFactor()`, `getEstimatedTokensRemaining()`.
- **`ConversationData`** - Conversation metrics: length, cost, futureCost, cache info, model.

### Platform Differences

- **Chrome**: Service worker with `type: "module"` for background script
- **Firefox**: Background uses `scripts` array (no module support), incognito `not_allowed`
- **Electron**: No native WebRequest API, which no longer matters: request observation is the MAIN-world fetch hook everywhere

### Multi-account & Containers

All platform/container reasoning lives in **one boundary**, `bg-components/container-strategy.js`. A single `ContainerStrategy` is selected once at startup (`initContainerStrategy()`) and reached via `getStrategy()`; everything else is container-agnostic. The strategy owns:

- **transport** — `fetch(ctx, url, options)`; `ctx` is an opaque per-account token only the producing strategy understands
- **discovery** — `listAccounts() → [{ orgId, ctx }]`
- **active org** — `activeOrgForTab(tab)`
- **API construction** — `apiFor(ctx, orgId)` / `apiForTab(tab, orgId)` / `apiForRequest(details, orgId)`, each returning a `ClaudeAPI` bound to that account's `fetchImpl`

Four implementations:
- **Chrome / Electron** (base `ContainerStrategy`) — plain background `fetch`; one profile = one account.
- **Firefox** — `ctx = { cookieStoreId }`. `init()` registers the blocking `webRequest` `X-Container` cookie injector/redirector; discovery enumerates `contextualIdentities` (open **and** closed containers) reading each store's `lastActiveOrg` cookie.
- **Brave** — `ctx = { tabId }`. Brave hides containers from extension APIs (no `cookieStoreId`, one cookie store, background fetch pinned to the default container), so claude.ai fetches are **proxied through the originating tab's content script** (which runs in the container); the content script's `proxyFetch` handler does the fetch and returns a base64 body rebuilt into a `Response`. Discovery = open claude.ai tabs ∪ TTL'd known-orgs.

**The new RPC endpoints (`/claudeai-rpc/…`) reject background requests** with 403 "origin not allowed"; the legacy `/api/` endpoints don't check `Origin`, which is the only reason background fetches work today. Planned, not built until the legacy endpoints go away: Chrome/Firefox keep background fetches plus a rule rewriting `Origin: https://claude.ai` on the extension's own RPC requests (tested on Chrome: a `declarativeNetRequestWithHostAccess` session rule turns the 403 into 200); Electron (no DNR or blocking webRequest) and probably Brave proxy through the page's MAIN world. Both sit behind `ContainerStrategy.fetch`.

Strategy selection: `isElectron` → base; `browser.contextualIdentities` → Firefox; reported/persisted `isBrave` → Brave; else Chrome. The content script detects Brave via `navigator.brave.isBrave()` and reports it (`reportBrave` → `setBrave()`, persisted as `isBrave`); this signal **only** picks the strategy. The popup (`getPopupUsageData`) renders accounts that can't currently be fetched (e.g. a Brave container with no open tab) as an "open a tab" row rather than hiding them.

### Prompt Caching Model

The caching algorithm in `getCachingInfo` (`bg-components/claude-api.js`) models how claude.ai's prompt caching actually works:

- **Cache anchors** are at the end of **user messages**, set when an assistant response is generated (including regenerations)
- **TTL is 1 hour**, refreshed when read (when any subsequent prompt includes the anchor in its prefix)
- **An anchor is alive** if there's an unbroken chain of <1h gaps (between assistant messages) from it to now
- **Cost benefit**: everything before the latest active anchor on the current trunk is cached at reduced rate
- **Only assistant `created_at` timestamps matter** — user message timestamps are irrelevant (always within seconds of their first assistant reply)
- **Off-trunk activity** (regenerations on side branches) can keep trunk ancestors' anchors alive
- **`isNewMessage=true`**: the latest user message's anchor can't cache itself — it's excluded from candidates

The function has two paths:
- **Fast path**: last trunk assistant <1h from now → latest candidate human is the boundary
- **Slow path**: trace recent off-trunk assistant leaves back to trunk ancestors, verify chain has no >1h gaps

`getCachingInfo` returns **two** boundaries from one analysis — `now` (prices this message; drops the just-sent human when `isNewMessage`) and `next` (prices the following message; every trunk human is a candidate). `getInfo` walks the trunk once, accumulating both the current and future figures side by side, and partitions messages into three contiguous groups by the two boundaries so each is tokenized exactly once. It does **not** call itself; a previous version recursed with `isNewMessage=false` purely to derive `futureCost`.

### Fixed prompt costs

Every conversation is priced on top of the merged-experience system prompt, for every org (legacy accounts included, by decision): `CONFIG.SYSTEM_PROMPT_TOKENS` (behavior text, the 60 built-in tool schemas, skills, trailing text; ~95K in the current tokenizer), plus `CONFIG.FEATURE_PROMPT_TOKENS` for the settings that add sections and tools (memory, chat search, inline visuals; flags from the bootstrap via `getAccountSettings`, because `/api/account` doesn't show the memory switches) and `PREFERENCES_SECTION_TOKENS` when preferences are set. All of it sits in the cached prefix. Tool definitions are part of it, not sent per request, so nothing counts request-body tools. Measurements and method: claude-ext-common `scripts/bard/README.md`, "Fixed overhead, current variant".

### Context windows

The length strip shows the conversation out of the next message's context window (`ConversationData.getContextWindow`, for the picker's model; the window is desktop-only, the tooltip also gives the compaction point), and `isLong` warns at `WARNING.LENGTH_FRACTION` (75%) of it. `CONFIG.CONTEXT_WINDOWS` has two columns per model: `chat` from the help article's "Chat with Claude" table (plain chats can't be measured), and `workspace` measured on workspace-upgraded chats (the session's `get_context_usage` `maxTokens` / `autoCompactThreshold` after the picker's `set_model`, 2026-10-09). They differ: the picker sends plain IDs, never `[1m]`, so the 4.6 models get 200K on upgraded chats, and Sonnet 5/5.5 and Haiku 5.5 get 500K there (1M on `/code`). On an upgraded chat, a reading from its own session (`sessionContext`) beats the table.

### Compaction

`getInfo` prices only what follows the trunk's latest compaction boundary, plus the summary that replaced everything up to and including it. A pre-merge compaction is the message carrying `compaction_summary` (its text is tokenized). A merged-experience one is a **divider**: an assistant message with no content whose parent is the turn's reply (`isCompactionDivider`), priced at the constant `CONFIG.COMPACTION_SUMMARY_TOKENS`. Its real size (`CompactionDivider.post_tokens`) exists only in the new API, which rejects the background's origin; the observed sizes vary too little for reading it to be worth the machinery. The divider lands on top of the turn's reply, so the settle and the pass use the reply (`effectiveLeaf`), not the divider.

### The Authoritative Pass

`runAuthoritativePass` (`background.js`) is the single builder of a settled `ConversationData`, including profile and tool tokens — callers never patch the result. On legacy accounts its trigger is claude.ai's post-message tree GET in `onCompletedHandler`, which fires ~0.2s after the stream ends; that GET completing is proof the reply is in the tree, so the pass needs no staleness check. Triggering it from the completion stream instead was tried and reverted: it bought ~200ms on an update nobody sees (the SSE provisional already lands at ~50ms and converges exactly) and cost a second trigger source, a stale-tree retry, a dedupe window and two race bugs.

Merged-experience accounts make neither that GET nor a completion stream, so there the trigger is the turn settling on the page's `StreamTimeline` (`injections/request-hook.js` `watchTimeline` -> `turnSettled` -> `onTurnSettled`), with the settled assistant message id as `expectedTurn` (null if a stream reconnect hid it). That is the one trigger those accounts have, so the costs the revert above avoided are paid on purpose and kept small: `ConversationAPI.getSettledTree` reads the tree with `consistency=strong` and re-reads briefly until the leaf is the expected turn, and `queueAuthoritativePass` collapses stream triggers per conversation **and** turn, so a fast next turn queues rather than being dropped while a pass waits.

Measured with all extensions disabled, claude.ai issues exactly **one** such GET per message, plus one on page load (`consistency=eventual` vs `strong`). A second one does appear in practice — it is **Claude QoL's** TTS interceptor fetching the same URL shape — and `authoritativeInFlight` collapses it, since overlapping tree GETs are always about the same message.

**Workspace-upgraded chats** run on a real Claude Code session (`cse_…`), and their exact context size is read from it rather than estimated. The session id exists only in the stream snapshot's `WorkspaceUpgradeState` extra, so `request-hook.js` records it and the settle carries it as `sessionId`. The pass hands it to `getInfo`, whose `getContextUsage` sends Claude Code's `get_context_usage` control request through the CCR events API (`/v1/code/sessions/<cse>/events`) and polls the event log for the answer (0.6s warm, ~4s if the container wakes, 10s cap, estimate on any failure). That API refuses the extension's origin (the background's POST gets 401 "Credential is invalid", though its GETs work), so the call goes through the tab: `ContainerStrategy.pageFetchFor` → the content script's `proxyFetch` (Firefox: `content.fetch`). Each call adds a pair of events to the session's permanent log, so `getInfo` makes it only when the settled pass passes a session: never on load, branch switch or a timer. The pass sends the usage refresh before `getInfo`, so only the conversation figures wait on it.

`pendingRequests` is two layers: outer key the conversation, inner key the turn's assistant uuid taken from `turn_message_uuids.assistant_message_uuid` in the request body (present on `/completion` and `/retry_completion`, and equal to the tree's `current_leaf_message_uuid`). Entries expire by TTL and are marked `settled` rather than deleted, so a repeat pass prices identically without double-counting side effects.

## Code Conventions

- Background scripts and `shared/` use ES6 modules (`import`/`export`). Content scripts use plain script mode with globals.
- ESLint (`eslint.config.js` → `common/eslint.base.cjs`) uses `sourceType: 'script'` for content scripts and `sourceType: 'module'` for background/shared; dev tooling (`scripts/`, `*.mjs`, `*.cjs`) isn't linted.
- Message handlers in background use `messageRegistry.register()` pattern.
- Storage uses `StoredMap` wrapper (supports TTL) rather than raw `browser.storage.local`.
- `browser` API (from browser-polyfill) is used everywhere, not `chrome`.
