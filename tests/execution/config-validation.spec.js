// tests/execution/config-validation.spec.js
import { test, expect } from '../fixtures/extension.js';
import { v4Config, testAction, FIT_MATCH, seedConfig, readStoredConfig } from '../fixtures/config-helpers.js';

/**
 * Config Validation Edge Case Tests
 *
 * Tests validation rules in validateV3Config() that are not covered
 * by the existing UI tests, including boundary conditions and
 * invalid-config fallback behaviour.
 */

test.describe('Config Validation Edge Cases', () => {

  test('VAL-01: menu name of exactly 50 characters saves without error', async ({ extensionId, context }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.waitForLoadState('networkidle');

    await page.locator('#add-menu').click();
    await page.waitForTimeout(300);

    const fiftyCharName = 'A'.repeat(50);
    await page.locator('#menuName').fill(fiftyCharName);
    await page.locator('#customGptUrl').fill('https://chatgpt.com/g/g-val01');
    await page.locator('#save').click();
    await page.waitForTimeout(500);

    await expect(page.locator('#error-banner')).toBeHidden();

    // Verify stored
    const cfg = await page.evaluate(() => new Promise(r => chrome.storage.sync.get('config', ({ config }) => r(config))));
    const menu = cfg.menus.find(m => m.name === fiftyCharName);
    expect(menu).toBeTruthy();
    expect(menu.name.length).toBe(50);
  });

  test('VAL-02: invalid stored V3 config falls back to defaults on load', async ({ extensionId, context }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.waitForLoadState('networkidle');

    // Inject an invalid V3 config — menu URL uses a disallowed domain
    const invalidConfig = {
      version: 3,
      menus: [{
        id: 'menu_invalid',
        name: 'Invalid Menu',
        customGptUrl: 'https://evil.com/steal',   // disallowed
        autoSubmit: true,
        runAllEnabled: false,
        runAllShortcut: '',
        order: 1,
        actions: []
      }],
      globalSettings: { gptTitleMatch: 'ChatGPT', clearContext: true }
    };

    await page.evaluate((cfg) => new Promise(r => chrome.storage.sync.set({ config: cfg }, r)), invalidConfig);
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);

    // getConfig() detects validation failure and falls back to defaults
    // The "Invalid Menu" name should NOT appear — default config is shown instead
    const menuName = await page.locator('#menuName').inputValue();
    expect(menuName).not.toBe('Invalid Menu');

    // No crash — page loads cleanly
    await expect(page.locator('#error-banner')).toBeHidden();
  });

  test('VAL-03: whitespace-only action title is rejected on save', async ({ extensionId, context }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.waitForLoadState('networkidle');

    await page.locator('#add-menu').click();
    await page.waitForTimeout(300);
    await page.locator('#menuName').fill('VAL-03 Menu');
    await page.locator('#customGptUrl').fill('https://chatgpt.com/g/g-val03');
    await page.locator('#add-action').click();
    await page.waitForTimeout(200);

    // Title is spaces only — should fail trim() check
    await page.locator('.action-title').first().fill('   ');
    await page.locator('.action-prompt').first().fill('Valid prompt:');
    await page.locator('#save').click();
    await page.waitForTimeout(500);

    await expect(page.locator('#error-banner')).toBeVisible();
  });

  test('VAL-04: whitespace-only action prompt is rejected on save', async ({ extensionId, context }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.waitForLoadState('networkidle');

    await page.locator('#add-menu').click();
    await page.waitForTimeout(300);
    await page.locator('#menuName').fill('VAL-04 Menu');
    await page.locator('#customGptUrl').fill('https://chatgpt.com/g/g-val04');
    await page.locator('#add-action').click();
    await page.waitForTimeout(200);

    await page.locator('.action-title').first().fill('Valid Title');
    // Prompt is spaces only — should fail trim() check
    await page.locator('.action-prompt').first().fill('   ');
    await page.locator('#save').click();
    await page.waitForTimeout(500);

    await expect(page.locator('#error-banner')).toBeVisible();
  });

  test('VAL-05: config with more than 10 menus in storage falls back to defaults', async ({ extensionId, context }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.waitForLoadState('networkidle');

    // Build an invalid V3 config with 11 menus
    const menus = Array.from({ length: 11 }, (_, i) => ({
      id: `menu_val05_${i}`,
      name: `VAL-05 Menu ${i + 1}`,
      customGptUrl: 'https://chatgpt.com/g/g-val05',
      autoSubmit: true,
      runAllEnabled: false,
      runAllShortcut: '',
      order: i + 1,
      actions: []
    }));

    const invalidConfig = {
      version: 3,
      menus,
      globalSettings: { gptTitleMatch: 'ChatGPT', clearContext: true }
    };

    await page.evaluate((cfg) => new Promise(r => chrome.storage.sync.set({ config: cfg }, r)), invalidConfig);
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);

    // Falls back to defaults — none of the VAL-05 menu names should appear
    const allMenuNames = await page.locator('.menu-name').allTextContents();
    const hasInvalidMenu = allMenuNames.some(n => n.includes('VAL-05 Menu'));
    expect(hasInvalidMenu).toBe(false);

    // Page loads cleanly
    await expect(page.locator('#error-banner')).toBeHidden();
  });

  // ====== Prompt library rules (config v4) ======

  // Base: one valid prompt and one action linked to it.
  function baseConfig() {
    return v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ promptId: FIT_MATCH.id })] });
  }

  async function validate(page, config, opts) {
    return page.evaluate(async ({ config, opts }) => {
      const { validateConfig } = await import('./config.js');
      return validateConfig(config, opts);
    }, { config, opts });
  }

  const cases = [
    ['VAL-P2', c => { c.prompts[0].name = ' '; }, 'Prompt 1: Name is required'],
    ['VAL-P3', c => { c.prompts[0].name = 'x'.repeat(51); }, 'Prompt 1: Name must be 50 characters or less'],
    ['VAL-P4', c => { c.prompts[0].text = '  '; }, 'Prompt 1: Text is required'],
    ['VAL-P5', c => { c.prompts.push({ id: 'prompt_2_bbbbb', name: 'fit match', text: 'U' }); }, 'Duplicate prompt name "fit match"'],
    ['VAL-P6', c => { c.prompts.push({ id: FIT_MATCH.id, name: 'Other', text: 'U' }); }, `Duplicate prompt ID "${FIT_MATCH.id}"`],
    ['VAL-P7', c => { c.prompts[0].id = 'bad id'; c.menus[0].actions[0].promptId = 'bad id'; }, 'Prompt 1: Invalid ID format'],
    ['VAL-P8', c => { c.menus[0].actions[0].promptId = 'prompt_9_zzzzz'; }, 'references missing prompt "prompt_9_zzzzz"'],
    ['VAL-P10', c => { delete c.menus[0].actions[0].promptId; c.menus[0].actions[0].prompt = ''; }, 'Prompt is required'],
    ['VAL-P11', c => { delete c.prompts; }, 'prompts must be an array'],
  ];

  test('VAL-P1: a valid v4 config has no errors', async ({ optionsPage }) => {
    expect(await validate(optionsPage, baseConfig())).toEqual([]);
  });

  for (const [id, mutate, expected] of cases) {
    test(`${id}: rejects with "${expected}"`, async ({ optionsPage }) => {
      const config = baseConfig();
      mutate(config);
      const errors = await validate(optionsPage, config);
      expect(errors.join('; ')).toContain(expected);
    });
  }

  test('VAL-P9: allowDanglingPromptRefs accepts a missing prompt reference', async ({ optionsPage }) => {
    const config = baseConfig();
    config.menus[0].actions[0].promptId = 'prompt_9_zzzzz';
    expect(await validate(optionsPage, config, { allowDanglingPromptRefs: true })).toEqual([]);
  });

  // ====== Guarded writes ======

  const NEWER_VERSION_MESSAGE = 'This configuration was saved by a newer version of the extension. Update the extension to edit it.';
  const QUOTA_MESSAGE = 'Configuration is too large to save (8 KB limit). Shorten or remove some prompts.';

  // Calls saveConfig(config) in the page; returns the error message or null.
  async function trySave(page, config) {
    return page.evaluate(async (cfg) => {
      const { saveConfig } = await import('./config.js');
      try { await saveConfig(cfg); return null; } catch (e) { return e.message; }
    }, config);
  }

  test('GRD-01: getConfig does not write a config from a newer version', async ({ optionsPage }) => {
    const v5 = { ...baseConfig(), version: 5 };
    await seedConfig(optionsPage, v5);
    expect(await readStoredConfig(optionsPage)).toEqual(v5);
  });

  test('GRD-02: saveConfig refuses when storage holds a newer version', async ({ optionsPage }) => {
    const v5 = { ...baseConfig(), version: 5 };
    await seedConfig(optionsPage, v5);
    expect(await trySave(optionsPage, baseConfig())).toBe(NEWER_VERSION_MESSAGE);
    expect((await readStoredConfig(optionsPage)).version).toBe(5);
  });

  test('GRD-03: getConfig skips the migration write when the migrated config is invalid', async ({ optionsPage }) => {
    const v3 = { ...v4Config({ actions: [testAction({ prompt: '' })] }), version: 3 };
    delete v3.prompts;
    await seedConfig(optionsPage, v3);
    expect((await readStoredConfig(optionsPage)).version).toBe(3);
  });

  test('GRD-04: getConfig keeps a config with a broken prompt reference', async ({ optionsPage }) => {
    const broken = v4Config({ actions: [testAction({ promptId: 'prompt_9_zzzzz', prompt: 'cached' })] });
    await seedConfig(optionsPage, broken);
    const loaded = await optionsPage.evaluate(async () => (await import('./config.js')).getConfig());
    expect(loaded.menus[0].id).toBe('menu_t');
    expect(loaded.menus[0].actions[0].promptId).toBe('prompt_9_zzzzz');
  });

  test('GRD-05: saveConfig strips redundant prompt text from linked actions', async ({ optionsPage }) => {
    const config = v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ promptId: FIT_MATCH.id, prompt: 'Previous manual text' })] });
    expect(await trySave(optionsPage, config)).toBeNull();
    const storedAction = (await readStoredConfig(optionsPage)).menus[0].actions[0];
    expect(storedAction.promptId).toBe(FIT_MATCH.id);
    expect('prompt' in storedAction).toBe(false);
  });

  test('GRD-06: saveConfig reports quota errors in plain words', async ({ optionsPage }) => {
    const config = v4Config({ prompts: [{ ...FIT_MATCH, text: 'x'.repeat(9000) }], actions: [testAction({ promptId: FIT_MATCH.id })] });
    expect(await trySave(optionsPage, config)).toBe(QUOTA_MESSAGE);
  });

});
