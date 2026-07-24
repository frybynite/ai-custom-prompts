# Claude.ai "Chat" vs "Cowork" composer toggle — attempted fix

**Status:** Resolved upstream, no extension fix needed. After reverting this
code for isolation testing (see below), the user confirmed claude.ai itself
now consistently defaults new sessions to "Chat" mode. The site-side default
that motivated this whole investigation appears to have changed server-side —
nothing in the extension was the cause, which is also why none of the DOM/
timing/navigation fixes below resolved the reported symptom: they were fixing
a real bug (toggle-matching, then toggle-click-navigates-the-page) that turned
out to be orthogonal to the actual complaint. Code stays reverted; if Claude
regresses to defaulting into Cowork again, resume from fix #4's approach
(`ensureComposerMode` as a separate pre-injection step, tab-navigation-aware).

## Symptom reported

Claude.ai now defaults new sessions into a "Cowork" workspace mode instead of
plain "Chat" mode. The extension's prompt-injection flow (open tab → find
composer input → insert text → submit) was not selecting "Chat" before typing,
and the tab was landing on/redirecting to an unexpected URL.

## What was tried, in order

### 1. Click-before-insert, same script (background.js, first attempt)
Added a `composerModeLabel: 'Chat'` field to the `claude.ai` entry in
`PROVIDERS`, and had the existing injection script (`tryInjectWithTiming`)
click a "Chat" toggle button before searching for the editor. Toggle matched
via exact `textContent === 'Chat'` on `button, [role='tab'], [role='radio']`.

**Result:** Never found the toggle. Root cause turned out to be twofold (see
below), but the first symptom was simply "not found" within a short timeout.

### 2. Decoupled polling + longer timeout
Split toggle-selection into its own polling loop (`waitForComposerMode`),
`await`ed before the insert loop starts, independent of the editor search.
Bumped the timeout from 5s to 15s on the theory that the toggle mounts later
than the composer input.

**Result:** Still not found, even at 15s, even though the user confirmed via
DevTools that the toggle (`role="radio"`, wrapped in a `radiogroup`
`data-cds="SegmentedControl"`) genuinely exists in the live DOM.

### 3. Root-caused the matching bug: icon-font ligature character
Added diagnostic logging (element counts, visible text snapshots). Determined
the toggle's outer `[role="radio"]` span contains an icon subspan
(`data-cds="Icon"`, custom font `Anthropicons-Variable`,
`font-feature-settings: "liga" 0`) immediately before the visible label text
(`<span data-surface-segment="chat">Chat</span>`). Icon fonts commonly render
their glyph via a real (often Private-Use-Area) Unicode character in the
DOM text, invisible when the font isn't loaded/pasted elsewhere — so the
radio's actual `textContent` was something like `"\uE9xxChat"`, never
strictly equal to `"Chat"`. This is why the exact-match check silently failed
100% of the time, at any timeout length — it was never a timing issue.

**Fix:** Switched matching to target Claude's own
`[data-surface-segment="chat"]` attribute (found directly on the label span,
unaffected by the icon character), falling back to a case-insensitive
`.includes()` text match if that attribute is ever renamed/removed.

**Result:** Toggle was now found and clicked immediately
(`clicked composer mode toggle: Chat` logged within the first tick). Progress,
but a new problem surfaced immediately after.

### 4. Root-caused the second bug: clicking the toggle navigates the page
After the click, the composer input (`ProseMirror` editor) was never found
again — for the full retry budget, on every attempt. The user separately
observed that opening a claude.ai project URL directly now client-side
redirects to a different route (e.g. `/project/<id>` → `/chats`), and that
this redirect happens as a result of *interacting* with the surface, not on
initial page load.

Conclusion: on claude.ai, "Chat" vs "Cowork" is not an in-place UI/state
toggle — it's a real route change to a different page/app shell. Clicking the
toggle from inside the same injected script that is concurrently polling for
the editor tears down the very document that script is querying, so the
editor search runs against a dying/replaced DOM and can never succeed. This
matches the user's report of "it doesn't end up on the same page with the
same structure — it's a totally different page."

**Fix attempted:** Split the flow into two independent phases at the
`background.js` (extension/service-worker) level, since only that layer has
access to `chrome.tabs` navigation events — a page-context injected script
cannot observe its own navigation:

1. `ensureComposerMode(tabId, provider)` — a small, standalone
   `chrome.scripting.executeScript` call that *only* finds and clicks the
   toggle (Tier 1: `data-surface-segment`, Tier 2: text-contains fallback),
   using the same "already selected" checks (`aria-checked`, `data-checked`,
   `aria-pressed`, `aria-selected`, `data-state`) to make it a no-op if Chat is
   already active. Runs immediately after the tab's title first matches the
   provider (`waitForTitleMatch`), *before* any prompt insertion begins.
2. If a click actually happened, wait for the resulting navigation to settle:
   `waitForTabComplete(tabId, 8000)` listens for `chrome.tabs.onUpdated` status
   `"complete"`, then `waitForTitleMatch` is re-run as a sanity check that the
   tab still matches the expected provider title.
3. Only once that settles does the existing `tryInjectWithTiming` script run,
   against the (now-final) post-navigation page, doing its normal editor
   search/insert/submit — with all composer-mode-toggle logic removed from it
   entirely, since it's now handled beforehand.

`ensureComposerMode` was wired in at every tab-creation site:
`openOrFocusGptTab`, `openOrFocusGptTabV2`, and the per-action tab-creation
loops in `runAllActions` / `runAllActionsV2`.

## Current status

The user re-tested after fix #4 and still sees "the wrong URL on load" — the
underlying symptom is not resolved by this change. Since three iterations of
DOM/timing/navigation fixes have not resolved the reported symptom, the code
is being fully reverted (back to the pre-session `background.js`, with
`manifest.json` version bumped to 4.0.4 as a no-op marker for this specific
test build) so the user can verify with a clean baseline whether:

- the "wrong URL on load" symptom is caused by something in this code at all
  (vs. a claude.ai product-side behavior unrelated to the extension), or
- a different/simpler intervention is needed once the actual cause is
  isolated.

## Files touched (now reverted)

- `background.js` — `PROVIDERS['claude.ai'].composerModeLabel`,
  `ensureComposerMode`, `waitForTabComplete`, and their call sites; plus the
  now-removed in-script toggle-click/poll logic inside `tryInjectWithTiming`.
- `manifest.json` — version bump (4.0.2 → 4.0.4 across several iterations).
- `CHANGELOG.md` — entries describing the above fixes.

All of the above are reverted to their pre-session (HEAD) state except the
`manifest.json` version, which stays at 4.0.4 per the user's request, to make
this specific baseline build distinguishable in testing.
