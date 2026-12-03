import { test, expect } from '../fixtures/extension.js';

/**
 * Provider routing tests — verify that Gemini and Claude URLs are accepted alongside ChatGPT.
 */

test.describe('Provider Routing Tests', () => {
  test('Gemini app URL is accepted in customGptUrl field', async ({ extensionId, context }) => {
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');

    const addMenuBtn = optionsPage.locator('#add-menu');
    await addMenuBtn.click();
    await optionsPage.waitForTimeout(300);

    const menuNameInput = optionsPage.locator('#menuName');
    const customGptUrlInput = optionsPage.locator('#customGptUrl');
    const saveBtn = optionsPage.locator('#save');

    await menuNameInput.fill('Gemini Test');
    await customGptUrlInput.fill('https://gemini.google.com/app');
    await saveBtn.click();

    // Config must save without validation error
    await optionsPage.waitForTimeout(500);
    const errorVisible = await optionsPage.locator('#error-banner').isVisible();
    expect(errorVisible).toBe(false);
  });

  test('Gemini Gem URL is accepted in customGptUrl field', async ({ extensionId, context }) => {
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');

    const addMenuBtn = optionsPage.locator('#add-menu');
    await addMenuBtn.click();
    await optionsPage.waitForTimeout(300);

    const menuNameInput = optionsPage.locator('#menuName');
    const customGptUrlInput = optionsPage.locator('#customGptUrl');
    const saveBtn = optionsPage.locator('#save');

    await menuNameInput.fill('Gemini Gem Test');
    await customGptUrlInput.fill('https://gemini.google.com/gem/b87733ee8076');
    await saveBtn.click();

    await optionsPage.waitForTimeout(500);
    const errorVisible = await optionsPage.locator('#error-banner').isVisible();
    expect(errorVisible).toBe(false);
  });

  test('claude.ai URL is accepted in customGptUrl field', async ({ extensionId, context }) => {
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');

    const addMenuBtn = optionsPage.locator('#add-menu');
    await addMenuBtn.click();
    await optionsPage.waitForTimeout(300);

    const menuNameInput = optionsPage.locator('#menuName');
    const customGptUrlInput = optionsPage.locator('#customGptUrl');
    const saveBtn = optionsPage.locator('#save');

    await menuNameInput.fill('Claude Test');
    await customGptUrlInput.fill('https://claude.ai');
    await saveBtn.click();

    await optionsPage.waitForTimeout(500);
    const errorVisible = await optionsPage.locator('#error-banner').isVisible();
    expect(errorVisible).toBe(false);
  });

  test('claude.ai project URL is accepted in customGptUrl field', async ({ extensionId, context }) => {
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');

    const addMenuBtn = optionsPage.locator('#add-menu');
    await addMenuBtn.click();
    await optionsPage.waitForTimeout(300);

    const menuNameInput = optionsPage.locator('#menuName');
    const customGptUrlInput = optionsPage.locator('#customGptUrl');
    const saveBtn = optionsPage.locator('#save');

    await menuNameInput.fill('Claude Project Test');
    await customGptUrlInput.fill('https://claude.ai/project/019cb5d4-406b-7158-930f-c78f862b4916');
    await saveBtn.click();

    await optionsPage.waitForTimeout(500);
    const errorVisible = await optionsPage.locator('#error-banner').isVisible();
    expect(errorVisible).toBe(false);
  });

  test('Non-supported URL is rejected by validation', async ({ extensionId, context }) => {
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');

    const addMenuBtn = optionsPage.locator('#add-menu');
    await addMenuBtn.click();
    await optionsPage.waitForTimeout(300);

    const menuNameInput = optionsPage.locator('#menuName');
    const customGptUrlInput = optionsPage.locator('#customGptUrl');
    const saveBtn = optionsPage.locator('#save');

    await menuNameInput.fill('Invalid URL Test');
    await customGptUrlInput.fill('https://example.com/');
    await saveBtn.click();

    await optionsPage.waitForTimeout(500);
    const errorVisible = await optionsPage.locator('#error-banner').isVisible();
    expect(errorVisible).toBe(true);
  });

  test('Gemini Gem action opens exact Gem URL without query params appended', async ({ extensionId, context }) => {
    const gemUrl = 'https://gemini.google.com/gem/b87733ee8076';
    const requestedUrls = [];

    await context.route('https://gemini.google.com/**', async (route) => {
      if (!route.request().isNavigationRequest()) {
        await route.fulfill({ status: 204, body: '' });
        return;
      }
      requestedUrls.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><head><title>Google Gemini</title></head><body><rich-textarea><div class="ql-editor" contenteditable="true"></div></rich-textarea></body></html>',
      });
    });

    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');

    const menuId = 'menu_gem_url_test';
    await optionsPage.evaluate((config) => {
      return new Promise((resolve) => chrome.storage.sync.set({ config }, resolve));
    }, {
      version: 4,
      prompts: [],
      menus: [{
        id: menuId,
        name: 'Gemini Gem Test',
        customGptUrl: gemUrl,
        autoSubmit: false,
        runAllEnabled: false,
        runAllShortcut: '',
        order: 1,
        actions: [{
          id: 'act1',
          title: 'Gem Action',
          prompt: 'Explain:',
          shortcut: '',
          enabled: true,
          order: 1,
          customGptUrl: '',
        }],
      }],
      globalSettings: { gptTitleMatch: 'ChatGPT', clearContext: true },
    });

    await optionsPage.evaluate((mId) => {
      chrome.runtime.sendMessage({
        type: 'EXECUTE_SHORTCUT',
        actionId: { menuId: mId, actionId: 'act1' },
        selectionText: 'test selection',
      });
    }, menuId);

    const deadline = Date.now() + 8000;
    while (requestedUrls.length < 1 && Date.now() < deadline) {
      await optionsPage.waitForTimeout(100);
    }

    await context.unroute('https://gemini.google.com/**');
    for (const p of context.pages()) {
      if (p !== optionsPage) await p.close().catch(() => {});
    }

    expect(requestedUrls.length).toBeGreaterThan(0);
    expect(requestedUrls[0]).toBe(gemUrl);
    expect(requestedUrls[0]).not.toContain('?fresh=');
  });

  test('Gemini Skill URL opens gemini.google.com/app without hash and invokes skill', async ({ extensionId, context }) => {
    const skillUrl = 'https://gemini.google.com/app#skill=critical-match';
    const requestedUrls = [];
    let openedPage = null;

    await context.route('https://gemini.google.com/**', async (route) => {
      if (!route.request().isNavigationRequest()) {
        await route.fulfill({ status: 204, body: '' });
        return;
      }
      requestedUrls.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><head><title>Google Gemini</title></head><body><rich-textarea><div class="ql-editor" contenteditable="true"></div></rich-textarea></body></html>',
      });
    });

    const pageHandler = (p) => { openedPage = p; };
    context.on('page', pageHandler);

    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');

    const menuId = 'menu_gemini_skill_test';
    await optionsPage.evaluate((config) => {
      return new Promise((resolve) => chrome.storage.sync.set({ config }, resolve));
    }, {
      version: 4,
      prompts: [],
      menus: [{
        id: menuId,
        name: 'Gemini Skill Test',
        customGptUrl: skillUrl,
        autoSubmit: false,
        runAllEnabled: false,
        runAllShortcut: '',
        order: 1,
        actions: [{
          id: 'act1',
          title: 'Skill Action',
          prompt: 'Evaluate this:',
          shortcut: '',
          enabled: true,
          order: 1,
          customGptUrl: '',
        }],
      }],
      globalSettings: { gptTitleMatch: 'ChatGPT', clearContext: true },
    });

    await optionsPage.evaluate((mId) => {
      chrome.runtime.sendMessage({
        type: 'EXECUTE_SHORTCUT',
        actionId: { menuId: mId, actionId: 'act1' },
        selectionText: 'sample text',
      });
    }, menuId);

    const deadline = Date.now() + 8000;
    while (requestedUrls.length < 1 && Date.now() < deadline) {
      await optionsPage.waitForTimeout(100);
    }

    // Wait for skill + prompt insertion into the mock editor
    let editorText = '';
    const textDeadline = Date.now() + 5000;
    while (Date.now() < textDeadline && openedPage) {
      editorText = await openedPage.locator('.ql-editor').textContent().catch(() => '');
      if (editorText && editorText.includes('sample text')) break;
      await optionsPage.waitForTimeout(150);
    }

    context.removeListener('page', pageHandler);
    await context.unroute('https://gemini.google.com/**');
    for (const p of context.pages()) {
      if (p !== optionsPage) await p.close().catch(() => {});
    }

    expect(requestedUrls[0]).toBe('https://gemini.google.com/app');
    expect(editorText).toContain('/critical-match');
    expect(editorText).toContain('Evaluate this: sample text');
  });
});
