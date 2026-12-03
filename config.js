import { debugLogSync as debugLog } from './debug.js';
import { findPrompt, stripLinkedActionPrompts } from './prompt-library.js';

// ====== CONFIG VERSION ======
const CURRENT_CONFIG_VERSION = 4;

// ====== LOAD DEFAULT CONFIG ======
let DEFAULT_CONFIG = null;

async function loadDefaultConfig() {
  if (DEFAULT_CONFIG) return DEFAULT_CONFIG;

  try {
    const response = await fetch(chrome.runtime.getURL('default-config.json'));
    DEFAULT_CONFIG = await response.json();
    return DEFAULT_CONFIG;
  } catch (e) {
    console.error('[Config] Failed to load default config:', e);
    // Fallback to hardcoded minimal config (V3 format)
    return {
      version: CURRENT_CONFIG_VERSION,
      prompts: [],
      menus: [
        {
          id: `menu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: "Send to ChatGPT",
          customGptUrl: "https://chatgpt.com",
          autoSubmit: true,
          runAllEnabled: false,
          runAllShortcut: "",
          order: 1,
          actions: []
        }
      ],
      globalSettings: {
        gptTitleMatch: "ChatGPT",
        clearContext: true
      }
    };
  }
}

// ====== CONFIG MIGRATION ======
function migrateConfigVersion(config) {
  // If no version, assume version 1 (old format before versioning)
  const configVersion = config.version || 1;

  // Already at current version, no migration needed
  if (configVersion === CURRENT_CONFIG_VERSION) {
    return config;
  }

  debugLog(`[Config] Migrating from v${configVersion} to v${CURRENT_CONFIG_VERSION}`);

  let migratedConfig = { ...config };

  // Migration from v1 to v2
  if (configVersion < 2) {
    migratedConfig.version = 2;
    // v1 had no version field, v2 adds it at root level
    // Structure is otherwise compatible
  }

  // Migration from v2 to v3
  if (configVersion < 3) {
    migratedConfig = migrateV2toV3(migratedConfig);
  }

  // Migration from v3 to v4: add the prompt library
  if (configVersion < 4) {
    migratedConfig = { ...migratedConfig, prompts: migratedConfig.prompts ?? [], version: 4 };
  }

  // Future migrations will go here:
  // if (configVersion < 5) { ... }

  debugLog(`[Config] Migration complete to v${CURRENT_CONFIG_VERSION}`);
  return migratedConfig;
}

// ====== V2 TO V3 MIGRATION ======
function migrateV2toV3(v2Config) {
  debugLog('[Config] Migrating V2 → V3: Converting single menu to multi-menu format');

  // Generate unique ID for the menu
  const menuId = `menu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Extract V2 global settings
  const v2Global = v2Config.globalSettings || {};
  const v2Actions = v2Config.actions || [];

  // Create single menu from V2 data
  // Note: Shortcuts are preserved as-is. V2 already used Chrome format (Ctrl, Alt, Shift, Meta).
  // Any legacy Mac symbols (⌃, ⌥, ⇧, ⌘) will be automatically normalized to Chrome format
  // when shortcuts are loaded/displayed via convertShortcutForDisplay and extractRawShortcut.
  const menu = {
    id: menuId,
    name: v2Global.contextMenuTitle || "Send to ChatGPT",
    customGptUrl: v2Global.customGptUrl || "https://chatgpt.com/g/g-<<YOUR CUSTOM GPT URL>>",
    autoSubmit: v2Global.autoSubmit !== false, // Default true
    runAllEnabled: v2Global.runAllEnabled || false,
    runAllShortcut: v2Global.runAllShortcut || "",
    order: 1,
    actions: v2Actions
  };

  // Create V3 config
  const v3Config = {
    version: 3,
    menus: [menu],
    globalSettings: {
      gptTitleMatch: v2Global.gptTitleMatch || "ChatGPT",
      clearContext: v2Global.clearContext !== false // Default true
    }
  };

  debugLog(`[Config] V2 → V3 migration complete: Created menu "${menu.name}" with ${v2Actions.length} actions`);
  return v3Config;
}

// ====== VALIDATION ======
function validateConfig(config, opts = {}) {
  const errors = [];

  // Validate structure
  if (!config || typeof config !== 'object') {
    return ['Configuration must be an object'];
  }

  // Log version (warn if missing, but don't fail validation)
  const configVersion = config.version || 1;
  debugLog(`[Config] Validating config v${configVersion}`);

  // V3 validation (multi-menu format)
  if (configVersion >= 3) {
    return validateV3Config(config, opts);
  }

  // V2 validation (legacy single-menu format)
  // Global settings validation
  if (!config.globalSettings) {
    errors.push('Missing globalSettings');
  } else {
    const ALLOWED_URL_PREFIXES = ['https://chatgpt.com', 'https://gemini.google.com'];
    if (!ALLOWED_URL_PREFIXES.some(prefix => config.globalSettings.customGptUrl?.startsWith(prefix))) {
      errors.push('Custom GPT URL must start with https://chatgpt.com or https://gemini.google.com');
    }
    if (!config.globalSettings.gptTitleMatch?.trim()) {
      errors.push('GPT Title Match is required');
    }
    if (!config.globalSettings.contextMenuTitle?.trim()) {
      errors.push('Context Menu Title is required');
    }
    if (typeof config.globalSettings.clearContext !== 'boolean') {
      errors.push('clearContext must be true or false');
    }
    if (typeof config.globalSettings.autoSubmit !== 'boolean') {
      errors.push('autoSubmit must be true or false');
    }
  }

  // Actions validation
  if (!Array.isArray(config.actions)) {
    errors.push('actions must be an array');
  } else if (config.actions.length > 0) {
    // Only validate individual actions if there are any
    config.actions.forEach((action, index) => {
      if (!action.id || !/^[a-zA-Z0-9_-]+$/.test(action.id)) {
        errors.push(`Action ${index + 1}: Invalid ID format (alphanumeric, dash, underscore only)`);
      }
      if (!action.title?.trim()) {
        errors.push(`Action ${index + 1}: Title is required`);
      }
      if (!action.prompt?.trim()) {
        errors.push(`Action ${index + 1}: Prompt is required`);
      }
      if (action.shortcut && action.shortcut.trim()) {
        // Accept both PC key names and Mac symbols
        const validShortcutPattern = /^(Ctrl|Alt|Shift|Meta|⌃|⌥|⇧|⌘)(\+(Ctrl|Alt|Shift|Meta|⌃|⌥|⇧|⌘))*\+.+$/;
        if (!validShortcutPattern.test(action.shortcut)) {
          errors.push(`Action ${index + 1}: Invalid shortcut format (must include modifier keys)`);
        }
      }
      if (typeof action.enabled !== 'boolean') {
        errors.push(`Action ${index + 1}: enabled must be true or false`);
      }
      if (typeof action.order !== 'number') {
        errors.push(`Action ${index + 1}: order must be a number`);
      }
    });

    // Check for duplicate IDs
    const ids = config.actions.map(a => a.id);
    const duplicateIds = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (duplicateIds.length) {
      errors.push(`Duplicate action IDs: ${[...new Set(duplicateIds)].join(', ')}`);
    }

    // Check for duplicate shortcuts (among enabled actions only)
    const enabledShortcuts = config.actions
      .filter(a => a.enabled && a.shortcut?.trim())
      .map(a => a.shortcut);
    const duplicateShortcuts = enabledShortcuts.filter((s, i) => enabledShortcuts.indexOf(s) !== i);
    if (duplicateShortcuts.length) {
      errors.push(`Duplicate shortcuts: ${[...new Set(duplicateShortcuts)].join(', ')}`);
    }
  }

  return errors;
}

// ====== V3 VALIDATION ======
function validatePrompts(config) {
  const errors = [];
  if (!Array.isArray(config.prompts)) {
    errors.push('prompts must be an array');
    return errors;
  }

  const ids = new Set();
  const names = new Set();
  config.prompts.forEach((prompt, index) => {
    const label = `Prompt ${index + 1}`;
    if (!prompt.id || !/^prompt_[a-zA-Z0-9_-]+$/.test(prompt.id)) {
      errors.push(`${label}: Invalid ID format`);
    } else if (ids.has(prompt.id)) {
      errors.push(`Duplicate prompt ID "${prompt.id}"`);
    } else {
      ids.add(prompt.id);
    }

    const name = prompt.name?.trim() ?? '';
    if (!name) {
      errors.push(`${label}: Name is required`);
    } else if (name.length > 50) {
      errors.push(`${label}: Name must be 50 characters or less`);
    } else if (names.has(name.toLowerCase())) {
      errors.push(`Duplicate prompt name "${name}"`);
    } else {
      names.add(name.toLowerCase());
    }

    if (!prompt.text?.trim()) {
      errors.push(`${label}: Text is required`);
    }
  });
  return errors;
}

function validateV3Config(config, { allowDanglingPromptRefs = false } = {}) {
  const errors = [];

  if (config.version >= 4) {
    errors.push(...validatePrompts(config));
  }

  // Validate menus array
  if (!Array.isArray(config.menus)) {
    errors.push('menus must be an array');
    return errors;
  }

  if (config.menus.length > 10) {
    errors.push('Maximum 10 menus allowed');
  }

  // Validate global settings
  if (!config.globalSettings) {
    errors.push('Missing globalSettings');
  } else {
    if (!config.globalSettings.gptTitleMatch?.trim()) {
      errors.push('GPT Title Match is required');
    }
    if (typeof config.globalSettings.clearContext !== 'boolean') {
      errors.push('clearContext must be true or false');
    }
  }

  // Track all shortcuts across all menus for duplicate detection
  const allShortcuts = [];
  const allMenuIds = [];

  // Validate each menu
  config.menus.forEach((menu, menuIndex) => {
    const menuLabel = `Menu ${menuIndex + 1}`;

    // Menu ID validation
    if (!menu.id || typeof menu.id !== 'string') {
      errors.push(`${menuLabel}: Menu ID is required`);
    } else {
      if (allMenuIds.includes(menu.id)) {
        errors.push(`${menuLabel}: Duplicate menu ID "${menu.id}"`);
      }
      allMenuIds.push(menu.id);
    }

    // Menu name validation
    if (!menu.name?.trim()) {
      errors.push(`${menuLabel}: Menu name is required`);
    } else if (menu.name.length > 50) {
      errors.push(`${menuLabel}: Menu name must be 50 characters or less`);
    }

    // Custom GPT URL validation
    const ALLOWED_MENU_URL_PREFIXES = ['https://chatgpt.com', 'https://gemini.google.com', 'https://claude.ai'];
    if (!ALLOWED_MENU_URL_PREFIXES.some(prefix => menu.customGptUrl?.startsWith(prefix))) {
      errors.push(`${menuLabel}: Custom GPT URL must start with https://chatgpt.com, https://gemini.google.com, or https://claude.ai`);
    }

    // Boolean validations
    if (typeof menu.autoSubmit !== 'boolean') {
      errors.push(`${menuLabel}: autoSubmit must be true or false`);
    }
    if (typeof menu.runAllEnabled !== 'boolean') {
      errors.push(`${menuLabel}: runAllEnabled must be true or false`);
    }

    // Order validation
    if (typeof menu.order !== 'number') {
      errors.push(`${menuLabel}: order must be a number`);
    }

    // Run All shortcut validation (if enabled and configured)
    if (menu.runAllEnabled && menu.runAllShortcut?.trim()) {
      // Accept both PC key names and Mac symbols
      const validShortcutPattern = /^(Ctrl|Alt|Shift|Meta|⌃|⌥|⇧|⌘)(\+(Ctrl|Alt|Shift|Meta|⌃|⌥|⇧|⌘))*\+.+$/;
      if (!validShortcutPattern.test(menu.runAllShortcut)) {
        errors.push(`${menuLabel}: Invalid Run All shortcut format (must include modifier keys)`);
      } else {
        allShortcuts.push({ shortcut: menu.runAllShortcut, source: `${menu.name} - Run All` });
      }
    }

    // Actions validation
    if (!Array.isArray(menu.actions)) {
      errors.push(`${menuLabel}: actions must be an array`);
    } else if (menu.actions.length > 0) {
      const actionIds = [];

      menu.actions.forEach((action, actionIndex) => {
        const actionLabel = `${menuLabel}, Action ${actionIndex + 1}`;

        // Action ID validation
        if (!action.id || !/^[a-zA-Z0-9_-]+$/.test(action.id)) {
          errors.push(`${actionLabel}: Invalid ID format (alphanumeric, dash, underscore only)`);
        } else {
          if (actionIds.includes(action.id)) {
            errors.push(`${actionLabel}: Duplicate action ID "${action.id}" within menu`);
          }
          actionIds.push(action.id);
        }

        // Action title and prompt validation
        if (!action.title?.trim()) {
          errors.push(`${actionLabel}: Title is required`);
        }
        if (!action.promptId && !action.prompt?.trim()) {
          errors.push(`${actionLabel}: Prompt is required`);
        }
        if (action.promptId && !allowDanglingPromptRefs && !findPrompt(config, action.promptId)) {
          errors.push(`${actionLabel}: references missing prompt "${action.promptId}"`);
        }

        // Shortcut validation
        if (action.shortcut && action.shortcut.trim()) {
          // Accept both PC key names and Mac symbols
          const validShortcutPattern = /^(Ctrl|Alt|Shift|Meta|⌃|⌥|⇧|⌘)(\+(Ctrl|Alt|Shift|Meta|⌃|⌥|⇧|⌘))*\+.+$/;
          if (!validShortcutPattern.test(action.shortcut)) {
            errors.push(`${actionLabel}: Invalid shortcut format (must include modifier keys)`);
          } else if (action.enabled) {
            // Only track enabled action shortcuts for duplicate detection
            allShortcuts.push({ shortcut: action.shortcut, source: `${menu.name} - ${action.title}` });
          }
        }

        // Optional per-action URL override validation
        if (action.customGptUrl && action.customGptUrl.trim()) {
          if (!ALLOWED_MENU_URL_PREFIXES.some(prefix => action.customGptUrl.startsWith(prefix))) {
            errors.push(`${actionLabel}: Action URL override must start with https://chatgpt.com or https://gemini.google.com`);
          }
        }

        // Boolean and number validations
        if (typeof action.enabled !== 'boolean') {
          errors.push(`${actionLabel}: enabled must be true or false`);
        }
        if (typeof action.order !== 'number') {
          errors.push(`${actionLabel}: order must be a number`);
        }
      });
    }
  });

  // Check for duplicate shortcuts across ALL menus
  const shortcutMap = new Map();
  allShortcuts.forEach(({ shortcut, source }) => {
    if (shortcutMap.has(shortcut)) {
      errors.push(`Duplicate shortcut "${shortcut}" used by: "${shortcutMap.get(shortcut)}" and "${source}"`);
    } else {
      shortcutMap.set(shortcut, source);
    }
  });

  return errors;
}

const NEWER_VERSION_MESSAGE = 'This configuration was saved by a newer version of the extension. Update the extension to edit it.';
const QUOTA_MESSAGE = 'Configuration is too large to save (8 KB limit). Shorten or remove some prompts.';

function isNewerConfigVersion(version) {
  return typeof version === 'number' && version > CURRENT_CONFIG_VERSION;
}

async function getStoredConfigVersion() {
  const { config } = await chrome.storage.sync.get('config');
  if (!config) return null;
  return config.version || 1;
}

// ====== GET CONFIGURATION ======
async function getConfig() {
  try {
    const { config } = await chrome.storage.sync.get('config');
    const defaultConfig = await loadDefaultConfig();

    if (!config) {
      debugLog('[Config] No config found, using defaults');
      return JSON.parse(JSON.stringify(defaultConfig));
    }

    // A config written by a newer extension version is never migrated or written back
    const originalVersion = config.version || 1;
    const isNewer = isNewerConfigVersion(originalVersion);
    const migratedConfig = isNewer ? config : migrateConfigVersion(config);

    // Broken prompt references are tolerated on load so the UI can flag them
    const errors = validateConfig(migratedConfig, { allowDanglingPromptRefs: true });

    // Save the migrated config only if it changed version and is valid
    if (!isNewer && originalVersion !== CURRENT_CONFIG_VERSION && errors.length === 0) {
      debugLog('[Config] Saving migrated config');
      await chrome.storage.sync.set({ config: migratedConfig });
    }

    if (errors.length > 0) {
      console.error('[Config] Validation failed, using defaults:', errors);
      return JSON.parse(JSON.stringify(defaultConfig));
    }

    return migratedConfig;
  } catch (e) {
    console.error('[Config] Error loading config, using defaults:', e);
    const defaultConfig = await loadDefaultConfig();
    return JSON.parse(JSON.stringify(defaultConfig));
  }
}

// ====== SAVE CONFIGURATION ======
async function saveConfig(config) {
  // Never overwrite a config written by a newer extension version
  if (isNewerConfigVersion(await getStoredConfigVersion())) {
    throw new Error(NEWER_VERSION_MESSAGE);
  }

  // Linked actions only store promptId; strip any previous/cached manual prompt text to save sync storage
  stripLinkedActionPrompts(config);

  // Validate before saving
  const errors = validateConfig(config);
  if (errors.length > 0) {
    throw new Error(`Validation failed: ${errors.join('; ')}`);
  }

  // Save to storage
  try {
    await chrome.storage.sync.set({ config });
  } catch (e) {
    if (/quota/i.test(e?.message ?? '')) {
      throw new Error(QUOTA_MESSAGE);
    }
    throw e;
  }
  debugLog('[Config] Saved successfully');
}

// ====== MIGRATION ======
async function migrateConfig() {
  const { config } = await chrome.storage.sync.get('config');

  // Already has new config format
  if (config) {
    debugLog('[Config] Already migrated');
    return;
  }

  // First time running v2.0.0 - create default config
  debugLog('[Config] Migrating to v2.0.0...');
  const defaultConfig = await loadDefaultConfig();
  await chrome.storage.sync.set({ config: defaultConfig });
  debugLog('[Config] Migration complete');
}

// ====== EXPORTS ======
export {
  validateConfig, getConfig, saveConfig, migrateConfig, migrateConfigVersion,
  CURRENT_CONFIG_VERSION, getStoredConfigVersion, isNewerConfigVersion
};
