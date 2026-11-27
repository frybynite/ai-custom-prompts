// tests/ui/prompt-delete-revert.spec.js
import { test, expect } from '../fixtures/extension.js';
import { seedConfig, readStoredConfig, v4Config, testAction, FIT_MATCH } from '../fixtures/config-helpers.js';

/**
 * Removing a library prompt (delete or revert) converts linked actions
 * to manual prompts instead of leaving them broken.
 */

const action = page => page.locator('.action-item').first();

async function openPrompt(page, name = 'Fit Match') {
  await page.locator('#tab-prompts').click();
  await page.locator('.prompt-item', { hasText: name }).click();
}

async function confirmModal(page) {
  await expect(page.locator('#modal-overlay')).toBeVisible();
  await page.locator('#modal-ok').click();
  await page.waitForTimeout(250);
}

async function save(page) {
  await page.locator('#save').click();
  await page.waitForTimeout(300);
}

test.describe('Prompt delete and revert', () => {
  test('PDR-01: deleting an unused prompt removes it', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction()] }));
    await openPrompt(optionsPage);
    await optionsPage.locator('#delete-prompt').click();
    await expect(optionsPage.locator('#modal-message')).toHaveText('Delete "Fit Match"?');
    await confirmModal(optionsPage);
    await save(optionsPage);

    await expect(optionsPage.locator('#error-banner')).toBeHidden();
    expect((await readStoredConfig(optionsPage)).prompts).toEqual([]);
  });

  test('PDR-02: deleting a used prompt lists its actions and unlinks them', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ promptId: FIT_MATCH.id })] }));
    await openPrompt(optionsPage);
    await optionsPage.locator('#delete-prompt').click();
    await expect(optionsPage.locator('#modal-message')).toContainText('Test Menu > Linked');
    await confirmModal(optionsPage);
    await save(optionsPage);

    const stored = (await readStoredConfig(optionsPage)).menus[0].actions[0];
    expect(stored.prompt).toBe('T');
    expect('promptId' in stored).toBe(false);
  });

  test('PDR-03: an action linked before saving shows Manual after its prompt is deleted', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ prompt: 'Manual text' })] }));
    await action(optionsPage).locator('.action-prompt-source[value="library"]').check();
    await action(optionsPage).locator('.action-prompt-select').selectOption(FIT_MATCH.id);

    await openPrompt(optionsPage);
    await optionsPage.locator('#delete-prompt').click();
    await confirmModal(optionsPage);
    await optionsPage.locator('#tab-menus').click();

    await expect(action(optionsPage).locator('.action-prompt-source[value="manual"]')).toBeChecked();
    await expect(action(optionsPage).locator('.action-prompt')).toHaveValue('T');
  });

  test('PDR-04: reverting a new prompt that an action uses unlinks the action', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ actions: [testAction({ prompt: 'Manual text' })] }));
    await action(optionsPage).locator('.btn-add-to-prompts').click();
    await optionsPage.locator('#modal-input').fill('New One');
    await optionsPage.locator('#modal-ok').click();
    await optionsPage.waitForTimeout(250);

    await openPrompt(optionsPage, 'New One');
    await optionsPage.locator('#revert-changes').click();
    await expect(optionsPage.locator('#modal-message')).toContainText('Test Menu > Linked');
    await confirmModal(optionsPage);
    await optionsPage.locator('#tab-menus').click();

    await expect(action(optionsPage).locator('.action-prompt-source[value="manual"]')).toBeChecked();
    await expect(action(optionsPage).locator('.action-prompt')).toHaveValue('Manual text');
  });

  test('PDR-05: reverting a menu after deleting its prompt keeps the action valid', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ promptId: FIT_MATCH.id })] }));
    await openPrompt(optionsPage);
    await optionsPage.locator('#delete-prompt').click();
    await confirmModal(optionsPage);

    await optionsPage.locator('#tab-menus').click();
    await optionsPage.locator('#revert-changes').click();
    await confirmModal(optionsPage);
    await save(optionsPage);

    await expect(optionsPage.locator('#error-banner')).toBeHidden();
    const stored = await readStoredConfig(optionsPage);
    expect(stored.prompts).toEqual([]);
    expect(stored.menus[0].actions[0].prompt).toBe('T');
    expect('promptId' in stored.menus[0].actions[0]).toBe(false);
  });

  test('PDR-06: Revert All restores menus and prompts', async ({ optionsPage }) => {
    const seeded = v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction()] });
    await seedConfig(optionsPage, seeded);
    await optionsPage.locator('#menuName').fill('Renamed');
    await openPrompt(optionsPage);
    await optionsPage.locator('#promptText').fill('Edited');

    await optionsPage.locator('#revert-all-changes').click();
    await confirmModal(optionsPage);

    await expect(optionsPage.locator('#tab-menus .menu-unsaved-indicator')).toHaveCount(0);
    await expect(optionsPage.locator('#tab-prompts .menu-unsaved-indicator')).toHaveCount(0);
    await expect(optionsPage.locator('#promptText')).toHaveValue('T');
    await optionsPage.locator('#tab-menus').click();
    await expect(optionsPage.locator('#menuName')).toHaveValue('Test Menu');
  });
});
