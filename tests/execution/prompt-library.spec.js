// tests/execution/prompt-library.spec.js
import { test, expect } from '../fixtures/extension.js';

/**
 * Prompt library helper tests (prompt-library.js).
 *
 * The module is pure, so each test imports it inside the extension page
 * and returns plain data.
 */

function fixtureConfig() {
  return {
    prompts: [{ id: 'prompt_1_aaaaa', name: 'Fit Match', text: 'Library text' }],
    menus: [
      { id: 'm2', name: 'Second', order: 2, actions: [{ id: 'a3', title: 'C', order: 1, promptId: 'prompt_1_aaaaa', prompt: 'old' }] },
      { id: 'm1', name: 'First', order: 1, actions: [
        { id: 'a1', title: 'A', order: 1, promptId: 'prompt_1_aaaaa', prompt: 'old' },
        { id: 'a2', title: 'B', order: 2, prompt: 'Manual' },
        { id: 'a4', title: 'D', order: 3, promptId: 'prompt_gone', prompt: 'cached' }
      ] }
    ]
  };
}

// Loads the module as globalThis.m in the extension page, then runs fn(config)
// there. fn is passed to page.evaluate directly because the extension CSP
// forbids eval and new Function.
async function run(page, fn) {
  await page.evaluate(async () => { globalThis.m = await import('./prompt-library.js'); });
  return page.evaluate(fn, fixtureConfig());
}

const action = (cfg, id) => cfg.menus.flatMap(mn => mn.actions).find(a => a.id === id);

test.describe('Prompt library helpers', () => {
  test('PL-01: resolvePrompt returns library text, manual text, or null', async ({ optionsPage }) => {
    const r = await run(optionsPage, (cfg) => {
      const find = id => cfg.menus.flatMap(mn => mn.actions).find(a => a.id === id);
      return ['a1', 'a2', 'a4'].map(id => m.resolvePrompt(find(id), cfg));
    });
    expect(r).toEqual(['Library text', 'Manual', null]);
  });

  test('PL-02: actionMenuTitle flags broken references', async ({ optionsPage }) => {
    const r = await run(optionsPage, (cfg) => {
      const find = id => cfg.menus.flatMap(mn => mn.actions).find(a => a.id === id);
      return [m.actionMenuTitle(find('a1'), cfg), m.actionMenuTitle(find('a4'), cfg)];
    });
    expect(r).toEqual(['A', 'D (prompt missing)']);
  });

  test('PL-03: stripLinkedActionPrompts removes prompt on valid linked actions only', async ({ optionsPage }) => {
    const cfg = await run(optionsPage, (cfg) => { m.stripLinkedActionPrompts(cfg); return cfg; });
    expect('prompt' in action(cfg, 'a1')).toBe(false);
    expect('prompt' in action(cfg, 'a3')).toBe(false);
    expect(action(cfg, 'a2').prompt).toBe('Manual');
    expect(action(cfg, 'a4').prompt).toBe('cached');
  });

  test('PL-04: findPromptUsage lists actions in menu then action order', async ({ optionsPage }) => {
    const r = await run(optionsPage, (cfg) => m.findPromptUsage(cfg, 'prompt_1_aaaaa'));
    expect(r).toEqual([
      { menuId: 'm1', menuName: 'First', actionId: 'a1', actionTitle: 'A' },
      { menuId: 'm2', menuName: 'Second', actionId: 'a3', actionTitle: 'C' }
    ]);
  });

  test('PL-05: unlinkPrompt converts referencing actions to manual', async ({ optionsPage }) => {
    const { count, cfg } = await run(optionsPage, (cfg) => {
      const count = m.unlinkPrompt(cfg, 'prompt_1_aaaaa', 'Library text');
      return { count, cfg };
    });
    expect(count).toBe(2);
    for (const id of ['a1', 'a3']) {
      expect('promptId' in action(cfg, id)).toBe(false);
      expect(action(cfg, id).prompt).toBe('Library text');
    }
  });

  test('PL-06: detachMissingPromptRefs keeps cached text', async ({ optionsPage }) => {
    const { count, cfg } = await run(optionsPage, (cfg) => ({ count: m.detachMissingPromptRefs(cfg), cfg }));
    expect(count).toBe(1);
    expect('promptId' in action(cfg, 'a4')).toBe(false);
    expect(action(cfg, 'a4').prompt).toBe('cached');
    expect(action(cfg, 'a1').promptId).toBe('prompt_1_aaaaa');
  });

  test('PL-07: findBrokenPromptRefs lists only broken references', async ({ optionsPage }) => {
    const r = await run(optionsPage, (cfg) => m.findBrokenPromptRefs(cfg));
    expect(r).toEqual([{ menuId: 'm1', menuName: 'First', actionId: 'a4', actionTitle: 'D' }]);
  });

  test('PL-08: validatePromptName enforces required, length and unique names', async ({ optionsPage }) => {
    const r = await run(optionsPage, (cfg) => [
      m.validatePromptName('', cfg.prompts),
      m.validatePromptName('x'.repeat(51), cfg.prompts),
      m.validatePromptName('  fit match ', cfg.prompts),
      m.validatePromptName('Fit Match', cfg.prompts, 'prompt_1_aaaaa'),
      m.validatePromptName('x'.repeat(50), cfg.prompts)
    ]);
    expect(r).toEqual([
      'Prompt name is required',
      'Prompt name must be 50 characters or less',
      'A prompt named "fit match" already exists',
      null,
      null
    ]);
  });

  test('PL-09: sortPromptsByName sorts without regard to case and copies', async ({ optionsPage }) => {
    const r = await run(optionsPage, () => {
      const input = [{ id: '1', name: 'beta' }, { id: '2', name: 'Alpha' }, { id: '3', name: 'gamma' }];
      const sorted = m.sortPromptsByName(input);
      return { sorted: sorted.map(p => p.name), input: input.map(p => p.name) };
    });
    expect(r.sorted).toEqual(['Alpha', 'beta', 'gamma']);
    expect(r.input).toEqual(['beta', 'Alpha', 'gamma']);
  });

  test('PL-10: computeDirtyPrompts finds added, changed and deleted prompts', async ({ optionsPage }) => {
    const r = await run(optionsPage, () => {
      const p1 = { id: 'p1', name: 'One', text: 'a' };
      const p2 = { id: 'p2', name: 'Two', text: 'b' };
      const p3 = { id: 'p3', name: 'Three', text: 'c' };
      const changed = [...m.computeDirtyPrompts([{ ...p1, text: 'changed' }, p3], [p1, p2])].sort();
      const same = [...m.computeDirtyPrompts([p1, p2], [{ ...p1 }, { ...p2 }])];
      return { changed, same };
    });
    expect(r.changed).toEqual(['p1', 'p2', 'p3']);
    expect(r.same).toEqual([]);
  });

  test('PL-11: generatePromptId uses the prompt id format', async ({ optionsPage }) => {
    const [a, b] = await run(optionsPage, () => [m.generatePromptId(), m.generatePromptId()]);
    expect(a).toMatch(/^prompt_\d+_[a-z0-9]{5}$/);
    expect(b).toMatch(/^prompt_\d+_[a-z0-9]{5}$/);
    expect(a).not.toBe(b);
  });
});
