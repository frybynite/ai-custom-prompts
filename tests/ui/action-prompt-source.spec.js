// tests/ui/action-prompt-source.spec.js
import { test, expect } from '../fixtures/extension.js';
import { seedConfig, readStoredConfig, v4Config, testAction, FIT_MATCH } from '../fixtures/config-helpers.js';

/**
 * Action editor: choosing a manual prompt or a library prompt.
 */

const manualSeed = () => v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ prompt: 'Manual text' })] });
const linkedSeed = () => v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ promptId: FIT_MATCH.id })] });

const action = page => page.locator('.action-item').first();
const radio = (page, value) => action(page).locator(`.action-prompt-source[value="${value}"]`);

async function save(page) {
  await page.locator('#save').click();
  await page.waitForTimeout(300);
}

test.describe('Action prompt source', () => {
  test('APS-01: From library is disabled when the library is empty', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ actions: [testAction()] }));
    await expect(radio(optionsPage, 'library')).toBeDisabled();
    await expect(action(optionsPage).locator('.library-empty-hint')).toBeVisible();
    await expect(action(optionsPage).locator('.library-empty-hint')).toHaveText('Create prompts in the Prompts tab');
  });

  test('APS-02: choosing a library prompt saves the link without storing manual text', async ({ optionsPage }) => {
    await seedConfig(optionsPage, manualSeed());
    await radio(optionsPage, 'library').check();
    await action(optionsPage).locator('.action-prompt-select').selectOption(FIT_MATCH.id);
    await save(optionsPage);

    await expect(optionsPage.locator('#error-banner')).toBeHidden();
    const stored = (await readStoredConfig(optionsPage)).menus[0].actions[0];
    expect(stored.promptId).toBe(FIT_MATCH.id);
    expect('prompt' in stored).toBe(false);
  });

  test('APS-03: the preview shows unsaved library edits', async ({ optionsPage }) => {
    await seedConfig(optionsPage, linkedSeed());
    await optionsPage.locator('#tab-prompts').click();
    await optionsPage.locator('.prompt-item').first().click();
    await optionsPage.locator('#promptText').fill('Edited library text');
    await optionsPage.locator('#tab-menus').click();
    await expect(action(optionsPage).locator('.action-prompt-preview')).toHaveText('Edited library text');
  });

  test('APS-04: switching a linked action to Manual copies the text and unlinks it', async ({ optionsPage }) => {
    await seedConfig(optionsPage, linkedSeed());
    await radio(optionsPage, 'manual').check();
    await expect(action(optionsPage).locator('.action-prompt')).toHaveValue('T');
    await save(optionsPage);

    const stored = (await readStoredConfig(optionsPage)).menus[0].actions[0];
    expect('promptId' in stored).toBe(false);
    expect(stored.prompt).toBe('T');
  });

  test('APS-05: manual text survives a switch to library and back', async ({ optionsPage }) => {
    await seedConfig(optionsPage, manualSeed());
    await action(optionsPage).locator('.action-prompt').fill('draft');
    await radio(optionsPage, 'library').check();
    await radio(optionsPage, 'manual').check();
    await expect(action(optionsPage).locator('.action-prompt')).toHaveValue('draft');
  });

  test('APS-06: picking a prompt fills an empty title only', async ({ optionsPage }) => {
    await seedConfig(optionsPage, manualSeed());
    const title = action(optionsPage).locator('.action-title');
    await title.fill('');
    await radio(optionsPage, 'library').check();
    await action(optionsPage).locator('.action-prompt-select').selectOption(FIT_MATCH.id);
    await expect(title).toHaveValue('Fit Match');

    await radio(optionsPage, 'manual').check();
    await title.fill('Keep');
    await radio(optionsPage, 'library').check();
    await action(optionsPage).locator('.action-prompt-select').selectOption(FIT_MATCH.id);
    await expect(title).toHaveValue('Keep');
  });

  test('APS-07: Add to Prompts creates a library prompt and links the action', async ({ optionsPage }) => {
    await seedConfig(optionsPage, manualSeed());
    await action(optionsPage).locator('.btn-add-to-prompts').click();
    await optionsPage.locator('#modal-input').fill('New One');
    await optionsPage.locator('#modal-ok').click();

    await expect(radio(optionsPage, 'library')).toBeChecked();
    const select = action(optionsPage).locator('.action-prompt-select');
    await expect(select.locator('option:checked')).toHaveText('New One');
    await expect(optionsPage.locator('#tab-menus .menu-unsaved-indicator')).toBeVisible();
    await expect(optionsPage.locator('#tab-prompts .menu-unsaved-indicator')).toBeVisible();

    await save(optionsPage);
    const stored = await readStoredConfig(optionsPage);
    const created = stored.prompts.find(p => p.name === 'New One');
    expect(created.text).toBe('Manual text');
    expect(stored.menus[0].actions[0].promptId).toBe(created.id);
  });

  test('APS-08: Add to Prompts rejects a name that clashes after trimming', async ({ optionsPage }) => {
    await seedConfig(optionsPage, manualSeed());
    await action(optionsPage).locator('.btn-add-to-prompts').click();
    await optionsPage.locator('#modal-input').fill('  fit match ');
    await optionsPage.locator('#modal-ok').click();

    await expect(optionsPage.locator('#modal-overlay')).toBeVisible();
    await expect(optionsPage.locator('#modal-input-error')).toContainText('already exists');
  });

  test('APS-09: Edit in Prompts opens the linked prompt', async ({ optionsPage }) => {
    await seedConfig(optionsPage, linkedSeed());
    await action(optionsPage).locator('.btn-edit-in-prompts').click();
    await expect(optionsPage.locator('#tab-prompts')).toHaveClass(/active/);
    await expect(optionsPage.locator('#promptName')).toHaveValue('Fit Match');
  });
  test('APS-10: the library preview can be resized vertically', async ({ optionsPage }) => {
    await seedConfig(optionsPage, linkedSeed());
    const style = await action(optionsPage).locator('.action-prompt-preview').evaluate(el => {
      const cs = getComputedStyle(el);
      return { resize: cs.resize, maxHeight: cs.maxHeight };
    });
    expect(style.resize).toBe('vertical');
    expect(style.maxHeight).toBe('none');
  });
});
