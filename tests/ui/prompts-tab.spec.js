// tests/ui/prompts-tab.spec.js
import { test, expect } from '../fixtures/extension.js';
import { seedConfig, readStoredConfig, v4Config, testAction, FIT_MATCH } from '../fixtures/config-helpers.js';

/**
 * Prompts tab: sidebar tabs, prompt list and prompt details.
 */

const prompt = (id, name, text = 'T') => ({ id, name, text });

test.describe('Prompts tab', () => {
  test('PT-01: Prompts tab shows the prompt list instead of the menu list', async ({ optionsPage }) => {
    await optionsPage.locator('#tab-prompts').click();
    await expect(optionsPage.locator('#prompt-list')).toBeVisible();
    await expect(optionsPage.locator('#menu-list')).toBeHidden();
  });

  test('PT-02: adding a prompt and saving stores it', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ actions: [testAction()] }));
    await optionsPage.locator('#tab-prompts').click();
    await optionsPage.locator('#add-prompt').click();
    await optionsPage.locator('#promptName').fill('Fit Match');
    await optionsPage.locator('#promptText').fill('T');
    await optionsPage.locator('#save').click();
    await optionsPage.waitForTimeout(300);

    await expect(optionsPage.locator('#error-banner')).toBeHidden();
    const stored = await readStoredConfig(optionsPage);
    expect(stored.prompts).toHaveLength(1);
    expect(stored.prompts[0].name).toBe('Fit Match');
    expect(stored.prompts[0].text).toBe('T');
  });

  test('PT-03: prompts are listed alphabetically without regard to case', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({
      prompts: [prompt('prompt_1_aaaaa', 'beta'), prompt('prompt_2_bbbbb', 'Alpha'), prompt('prompt_3_ccccc', 'gamma')]
    }));
    await optionsPage.locator('#tab-prompts').click();
    await expect(optionsPage.locator('#prompt-list .prompt-item .menu-name')).toHaveText(['Alpha', 'beta', 'gamma']);
  });

  test('PT-04: unsaved prompt edits survive a tab switch and mark the tab', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ prompts: [{ ...FIT_MATCH }] }));
    await optionsPage.locator('#tab-prompts').click();
    await optionsPage.locator('.prompt-item').first().click();
    await optionsPage.locator('#promptText').fill('Edited');
    await expect(optionsPage.locator('#tab-prompts .menu-unsaved-indicator')).toBeVisible();

    await optionsPage.locator('#tab-menus').click();
    await optionsPage.locator('#tab-prompts').click();
    await expect(optionsPage.locator('#promptText')).toHaveValue('Edited');
    await expect(optionsPage.locator('#tab-prompts .menu-unsaved-indicator')).toBeVisible();
  });

  test('PT-05: unsaved menu edits survive a tab switch and mark the tab', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ actions: [testAction()] }));
    await optionsPage.locator('#menuName').fill('Renamed Menu');
    await expect(optionsPage.locator('#tab-menus .menu-unsaved-indicator')).toBeVisible();

    await optionsPage.locator('#tab-prompts').click();
    await optionsPage.locator('#tab-menus').click();
    await expect(optionsPage.locator('#menuName')).toHaveValue('Renamed Menu');
    await expect(optionsPage.locator('#tab-menus .menu-unsaved-indicator')).toBeVisible();
  });

  test('PT-06: a duplicate prompt name blocks the save', async ({ optionsPage }) => {
    const seeded = v4Config({ prompts: [{ ...FIT_MATCH }, prompt('prompt_2_bbbbb', 'Other')] });
    await seedConfig(optionsPage, seeded);
    await optionsPage.locator('#tab-prompts').click();
    await optionsPage.locator('.prompt-item', { hasText: 'Other' }).click();
    await optionsPage.locator('#promptName').fill('fit match');
    await optionsPage.locator('#save').click();
    await optionsPage.waitForTimeout(300);

    await expect(optionsPage.locator('#error-banner')).toContainText('already exists');
    expect(await readStoredConfig(optionsPage)).toEqual(seeded);
  });

  test('PT-07: HTML in a prompt name renders as text', async ({ optionsPage }) => {
    const name = '<img src=x onerror=window.__xss=1>';
    await seedConfig(optionsPage, v4Config({ prompts: [prompt('prompt_1_aaaaa', name)] }));
    await optionsPage.locator('#tab-prompts').click();
    await expect(optionsPage.locator('.prompt-item .menu-name')).toHaveText(name);
    await optionsPage.locator('.prompt-item').first().click();
    expect(await optionsPage.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('PT-08: "Used by" lists linked actions and opens them', async ({ optionsPage }) => {
    await seedConfig(optionsPage, v4Config({ prompts: [{ ...FIT_MATCH }], actions: [testAction({ promptId: FIT_MATCH.id })] }));
    await optionsPage.locator('#tab-prompts').click();
    await optionsPage.locator('.prompt-item').first().click();
    const entry = optionsPage.locator('#prompt-used-by button');
    await expect(entry).toHaveText('Test Menu > Linked');

    await entry.click();
    await expect(optionsPage.locator('#tab-menus')).toHaveClass(/active/);
    await expect(optionsPage.locator('#menu-detail-content')).toBeVisible();
  });
});
