import { test, expect } from '../fixtures/extension.js';

const MOCK_GEMINI_HTML = '<html><head><title>Google Gemini</title></head><body><rich-textarea><div class="ql-editor" contenteditable="true"></div></rich-textarea></body></html>';

/**
 * Serves a mock Gemini page for gemini.google.com.
 *
 * context.route() does not see the first navigation of a tab that the extension opens with
 * chrome.tabs.create, so that tab would load the real gemini.google.com. To keep the test
 * offline and deterministic, every tab opened after this call is sent to mockUrl with
 * page.goto(), which the route does intercept. The extension waits for the tab title and
 * retries injection, so it ends up inserting into the mock page.
 */
async function serveMockGemini(context, mockUrl) {
  await context.route('https://gemini.google.com/**', async (route) => {
    const request = route.request();
    if (request.isNavigationRequest() && request.resourceType() === 'document') {
      await route.fulfill({ status: 200, contentType: 'text/html', body: MOCK_GEMINI_HTML });
    } else {
      await route.fulfill({ status: 204, body: '' });
    }
  });
  const onPage = (page) => { page.goto(mockUrl).catch(() => {}); };
  context.on('page', onPage);
  return async () => {
    context.off('page', onPage);
    await context.unroute('https://gemini.google.com/**');
  };
}

/** Records the URL of every tab the extension opens, using chrome.tabs.onCreated. */
async function recordOpenedTabUrls(extensionPage) {
  await extensionPage.evaluate(() => {
    window.__openedTabUrls = [];
    window.__onTabCreated = (tab) => {
      const url = tab.pendingUrl || tab.url || '';
      if (url) window.__openedTabUrls.push(url);
    };
    chrome.tabs.onCreated.addListener(window.__onTabCreated);
  });
}

async function waitForOpenedTabUrls(extensionPage, timeoutMs = 8000) {
  let urls = [];
  const deadline = Date.now() + timeoutMs;
  while (urls.length < 1 && Date.now() < deadline) {
    urls = await extensionPage.evaluate(() => window.__openedTabUrls);
    if (urls.length < 1) await extensionPage.waitForTimeout(100);
  }
  await extensionPage.evaluate(() => chrome.tabs.onCreated.removeListener(window.__onTabCreated));
  return urls;
}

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

    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');
    const stopMock = await serveMockGemini(context, gemUrl);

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

    await recordOpenedTabUrls(optionsPage);
    await optionsPage.evaluate((mId) => {
      chrome.runtime.sendMessage({
        type: 'EXECUTE_SHORTCUT',
        actionId: { menuId: mId, actionId: 'act1' },
        selectionText: 'test selection',
      });
    }, menuId);

    const openedUrls = await waitForOpenedTabUrls(optionsPage);

    await stopMock();
    for (const p of context.pages()) {
      if (p !== optionsPage) await p.close().catch(() => {});
    }

    expect(openedUrls).toEqual([gemUrl]);
  });

  test('Gemini Skill URL opens gemini.google.com/app without hash and invokes skill', async ({ extensionId, context }) => {
    const skillUrl = 'https://gemini.google.com/app#skill=critical-match';
    let openedPage = null;

    const pageHandler = (p) => { openedPage = p; };
    context.on('page', pageHandler);

    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
    await optionsPage.waitForLoadState('networkidle');
    const stopMock = await serveMockGemini(context, 'https://gemini.google.com/app');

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

    await recordOpenedTabUrls(optionsPage);
    await optionsPage.evaluate((mId) => {
      chrome.runtime.sendMessage({
        type: 'EXECUTE_SHORTCUT',
        actionId: { menuId: mId, actionId: 'act1' },
        selectionText: 'sample text',
      });
    }, menuId);

    const openedUrls = await waitForOpenedTabUrls(optionsPage);

    // Wait for skill + prompt insertion into the mock editor
    let editorText = '';
    const textDeadline = Date.now() + 5000;
    while (Date.now() < textDeadline && openedPage) {
      editorText = await openedPage.locator('.ql-editor').textContent({ timeout: 500 }).catch(() => '');
      if (editorText && editorText.includes('sample text')) break;
      await optionsPage.waitForTimeout(150);
    }

    context.removeListener('page', pageHandler);
    await stopMock();
    for (const p of context.pages()) {
      if (p !== optionsPage) await p.close().catch(() => {});
    }

    expect(openedUrls).toEqual(['https://gemini.google.com/app']);
    expect(editorText).toContain('/critical-match');
    expect(editorText).toContain('Evaluate this: sample text');
  });
});
