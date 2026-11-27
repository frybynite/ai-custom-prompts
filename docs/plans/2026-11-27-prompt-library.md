# Prompt library implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a global library of named prompts that menu actions can link to, so that editing a library prompt changes every linked action.

**Architecture:** A new pure module `prompt-library.js` holds every library operation (resolve, cache refresh, usage lookup, unlink, name validation, dirty diff). `config.js`, `background.js` and the options page all call it. `config.js` moves to schema v4 and validates every write. The options page gets Menus and Prompts sidebar tabs. A new `options-prompts.js` renders the Prompts tab, and `options.js` keeps save, revert, import, export and tab switching.

**Tech stack:** Chrome extension, Manifest V3, plain ES modules, Playwright tests run with `npm test` (the `chromium` channel, one worker).

**Spec:** `docs/plans/2026-11-27-prompt-library-design.md`

## Global constraints

- `CURRENT_CONFIG_VERSION` is `4`. A v4 config has a top-level `prompts: [{ id, name, text }]`.
- Prompt ids match `/^prompt_\d+_[a-z0-9]{5}$/`, generated as `prompt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`. This is the same scheme `handleAddAction` uses.
- A prompt name is trimmed, required, at most 50 characters, and unique without regard to case. Prompt text is trimmed and required.
- A linked action has `promptId` and a cached `prompt`. A manual action has `prompt` and no `promptId` key.
- Context menu label for a broken reference: `${action.title} (prompt missing)`.
- Broken-reference URL: `chrome.runtime.getURL(\`options.html#menu=${menuId}&action=${actionId}\`)`, opened with `chrome.tabs.create`.
- Quota error text: `Configuration is too large to save (8 KB limit). Shorten or remove some prompts.`
- Newer-version error text: `This configuration was saved by a newer version of the extension. Update the extension to edit it.`
- UI copy: tab labels `Menus` and `Prompts`, radio labels `Manual` and `From library`, buttons `Add to Prompts` and `Edit in Prompts`, empty hint `Create prompts in the Prompts tab`.
- Render every user-supplied string with `textContent` or `option.text`, never `innerHTML`.
- Keep the existing element ids `#save`, `#revert-changes` and `#revert-all-changes`, because existing tests use them.
- Release version is `5.0.0` in `manifest.json`.

## Review focus

1. **Single-menu revert after a prompt delete.** Deleting a prompt unlinks its actions in memory. If the user then reverts one menu, the saved copy of that menu links to the deleted prompt again. Expected: the reverted actions become manual with their cached text, and Save succeeds. The test is in Task 7.
2. **Delete while the linked action is on screen.** A user links an action, switches to Prompts, deletes that prompt and switches back. Expected: the action shows Manual with the prompt text in the textarea, and no stale dropdown value remains. The test is in Task 7.
3. **HTML in a prompt name.** A name such as `<img src=x onerror=alert(1)>` must show as literal text in the list, the action dropdown and the "Used by" list. The test is in Task 5.
4. **Stale or empty cached text in an imported v4 file.** `saveConfig` refreshes the cache before validating, so the import succeeds and storage holds the library text. The test is in Task 8.
5. **Names that clash only after trimming or case folding.** `"  fit match "` must be rejected when `"Fit Match"` exists, including in the "Add to Prompts" name modal. The test is in Task 1.

---

### Task 1: Pure prompt-library module

**Files:**
- Create: `prompt-library.js`
- Test: `tests/execution/prompt-library.spec.js`

**Interfaces:**
- Produces (all named exports of `prompt-library.js`; `Prompt` = `{id, name, text}`, `ActionRef` = `{menuId, menuName, actionId, actionTitle}`):
  - `generatePromptId(): string`
  - `findPrompt(config, promptId): Prompt | undefined`
  - `resolvePrompt(action, config): string | null`. Returns the library text if `promptId` is set and found, `null` if it is set and missing, and `action.prompt` otherwise.
  - `isBrokenPromptRef(action, config): boolean`
  - `actionMenuTitle(action, config): string`. Returns the title, with ` (prompt missing)` appended when the reference is broken.
  - `refreshCachedPrompts(config): void`. Mutates linked actions so that `prompt` equals the library text. Broken references are left as they are.
  - `findPromptUsage(config, promptId): ActionRef[]`, in menu `order` and then action `order`.
  - `findBrokenPromptRefs(config): ActionRef[]`
  - `unlinkPrompt(config, promptId, text): number`. Deletes `promptId` from referencing actions, sets `prompt = text`, and returns the count.
  - `detachMissingPromptRefs(config): number`. For each broken reference, deletes `promptId` and keeps the cached `prompt`. Returns the count.
  - `validatePromptName(name, prompts, excludeId = null): string | null`. Returns one of `'Prompt name is required'`, `'Prompt name must be 50 characters or less'` or `'A prompt named "<trimmed name>" already exists'`, or `null` when the name is valid.
  - `sortPromptsByName(prompts): Prompt[]`. Returns a new array sorted with `localeCompare(b.name, undefined, { sensitivity: 'base' })`.
  - `computeDirtyPrompts(current, saved): Set<string>`. Returns the ids that were added, have a changed name or text, or were deleted.

The module must not import `chrome.*` or `debug.js`, so the service worker and the options page can both import it.

- [ ] **Step 1: Write the failing tests.** Each test runs inside `optionsPage.evaluate(async () => { const m = await import('./prompt-library.js'); ... })` and returns plain data. Use this fixture config in every test:

```js
const cfg = {
  prompts: [{ id: 'prompt_1_aaaaa', name: 'Fit Match', text: 'Library text' }],
  menus: [
    { id: 'm2', name: 'Second', order: 2, actions: [{ id: 'a3', title: 'C', order: 1, promptId: 'prompt_1_aaaaa', prompt: 'old' }] },
    { id: 'm1', name: 'First', order: 1, actions: [
      { id: 'a1', title: 'A', order: 1, promptId: 'prompt_1_aaaaa', prompt: 'old' },
      { id: 'a2', title: 'B', order: 2, prompt: 'Manual' },
      { id: 'a4', title: 'D', order: 3, promptId: 'prompt_gone', prompt: 'cached' }
    ] }
  ]
};
```

| Test | Assertion |
|---|---|
| `PL-01 resolvePrompt` | returns `['Library text', 'Manual', null]` for actions a1, a2 and a4 |
| `PL-02 actionMenuTitle` | `'A'` for a1 and `'D (prompt missing)'` for a4 |
| `PL-03 refreshCachedPrompts` | after the call, a1 and a3 have `prompt === 'Library text'`, a2 still has `'Manual'`, and a4 still has `'cached'` |
| `PL-04 findPromptUsage` | returns `[{menuId:'m1',menuName:'First',actionId:'a1',actionTitle:'A'},{menuId:'m2',menuName:'Second',actionId:'a3',actionTitle:'C'}]` |
| `PL-05 unlinkPrompt` | returns `2`, a1 and a3 have no `promptId` key, and both have `prompt === 'Library text'` |
| `PL-06 detachMissingPromptRefs` | returns `1`, a4 has no `promptId`, a4 has `prompt === 'cached'`, and a1 still has its `promptId` |
| `PL-07 findBrokenPromptRefs` | returns exactly `[{menuId:'m1',menuName:'First',actionId:'a4',actionTitle:'D'}]` |
| `PL-08 validatePromptName` | `''` → required; `'x'.repeat(51)` → 50-char error; `'  fit match '` → `'A prompt named "fit match" already exists'`; `'Fit Match'` with `excludeId='prompt_1_aaaaa'` → `null`; `'x'.repeat(50)` → `null` |
| `PL-09 sortPromptsByName` | `['beta','Alpha','gamma']` sorts to `['Alpha','beta','gamma']`, and the input array is unchanged |
| `PL-10 computeDirtyPrompts` | for saved `[p1, p2]` and current `[p1 with changed text, p3]`, returns ids `{p1, p2, p3}`; identical arrays return an empty set |
| `PL-11 generatePromptId` | matches `/^prompt_\d+_[a-z0-9]{5}$/`, and two calls differ |

- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx playwright test tests/execution/prompt-library.spec.js`. Expected: every test fails with a module-not-found error for `prompt-library.js`.
- [ ] **Step 3: Implement `prompt-library.js`** with the signatures above. Walk `config.menus ?? []` and `menu.actions ?? []` so that a config without menus doesn't throw.
- [ ] **Step 4: Run the tests and confirm they pass.** Same command. Expected: 11 passed.
- [ ] **Step 5: Commit.** Run `git add prompt-library.js tests/execution/prompt-library.spec.js` and `git commit -m "feat: add prompt library helpers"`.

---

### Task 2: Config v4 schema, migration and validation

**Files:**
- Modify: `config.js:4` (version constant), `config.js:42-72` (`migrateConfigVersion`), `config.js:115` (`validateConfig` signature), `config.js:206` onward (`validateV3Config`), `config.js:423` (exports)
- Modify: `default-config.json`
- Modify: `tests/execution/config-migration.spec.js:53,93,135,172`, changing `toBe(3)` to `toBe(4)`
- Create: `tests/fixtures/config-helpers.js`
- Test: `tests/execution/config-migration.spec.js`, `tests/execution/config-validation.spec.js`

**Interfaces:**
- Consumes: `findPrompt` from Task 1.
- Produces:
  - `export const CURRENT_CONFIG_VERSION = 4`
  - `export function migrateConfigVersion(config): object`
  - `validateConfig(config, { allowDanglingPromptRefs = false } = {}): string[]`
  - In `tests/fixtures/config-helpers.js`:
    - `seedConfig(page, config): Promise<void>` sets storage and reloads `options.html` (`networkidle`).
    - `readStoredConfig(page): Promise<object>`
    - `v4Config({ prompts = [], actions = [] } = {}): object` returns `{ version: 4, prompts, menus: [{ id: 'menu_t', name: 'Test Menu', customGptUrl: 'https://chatgpt.com', autoSubmit: true, runAllEnabled: false, runAllShortcut: '', order: 1, actions }], globalSettings: { gptTitleMatch: 'ChatGPT', clearContext: true } }`.

- [ ] **Step 1: Write the failing tests.**
  - `MIG-05: v3 config migrates to v4 with an empty library`. Seed a v3 config with one manual action, then reload. Storage has `version === 4` and `prompts` equal to `[]`, and the action still has `prompt` and no `promptId`.
  - `MIG-06: v4 config is not rewritten`. Seed `v4Config()`, then reload. Storage deep-equals the seeded config.
  - In `config-validation.spec.js`, call `validateConfig` through `await import('./config.js')` inside `evaluate`. Each case starts from `v4Config` with one valid prompt `{id:'prompt_1_aaaaa',name:'Fit Match',text:'T'}` and one action linked to it with `prompt:'T'`. Each row checks that `errors.join('; ')` contains the text shown.

| Test | Change to the base config | Expected substring |
|---|---|---|
| `VAL-P1` | none | `errors` equals `[]` |
| `VAL-P2` | prompt `name: ' '` | `Prompt 1: Name is required` |
| `VAL-P3` | prompt `name: 'x'.repeat(51)` | `Prompt 1: Name must be 50 characters or less` |
| `VAL-P4` | prompt `text: '  '` | `Prompt 1: Text is required` |
| `VAL-P5` | second prompt named `'fit match'` | `Duplicate prompt name "fit match"` |
| `VAL-P6` | second prompt with the same id | `Duplicate prompt ID "prompt_1_aaaaa"` |
| `VAL-P7` | prompt `id: 'bad id'` | `Prompt 1: Invalid ID format` |
| `VAL-P8` | action `promptId: 'prompt_9_zzzzz'` | `references missing prompt "prompt_9_zzzzz"` |
| `VAL-P9` | same as VAL-P8, with `{ allowDanglingPromptRefs: true }` | `errors` equals `[]` |
| `VAL-P10` | action `prompt: ''` | `Prompt is required` |
| `VAL-P11` | top-level `prompts` removed (version 4) | `prompts must be an array` |

- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx playwright test tests/execution/config-migration.spec.js tests/execution/config-validation.spec.js`. Expected: MIG-05 fails on `version` (got 3), and the VAL-P cases fail.
- [ ] **Step 3: Implement the changes.**
  - Set the constant to 4.
  - Replace the `// Future migrations` comment with an `if (configVersion < 4)` step that sets `prompts: migratedConfig.prompts ?? []` and `version: 4`.
  - In `validateV3Config(config, opts)`, when `config.version >= 4`, require the `prompts` array and check each prompt with the rules and messages above. Then, for every action with a `promptId`, push `${actionLabel}: references missing prompt "${id}"` unless `opts.allowDanglingPromptRefs` is set. Keep the existing `Prompt is required` check.
  - Thread `opts` through `validateConfig`.
  - Set `default-config.json` to `"version": 4` and `"prompts": []`.
  - Export `CURRENT_CONFIG_VERSION` and `migrateConfigVersion`.
- [ ] **Step 4: Run the tests and confirm they pass.** Same command, then the full `npm test`. Expected: everything passes, including MIG-01 to MIG-04 with the updated `toBe(4)`.
- [ ] **Step 5: Commit.** Run `git add config.js default-config.json tests/` and `git commit -m "feat: config v4 with prompt library schema"`.

---

### Task 3: Guarded writes in `getConfig` and `saveConfig`

**Files:**
- Modify: `config.js:356-402` (`getConfig`, `saveConfig`)
- Test: `tests/execution/config-validation.spec.js`

**Interfaces:**
- Consumes: `refreshCachedPrompts` from Task 1, and `validateConfig` and `CURRENT_CONFIG_VERSION` from Task 2.
- Produces:
  - `getStoredConfigVersion(): Promise<number | null>`
  - `isNewerConfigVersion(version): boolean`
  - `saveConfig(config)` now refreshes the cache, validates, refuses a newer stored version, and rewrites quota errors.
  - `getConfig()` validates with `{ allowDanglingPromptRefs: true }`.

- [ ] **Step 1: Write the failing tests.**
  - `GRD-01: getConfig does not write a config from a newer version`. Seed `{ ...v4Config(), version: 5 }` and reload. Storage still has `version === 5` and deep-equals the seed.
  - `GRD-02: saveConfig refuses when storage holds a newer version`. Seed version 5, then call `saveConfig(v4Config())` through an import inside `evaluate`. It rejects with the newer-version message, and storage still has version 5.
  - `GRD-03: getConfig skips the migration write when the migrated config is invalid`. Seed a v3 config whose action has `prompt: ''`. After reload, storage still has `version === 3`.
  - `GRD-04: getConfig keeps a config with a broken prompt reference`. Seed a v4 config whose action has `promptId: 'prompt_9_zzzzz', prompt: 'cached'`. `getConfig()` returns that action and not the default config.
  - `GRD-05: saveConfig refreshes cached prompt text`. Save a v4 config whose linked action has `prompt: ''`. The stored action has `prompt === 'T'`.
  - `GRD-06: saveConfig reports quota errors in plain words`. Save a v4 config with one prompt of 9000 characters. It rejects with exactly the quota message.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx playwright test tests/execution/config-validation.spec.js -g GRD`. Expected: 6 failed.
- [ ] **Step 3: Implement the changes.**
  - In `getConfig`, when `isNewerConfigVersion(config.version)`, skip both migration and the write, then validate and return as before.
  - Otherwise migrate, validate with `{ allowDanglingPromptRefs: true }`, and write the migrated config only if it changed version and validation passed.
  - In `saveConfig`:
    1. Call `getStoredConfigVersion()` and throw the newer-version message if it is newer.
    2. Call `refreshCachedPrompts(config)`.
    3. Validate.
    4. Call `chrome.storage.sync.set`, catching any error whose message includes `QUOTA_BYTES` and throwing the quota message.
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command, then `npm test`. Expected: everything passes.
- [ ] **Step 5: Commit.** Run `git commit -am "feat: validate every config write and guard newer versions"`.

---

### Task 4: Background prompt resolution and broken references

**Files:**
- Modify: `background.js:1` (imports), `background.js:130-245` (`rebuildContextMenus`), `background.js:308-380` (click handler), `background.js:383-580` (four `${action.prompt} ${selectionText}` sites), `background.js:1037-1090` (`handleShortcutExecution`)
- Test: `tests/execution/prompt-library.spec.js` (covered by PL-01 and PL-02) and the manual check below

**Interfaces:**
- Consumes: `resolvePrompt`, `isBrokenPromptRef` and `actionMenuTitle` from Task 1.
- Produces: `openBrokenActionInOptions(menuId, actionId): Promise<void>` in `background.js`.

- [ ] **Step 1: Replace the four prompt-building sites** with `` `${resolvePrompt(action, config)} ${selectionText}` ``. Pass `config` into `executeActionV2` and `runAllActionsV2` where they don't already have it.
- [ ] **Step 2: Use `actionMenuTitle(action, config)` as the `title`** for v3 action items in `rebuildContextMenus`.
- [ ] **Step 3: Route broken references.** In the click handler and in `handleShortcutExecution`, call `openBrokenActionInOptions(menu.id, action.id)` and return before `executeAction` when `isBrokenPromptRef(action, config)` is true. In `runAllActions`, filter broken actions out before tab creation with `console.warn('[Background] Skipping action with missing prompt:', action.title)`.
- [ ] **Step 4: Run `npm test`.** Expected: everything passes.
- [ ] **Step 5: Check by hand.** Load the unpacked extension. In the service worker console, set a v4 config with one action linked to `prompt_9_zzzzz`. Then:
  - Right-click a text selection. The item reads `<title> (prompt missing)`.
  - Clicking it opens `options.html#menu=…&action=…`, and no AI tab opens.
- [ ] **Step 6: Commit.** Run `git commit -am "feat: resolve library prompts at run time and flag broken references"`.

---

### Task 5: Sidebar tabs and the Prompts tab

**Files:**
- Modify: `options.html:62-75` (sidebar header and list), `options.html:78-219` (detail panel and footer), the templates near line 224
- Modify: `options.css:389` (`.menu-sidebar` width 240px to 300px), plus new rules for `.sidebar-tabs`, `.sidebar-tab`, `.sidebar-tab.active`, `.prompt-item` and `.prompt-detail-content`
- Create: `options-prompts.js`
- Modify: `options.js` (state, `loadAndRender`, `handleSave`, `updateRevertButtons`, `attachEventListeners`)
- Test: `tests/ui/prompts-tab.spec.js`

**Interfaces:**
- Consumes: `generatePromptId`, `sortPromptsByName`, `validatePromptName`, `computeDirtyPrompts` and `findPromptUsage` from Task 1.
- Produces:
  - `initPromptsTab(ctx): PromptsTab`, where `ctx` is `{ getConfig(): object, onChange(): void, openAction(menuId, actionId): void, confirm: showConfirmModal, showError }`.
  - `PromptsTab` is `{ render(): void, selectPrompt(id: string | null): void, syncFormToConfig(): void, selectedPromptId(): string | null, setSavedPrompts(prompts): void, dirtyIds(): Set<string> }`.
  - In `options.js`: `switchTab(name: 'menus' | 'prompts'): void` and `let activeTab`.

Markup (ids fixed for tests):

```html
<div class="sidebar-tabs" role="tablist">
  <button id="tab-menus" class="sidebar-tab active" role="tab">Menus</button>
  <button id="tab-prompts" class="sidebar-tab" role="tab">Prompts</button>
  <button id="add-menu" class="btn-add-menu" title="Add Menu">+</button>
  <button id="add-prompt" class="btn-add-menu hidden" title="Add Prompt">+</button>
</div>
<div id="prompt-list" class="menu-list hidden"></div>
<!-- right panel, sibling of #menu-detail-content -->
<div id="prompt-detail-content" class="hidden">
  <input id="promptName" maxlength="50" /> <textarea id="promptText" rows="6"></textarea>
  <ul id="prompt-used-by"></ul> <button id="delete-prompt" class="btn-danger">Delete Prompt</button>
</div>
```

Move `.footer-left-buttons` (`#save`, `#revert-changes`, `#revert-all-changes`) out of `#menu-detail-content` into a `<footer id="shared-footer">` at the bottom of `.menu-detail-panel`. `#delete-menu` stays in the menu panel. Each tab label gets a `.menu-unsaved-indicator` span while that tab has unsaved changes. Hide the `#menu-count` footer on the Prompts tab.

- [ ] **Step 1: Write the failing tests** using `seedConfig` and `v4Config`.
  - `PT-01`: clicking `#tab-prompts` shows `#prompt-list` and hides `#menu-list`.
  - `PT-02`: `#add-prompt`, then filling `#promptName` `"Fit Match"` and `#promptText` `"T"`, then `#save` gives a stored `prompts` of length 1 with that name and text.
  - `PT-03`: seeded prompts `beta`, `Alpha` and `gamma` list in the order `Alpha`, `beta`, `gamma`.
  - `PT-04`: editing `#promptText` shows `.menu-unsaved-indicator` inside `#tab-prompts`. Switching to `#tab-menus` and back keeps the edited text and the indicator.
  - `PT-05`: an unsaved menu name edit, then switching to Prompts and back, keeps the edited `#menuName` value and the indicator inside `#tab-menus`.
  - `PT-06`: a name that duplicates another prompt, followed by `#save`, shows `#error-banner` containing `already exists`. Storage is unchanged.
  - `PT-07` (Review focus 3): a seeded prompt named `<img src=x onerror=window.__xss=1>` shows that exact string as the `.prompt-item` text, and `window.__xss` is undefined.
  - `PT-08`: `#prompt-used-by` lists `Test Menu > Linked` for a seeded linked action. Clicking it activates `#tab-menus` and shows `#menu-detail-content`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx playwright test tests/ui/prompts-tab.spec.js`. Expected: 8 failed (missing `#tab-prompts`).
- [ ] **Step 3: Implement the changes.**
  - Add the markup and CSS.
  - Build `options-prompts.js` against the interface above. The prompt form writes into `currentConfig.prompts` through `syncFormToConfig`.
  - Add `switchTab` in `options.js`. It calls `syncFormToConfig()` and `promptsTab.syncFormToConfig()`, toggles the visible list, panel and add button, re-renders the target tab (`loadMenuDetails(selectedMenuId)` for Menus), and calls `updateTabIndicators()`.
  - Change `handleSave` so it runs with no selected menu: sync both forms, run the menu-form checks only when `selectedMenuId` is set, then validate the whole config and save.
  - After a save, call `promptsTab.setSavedPrompts(structuredClone(currentConfig.prompts))`.
  - In `loadAndRender`, call `setSavedPrompts` with the loaded prompts.
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command, then `npm test`. Expected: everything passes, including the existing `revert-changes`, `switch-menus` and `delete-menu` specs.
- [ ] **Step 5: Commit.** Run `git add options.html options.css options.js options-prompts.js tests/ui/prompts-tab.spec.js` and `git commit -m "feat: Menus and Prompts sidebar tabs"`.

---

### Task 6: Action editor prompt source

**Files:**
- Modify: `options.html` (`#action-template` prompt `form-group`, and the modal for a text input)
- Modify: `options.js:376-470` (`syncFormToConfig`, `captureFormState`, `compareFormStates`), `options.js:785-905` (`createActionElement`, `attachActionEventListeners`), `options.js:1211-1290` (action collection in `handleSave`), `options.js:1495-1630` (modal helpers)
- Test: `tests/ui/action-prompt-source.spec.js`

**Interfaces:**
- Consumes: `PromptsTab.selectPrompt` and `switchTab` from Task 5, and `generatePromptId` and `validatePromptName` from Task 1.
- Produces: `showTextInputModal(title, label, initialValue = ''): Promise<string | null>`, where `validate(value) => string | null` runs on OK and an error message keeps the modal open.

Template replacement for the prompt `form-group`. Set each radio's `name` to `prompt-source-${action.id}` in `createActionElement`.

```html
<div class="form-group">
  <label>Prompt <span class="required">*</span></label>
  <div class="prompt-source">
    <label><input type="radio" class="action-prompt-source" value="manual" /> Manual</label>
    <label><input type="radio" class="action-prompt-source" value="library" /> From library</label>
    <span class="inline-hint library-empty-hint hidden">Create prompts in the Prompts tab</span>
  </div>
  <div class="prompt-manual">
    <textarea class="action-prompt" placeholder="Prompt to send to GPT..." rows="2"></textarea>
    <button type="button" class="btn-link btn-add-to-prompts">Add to Prompts</button>
  </div>
  <div class="prompt-library hidden">
    <select class="action-prompt-select"></select>
    <div class="action-prompt-preview"></div>
    <button type="button" class="btn-link btn-edit-in-prompts">Edit in Prompts</button>
  </div>
</div>
```

Form-state rules:
- `captureFormState` and `syncFormToConfig` record `promptId` as the select value in library mode and `''` in manual mode.
- `captureFormState` records `prompt` as `''` in library mode, so that library text edits don't mark menus dirty.
- `compareFormStates` also compares `promptId`.
- `syncFormToConfig` and `handleSave` write a manual action without a `promptId` key, and a linked action as `{ promptId, prompt: findPrompt(...).text }`.
- The required-field check covers the textarea in manual mode and the select in library mode.

- [ ] **Step 1: Write the failing tests.**
  - `APS-01`: with an empty library, the `From library` radio is disabled and `.library-empty-hint` is visible.
  - `APS-02`: choosing `From library` and selecting "Fit Match", then saving, stores `promptId` and `prompt === 'T'` on the action.
  - `APS-03`: the preview shows the in-memory library text after an unsaved edit in the Prompts tab.
  - `APS-04`: switching a linked action to `Manual` fills `.action-prompt` with the library text. Saving stores no `promptId`.
  - `APS-05`: typing `"draft"` in Manual, switching to `From library` and back shows `"draft"`.
  - `APS-06`: picking a library prompt on an action whose title was cleared to `''` sets the title to `"Fit Match"`. A title of `"Keep"` stays `"Keep"`.
  - `APS-07`: `Add to Prompts` with the name `"New One"` creates a library prompt with the textarea text, switches the action to library mode with that prompt selected, and marks both tabs unsaved.
  - `APS-08` (Review focus 5): in the `Add to Prompts` modal, the name `"  fit match "` keeps the modal open and shows `already exists`.
  - `APS-09`: `Edit in Prompts` activates `#tab-prompts` with `#promptName` equal to `"Fit Match"`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx playwright test tests/ui/action-prompt-source.spec.js`. Expected: 9 failed.
- [ ] **Step 3: Implement the template, the form-state rules, `showTextInputModal`, and the radio, select and button listeners.** Every listener ends with `checkForChanges()` and `updateTabIndicators()`. Rebuild the select options from `sortPromptsByName(currentConfig.prompts)` each time `createActionElement` runs.
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command, then `npm test`. Expected: everything passes, including `action-url-field`, `quick-fill` and `actions-per-menu`.
- [ ] **Step 5: Commit.** Run `git commit -am "feat: choose manual or library prompt per action"`.

---

### Task 7: Delete and revert with conversion to manual

**Files:**
- Modify: `options-prompts.js` (delete handler)
- Modify: `options.js:603-718` (`handleRevertCurrent`, `handleRevertAll`) and `updateRevertButtons`
- Test: `tests/ui/prompt-delete-revert.spec.js`

**Interfaces:**
- Consumes: `findPromptUsage`, `unlinkPrompt` and `detachMissingPromptRefs` from Task 1, and `getConfig` from Task 3.
- Produces: `confirmRemovePrompt(promptId): Promise<boolean>` in `options-prompts.js`. It shows the usage list and, on Yes, calls `unlinkPrompt` and removes the prompt from `currentConfig.prompts`.

Confirm dialog copy: title `Delete Prompt`. With no usage, the message is `Delete "<name>"?`. With usage, it is `"<name>" is used by:\n<Menu> > <Action>\n...\nThose actions will keep the text as a manual prompt.`

Revert rules:
- On the Prompts tab, "Revert Changes" restores the selected prompt from storage. If storage doesn't have it (a new prompt), it goes through `confirmRemovePrompt`.
- On the Menus tab, revert works as today, then calls `detachMissingPromptRefs(currentConfig)`.
- "Revert All" restores menus and prompts from storage and counts both `dirtyMenus` and dirty prompt ids.

- [ ] **Step 1: Write the failing tests.**
  - `PDR-01`: deleting an unused prompt shows `Delete "Fit Match"?`. Saving then stores `prompts` equal to `[]`.
  - `PDR-02`: deleting a prompt used by `Test Menu > Linked` shows that line in `#modal-message`. After Yes and Save, the stored action has `prompt === 'T'` and no `promptId`.
  - `PDR-03` (Review focus 2): link an action without saving, switch to Prompts, delete the prompt and switch back. The action's `Manual` radio is checked and `.action-prompt` shows `"T"`.
  - `PDR-04`: reverting a new unsaved prompt that an unsaved action links to shows the usage dialog. After Yes, the action is manual.
  - `PDR-05` (Review focus 1): seed a saved, linked action. Delete the prompt (unsaved), then on the Menus tab click `#revert-changes` and confirm. Save succeeds with no `#error-banner`, and the action is manual with `prompt === 'T'`.
  - `PDR-06`: "Revert All" after edits to one menu and one prompt restores both from storage and clears both tab indicators.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx playwright test tests/ui/prompt-delete-revert.spec.js`. Expected: 6 failed.
- [ ] **Step 3: Implement `confirmRemovePrompt` and the revert rules.**
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command, then `npm test`. Expected: everything passes, including `revert-changes.spec.js`.
- [ ] **Step 5: Commit.** Run `git commit -am "feat: unlink actions when a library prompt is removed"`.

---

### Task 8: Import, export, deep links and load warnings

**Files:**
- Modify: `options.js:1363-1457` (`handleExport`, `handleImportFile`), `options.js:217-240` (`loadAndRender`)
- Test: `tests/ui/prompt-import-export.spec.js`

**Interfaces:**
- Consumes: `migrateConfigVersion`, `getStoredConfigVersion` and `isNewerConfigVersion` from Tasks 2 and 3, and `findBrokenPromptRefs` from Task 1.

Behavior:
- Import runs `migrateConfigVersion` before shortcut normalization and validation.
- Export keeps reading the saved config through `getConfig()`, as it does today. It then runs `validateConfig` with the default strict options and refuses with `Cannot export: <errors joined by '; '>`. A strict check is needed because `getConfig` now lets broken references through.
- `loadAndRender` does three things after rendering:
  1. If `findBrokenPromptRefs(currentConfig)` isn't empty, it shows `#error-banner` with `These actions use a prompt that no longer exists: <Menu> > <Action>, ...`.
  2. If `location.hash` matches `#menu=<id>&action=<id>`, it selects that menu, scrolls the action into view and adds the `error` class to its `.prompt-library select`.
  3. If `isNewerConfigVersion(await getStoredConfigVersion())`, it shows `#warning-banner` with the newer-version message and disables `#save` and `#import-config`.
- A broken action renders in library mode with a disabled first option `(missing prompt)` selected.

- [ ] **Step 1: Write the failing tests.**
  - `PIE-01`: importing a v3 file through the `#import-file-input` change event (the pattern at `tests/ui/modal-overlays.spec.js:131-141`) and confirming stores `version === 4` and `prompts` equal to `[]`.
  - `PIE-02` (Review focus 4): importing a v4 file whose linked action has `prompt: ''` succeeds and stores `prompt === 'T'`.
  - `PIE-03`: importing a v4 file with a broken reference shows `#error-banner` containing `references missing prompt`, and storage is unchanged.
  - `PIE-04`: with a seeded broken reference, clicking export shows `#error-banner` containing `Cannot export:` and `references missing prompt`.
  - `PIE-05`: a seeded broken reference, opened at `options.html#menu=menu_t&action=a1`, shows the banner text, and the action's select has class `error` and value `''`.
  - `PIE-06`: a seeded version 5 config shows `#warning-banner` with the newer-version message, and `#save` is disabled.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx playwright test tests/ui/prompt-import-export.spec.js`. Expected: 6 failed.
- [ ] **Step 3: Implement the behavior above.**
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command, then `npm test`. Expected: everything passes, including `modal-overlays.spec.js`.
- [ ] **Step 5: Commit.** Run `git commit -am "feat: migrate on import, validate export, deep-link broken actions"`.

---

### Task 9: Release 5.0.0

**Files:**
- Modify: `manifest.json:4` (`"version": "5.0.0"`), `CHANGELOG.md`, `README.md`, `docs/STORE_LISTING.txt`

- [ ] **Step 1: Update the files.** Add a `5.0.0` CHANGELOG entry covering:
  - The Prompts tab.
  - Linked actions.
  - That editing a menu on a device still running 4.x turns that menu's linked actions into manual prompts.
  - Migration on import.

  Add a "Prompt library" section to the README after the menus section, describing the Prompts tab, the Manual and From library choice, `Add to Prompts`, and deletion behavior. Add one sentence on the library to the store listing. Run `/unslop` over the new prose.
- [ ] **Step 2: Verify.** Run `npm test`. Expected: everything passes. Then run `./build.sh`. Expected: it exits 0, and the package reports version 5.0.0.
- [ ] **Step 3: Commit.** Run `git commit -am "chore: release 5.0.0 with prompt library"`.
