# Prompt library design

**Date:** 2026-11-27
**Feature:** A global library of reusable prompts that menu actions can link to
**Release:** 5.0.0

---

## Goal

Users keep a list of named prompts next to their menus. They can add, edit and delete prompts. Each menu action uses either a manually entered prompt or a linked library prompt. Editing a library prompt changes every action linked to it.

---

## Schema (config v4)

`CURRENT_CONFIG_VERSION` goes from 3 to 4. A new top-level array holds the library:

```json
{
  "version": 4,
  "prompts": [
    { "id": "prompt_1764200000000_x7k2q", "name": "Fit Match", "text": "Quick fit match for the job position:" }
  ],
  "menus": [ ... ],
  "globalSettings": { ... }
}
```

- `id` uses the `prompt_<timestamp>_<random>` format, matching menu and action ids. It never changes and the user never sees it.
- `name` is required, at most 50 characters, and unique without regard to case. The action dropdown shows only names, so duplicates would be ambiguous.
- `text` is required.

An action is in one of two modes:

| Mode | `promptId` | `prompt` |
|---|---|---|
| Manual | absent | the user's text |
| Linked | id of a library prompt | cached copy of the library text |

Every save rewrites the cached `prompt` on each linked action in every menu. New code reads the library text whenever `promptId` is set and ignores the cached copy. The cache exists so that a synced device still running 4.x keeps working (see "Sync with older versions").

### Validation rules added to `validateConfig`

- Each prompt has a valid id, a non-empty name of 50 characters or fewer, and non-empty text.
- No two prompts share an id or a name (case-insensitive).
- Each action has a non-empty `prompt`.
- An action with a `promptId` must match an existing library prompt.

`validateConfig(config, { allowDanglingPromptRefs })` skips only the last rule when the option is true. `getConfig` passes true, because otherwise a broken reference makes it fall back to the default config and the "(prompt missing)" handling below could never run. Save, import and export use the default (false).

### Migration v3 to v4

`migrateConfigVersion` gains a `configVersion < 4` step that adds `prompts: []` and sets `version: 4`. Existing actions stay manual. The migration does not extract duplicate prompt text into the library.

---

## Writes always validate

| Path | Today | After |
|---|---|---|
| `saveConfig` | validates, throws | unchanged |
| Migration write in `getConfig` | writes, then validates | validates first, skips the write and logs errors on failure |
| Import | validates only | migrates, then validates |
| Export | no check | validates, refuses and shows errors in the error banner |

### Forward-version guard

When `config.version` is greater than `CURRENT_CONFIG_VERSION`, `getConfig` never writes the config back. The options page shows it read-only with a banner saying a newer version of the extension wrote it. This protects the next schema change. It cannot protect installs already running 4.x.

### Storage quota

The config is one `chrome.storage.sync` item with an 8 KB per-item limit. `handleSave` already shows Chrome's raw quota error. `saveConfig` replaces it with "Configuration is too large to save (8 KB limit). Shorten or remove some prompts."

---

## Sync with older versions

A v4 config syncs to every signed-in Chrome profile. Code from 4.x treats version 4 as needing migration, finds nothing to do, and validates. Because linked actions keep a cached `prompt`, validation passes and the old version runs those actions with the text from the last save.

If someone edits a menu on a 4.x device, its options page rebuilds actions from the form and drops `promptId`. Those actions become manual with the cached text. No text is lost. We accept this.

---

## Options page

### Sidebar tabs

The "Menus" sidebar header becomes two tabs, **Menus** and **Prompts**. The sidebar gets wider to fit them.

- Menus shows the menu list and menu details, as today.
- Prompts shows the prompt list and prompt details.
- Each tab label shows the existing unsaved indicator (`menu-unsaved-indicator` style) when anything in that tab has unsaved changes.

Switching tabs calls `syncFormToConfig()` first, the same step `selectMenu` runs, so edits stay in memory. The "Edit in Prompts" and "Used by" links follow the same path. Nothing reaches storage until Save.

### Prompts tab

- The list is sorted alphabetically by name, has no drag reorder and no count limit. The quota error covers size.
- A "+" button adds a prompt.
- The detail panel has a name field, a text field and a read-only "Used by" list such as "Job Search > Fit Match". Clicking an entry switches to the Menus tab with that menu and action selected.
- Prompts reuse the per-item unsaved model (a `dirtyPrompts` set next to `dirtyMenus`) and the same Save Changes, Revert and Revert All buttons. One Save writes menus and prompts together.

### Deleting or reverting a prompt in use

Any action that would remove a prompt still referenced by actions (delete, or revert of an unsaved new prompt) opens a confirm dialog. The dialog lists the referencing menus and actions. On confirm, each of those actions switches to manual mode with the prompt text copied into `prompt`.

### Action editor

A "Manual / From library" radio pair sits above the prompt field.

| State | Shows |
|---|---|
| Manual | the prompt textarea and an "Add to Prompts" button |
| From library | a dropdown of prompt names, a read-only preview of the selected text and an "Edit in Prompts" link |
| Library empty | "From library" disabled, hint "Create prompts in the Prompts tab" |

Switching modes:

- From library to Manual prefills the textarea with the library text. The action is no longer linked.
- Manual to From library keeps the typed text in memory while the editor is open, so switching back restores it. Save discards it.

"Add to Prompts" asks for a name, creates a library prompt from the textarea text, and switches the action to that prompt.

When the user picks a library prompt and the action title is empty, the title fills with the prompt name. An existing title is left alone.

---

## Run time (`background.js`)

A single `resolvePrompt(action, config)` helper replaces the four places that build `${action.prompt} ${selectionText}`. Those are single run and Run All, each in the v3 path and the legacy path.

- `promptId` set and found: use the library text.
- `promptId` set and not found: treat as a broken reference.
- No `promptId`: use `action.prompt`.

Validation keeps broken references out of storage, so one can appear only through a hand-edited storage entry or a sync from another device. In that case:

- The context menu labels the action "Title (prompt missing)".
- Clicking it, or pressing its shortcut, opens `options.html#menu=<menuId>&action=<actionId>` with `chrome.tabs.create`. `chrome.runtime.openOptionsPage` cannot take a hash. The options page selects that menu, scrolls to the action and shows the error banner. Nothing is sent to the AI.
- Run All skips the action and logs a console warning.

No new permissions. `popup.js` and `shortcuts.js` need no changes.

---

## Tests (Playwright, existing `tests/` layout)

- The v3 to v4 migration, and migration of v1, v2 and v3 files on import.
- Validation of the prompt rules and the action rules above.
- Save, export and the migration write refuse invalid configs.
- The forward-version guard leaves a version 5 config untouched.
- Save refreshes the cached `prompt` on linked actions in every menu.
- A linked action runs with the library text, both single and Run All, and picks up a library edit.
- Delete and revert of a referenced prompt convert actions to manual.
- Mode switching in the action editor, the empty-library state, title autofill and "Add to Prompts".
- Unsaved edits survive tab switches and "Used by" or "Edit in Prompts" navigation, and the tab indicators show.
- A broken reference shows "(prompt missing)" and opens the options page.

---

## Release

- Version 5.0.0 in `manifest.json`.
- Update CHANGELOG, README and `docs/STORE_LISTING.txt` to describe the Prompts tab. The CHANGELOG notes that editing on a device still running 4.x unlinks actions.
