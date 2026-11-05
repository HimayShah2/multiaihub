# TODO

Working tracker. Gitignored, like CLAUDE.md — local notes, not a shipped artifact.

Last updated 2026-08-20.

## Open - code

- **N. Mobile title-stats anchor may have the same 6px drift.** `getMobileTitleAreaAnchor` sets
  `paddingLeft: headerRow padding + 6`, the same constant the desktop anchor used before it was
  switched to measuring. claude.ai's title-button restyle that broke desktop alignment probably
  moved this too. Not changed: under Chrome viewport emulation (390x844, touch) the title stats do
  not mount at all - `isMobileView()` returns true and the header exists, but the element is absent,
  so there was nothing to measure. Either the mobile anchor's `:scope > .overflow-y-auto` scroller
  lookup does not match in emulation, or mobile mounting is separately broken. Needs a real device
  or a closer look before touching.


- **H. Tool tokens vanish from the cost once the pending entry expires.** *(deferred, not blocked)*
  `pendingRequests` lives 10 minutes, `conversationCache` 60. Any authoritative pass after that
  window - a page reload is enough - finds no pending entry, so `isNewMessage` is false, no
  `toolTokens` reach `getInfo`, and the recomputed cost drops by the whole tool block. Observed
  live: **30,650 credits -> 50** on reloading a conversation 13 minutes after its last message, and
  the low figure is then written back to the cache. Not a regression (the pre-PR code deleted the
  entry on first use and had the same hole) but the number is wrong: tools *are* re-sent with the
  next message, so 30,650 is the truth.

  **Intended fix:** persist the last known `toolTokens` per conversation with a longer TTL, and
  invalidate it when the tool set changes. The invalidation hook already exists - toggling a tool
  writes `PATCH /api/account/settings`, which `onBeforeRequestHandler` already intercepts and which
  already calls `invalidateAccountSettings`.

  **Investigated 2026-08-20, all verified live:**
  - `/api/organizations/{org}/mcp/remote_servers/{uuid}/tools` returns real definitions per server,
    each carrying `enabled_key` and `always_approved_key`. No token counts anywhere.
  - `/api/account` -> `settings.enabled_mcp_tools` is a **map** (122 entries here) keyed by exactly
    those `enabled_key` values, including `local:Filesystem:*` and `local:Claude in Chrome:*`.
    Confirmed by toggling one tool to Blocked and watching the PATCH, then restoring it. Note this
    is a permission tri-state in the UI (Always allow / Needs approval / Blocked), not on-off.
  - So the enabled tool set *is* reconstructable in principle.

  **Decision: do NOT reconstruct.** It needs a GET per MCP server, plus handling built-in widgets
  (~23 of the 30 in a real body, `{type, name}` only, near-free) and first-party servers such as
  `visualize` that never appear in `remote_servers` at all, plus staying in sync with however
  claude.ai assembles the list. The request body is exact and free. Recorded so nobody
  re-investigates: the data exists, the cost of using it is the problem.


## Triaged - no action

- **L. Pass can resolve a different leaf than the one that triggered it.** *(Codex, P2, accepted)*
  `runAuthoritativePass` fetches usage before the tree, so there is a few-hundred-ms window between
  the tree GET that triggered it and our own `getData(true)`. Switch branches inside that window and
  `current_leaf_message_uuid` is the newly selected leaf, not the generation that triggered the
  pass: the exact pending lookup misses, `isNewMessage` goes false, and that message's tool/model
  data and lifetime-token accounting are skipped for good. Real, but needs a branch-switch click
  within half a second of a reply landing. No clean fix - `onCompleted` hands us no response body,
  so the triggering leaf cannot be captured; the only option is falling back to the newest unsettled
  entry, which puts back the newest-wins fuzziness the per-turn keying removed. Same family as F.

- **B.** `lastToolDefinitions` kept - it is what keeps tool pricing alive across a **branch switch**,
  the one path that deletes `conversationCache`. The comment now says so.
- **F.** Lifetime-token accounting under a rapid double-send. Not achievable with a tree-diff
  design; feeds the donation milestone only.
- **G.** `card.api_key_label` orphaned in 10 locales. Harmless dead string.
- **M. Tool tokens counted locally, not through the count-tokens API.** *(Codex, P2, accepted)*
  With an API key configured, `countTextLocal` at request time bypasses `TokenCounter.countText`,
  so the tool component stays an estimate. Deliberate: the old code awaited `countText` per tool
  inside `getInfo`, i.e. **30 sequential round trips to api.anthropic.com per pass** for API-key
  users. Following the suggestion would restore those and move them onto the webRequest path.
  Counting locally also makes the provisional and the settled value agree on tools, which they did
  not before. No endpoint returns token counts (see H), so batching is the only alternative and it
  needs H's invalidation story for marginal accuracy on one component.

## Open — process

- ~~**I. PR #81 review loop.**~~ **Done** - Codex approved (thumbs up) after four passes and nine
  commits. Findings across the passes: prefix-vs-group counting, per-turn keying x2, thread
  pagination, legacy-shape migration, bucket pruning, bucket cap, and the local tool counting
  accepted as a deliberate trade. PR is OPEN and MERGEABLE, awaiting your merge.

- **J. Claude QoL refetches the whole message tree.** *(other repo)*
  `Claude-Toolbox/content/main/tts-interceptor.js:15` fetches
  `?tree=True&rendering_mode=messages&render_all_tools=true`, which is the exact URL shape the
  Usage Tracker's `onCompleted` filter matches — so QoL's TTS setup makes the Usage Tracker run a
  redundant authoritative pass. Harmless now (the in-flight check collapses it), but it is
  incidental coupling between two extensions and worth knowing about on the QoL side.

- **K. Firefox and Electron builds untested** for PR #81 - deliberately skipped. All verification
  was Chrome-only, via the `debug\chrome` unpacked build. The changes are background/shared code
  with no platform-specific API use; the residual risk is Firefox's background running as a
  plain script rather than a module.

## Done (2026-08-20)

The four deferred items this all started from, plus what came out of the review:

1. ✅ **4× tree refetch per `getInfo`** — `getData` memoized per shape; the recursion that caused
   most of it is gone.
2. ✅ **`processResponse` running twice** — root cause was Claude QoL's tree fetch, *not* claude.ai,
   which issues exactly one GET per message. Collapsed by the in-flight check.
3. ✅ **The two passes disagreeing → visible cost flicker** (30,650 → 53,510 → 22,910). One pass,
   one builder.
4. ✅ **Profile tokens charged at full price.** Now priced as cached prefix; tool definitions stay
   full price because claude.ai appends them to the current prompt.
5. ⊘ **"Invalid API key"** — retracted, never real. The `debug\chrome` build has its own extension
   ID and therefore its own empty `storage.local`.

Also done: API key placeholder (`2c8b755`); Codex review tooling ported from spicywriter; `RawLog`
no longer hollows out nested objects; `pendingRequests` keyed per turn; the SSE-triggered
authoritative pass reverted in favour of the single tree-GET trigger.

From the over-build read-through (`fdc2771`): **A** the cached prefix is no longer tokenized
twice when the two boundaries coincide; **C** the synthetic turn key now logs a warning instead
of degrading silently; **D** `PENDING_BUCKET_MAX` dropped, the TTL prune already bounds the
bucket; **E** the `profileTokensCache` comment now gives the real reason (a GET plus a
`countText` per message, the latter a network round trip when an API key is set) - the cache
itself stays.

## Pointers

- Plan file: `~/.claude/plans/cuddly-cuddling-garden.md`
- PR: https://github.com/lugia19/Claude-Usage-Extension/pull/81
- Review loop: `scripts/poll-codex.sh`, `scripts/codex-react.sh` (see CLAUDE.md)
