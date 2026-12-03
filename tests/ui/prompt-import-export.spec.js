// tests/ui/prompt-import-export.spec.js
import { test, expect } from '../fixtures/extension.js';
import { seedConfig, readStoredConfig, v4Config, testAction, FIT_MATCH } from '../fixtures/config-helpers.js';

/**
 * Import migrates and validates, export refuses broken references,
 * deep links select a broken action, and newer configs are read-only.
 */

const NEWER_VERSION_MESSAGE = 'This configuration was saved by a newer version of the extension. Update the extension to edit it.';
const brokenConfig = () => v4Config({ actions: [testAction({ promptId: 'prompt_9_zzzzz', prompt: 'cached' })] });

// Feeds a config file to the import input, as tests/ui/modal-overlays.spec.js does.
async function importFile(page, config) {
  await page.evaluate((cfg) => {
    const file = new File([JSON.stringify(cfg, null, 2)], 'import.json', { type: 'application/json' });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    const input = document.getElementById('import-file-input');
    input.files = dataTransfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, config);
  await page.waitForTimeout(300);
}

async function confirmImport(page) {
  await expect(page.locator('#modal-overlay')).toBeVisible();
  await page.locator('#modal-ok').click();
  await page.waitForTimeout(400);
}

test.describe('Prompt library import and export', () => {
  test('PIE-01: importing a v3 file migrates it to v4', async ({ optionsPage }) => {
    const v3 = { ...v4Config({ actions: [testAction({ prompt: 'Manual text' })] }), version: 3 };
    delete v3.prompts;
    await importFile(optionsPage, v3);
    await confirmImport(optionsPage);

    const stored = await readStoredConfig(optionsPage);
    expect(stored.version).toBe(4);
    expect(stored.prompts).toEqual([]);
  });

  test('PIE-02: importing a linked action strips redundant prompt text', async ({ optionsPage }) => {
    await importFile(optionsPage, v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ promptId: FIT_MATCH.id, prompt: 'stale copy' })] }));
    await confirmImport(optionsPage);

    await expect(optionsPage.locator('#error-banner')).toBeHidden();
    const storedAction = (await readStoredConfig(optionsPage)).menus[0].actions[0];
    expect(storedAction.promptId).toBe(FIT_MATCH.id);
    expect('prompt' in storedAction).toBe(false);
  });

  test('PIE-03: importing a broken prompt reference is refused', async ({ optionsPage }) => {
    const before = await readStoredConfig(optionsPage);
    await importFile(optionsPage, brokenConfig());

    await expect(optionsPage.locator('#error-banner')).toContainText('references missing prompt');
    expect(await readStoredConfig(optionsPage)).toEqual(before);
  });

  test('PIE-04: export refuses a config with a broken prompt reference', async ({ optionsPage }) => {
    await seedConfig(optionsPage, brokenConfig());
    await optionsPage.locator('#hamburger-menu').click();
    await optionsPage.locator('#export-config').click();
    await optionsPage.waitForTimeout(300);

    await expect(optionsPage.locator('#error-banner')).toContainText('Cannot export:');
    await expect(optionsPage.locator('#error-banner')).toContainText('references missing prompt');
  });

  test('PIE-05: a deep link selects the broken action and explains it', async ({ optionsPage, extensionId }) => {
    await seedConfig(optionsPage, brokenConfig());
    // Leave the page first: a hash-only change would not reload it, but the
    // background opens this link in a new tab, which always loads fresh.
    await optionsPage.goto('about:blank');
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html#menu=menu_t&action=a1`, { waitUntil: 'networkidle' });
    await optionsPage.waitForTimeout(300);

    await expect(optionsPage.locator('#error-banner')).toContainText('These actions use a prompt that no longer exists: Test Menu > Linked');
    const select = optionsPage.locator('.action-item[data-action-id="a1"] .action-prompt-select');
    await expect(select).toHaveClass(/error/);
    await expect(select).toHaveValue('');
  });

  test('PIE-06: a config from a newer version is read-only', async ({ optionsPage }) => {
    await seedConfig(optionsPage, { ...v4Config({ actions: [testAction()] }), version: 5 });
    await expect(optionsPage.locator('#warning-banner')).toHaveText(NEWER_VERSION_MESSAGE);
    await expect(optionsPage.locator('#save')).toBeDisabled();
  });
});
