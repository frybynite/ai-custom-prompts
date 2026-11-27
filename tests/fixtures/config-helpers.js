// tests/fixtures/config-helpers.js
// Storage and config helpers shared by prompt library tests.

// Writes config to chrome.storage.sync, then reloads the options page so
// getConfig() runs against it.
export async function seedConfig(page, config) {
  await page.evaluate((cfg) => new Promise(r => chrome.storage.sync.set({ config: cfg }, r)), config);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
}

export async function readStoredConfig(page) {
  return page.evaluate(() => new Promise(r => chrome.storage.sync.get('config', ({ config }) => r(config))));
}

export function v4Config({ prompts = [], actions = [] } = {}) {
  return {
    version: 4,
    prompts,
    menus: [{
      id: 'menu_t',
      name: 'Test Menu',
      customGptUrl: 'https://chatgpt.com',
      autoSubmit: true,
      runAllEnabled: false,
      runAllShortcut: '',
      order: 1,
      actions
    }],
    globalSettings: { gptTitleMatch: 'ChatGPT', clearContext: true }
  };
}

// A valid action; pass overrides such as { promptId } or { prompt }.
export function testAction(overrides = {}) {
  return { id: 'a1', title: 'Linked', prompt: 'T', shortcut: '', enabled: true, order: 1, customGptUrl: '', ...overrides };
}

export const FIT_MATCH = { id: 'prompt_1_aaaaa', name: 'Fit Match', text: 'T' };
