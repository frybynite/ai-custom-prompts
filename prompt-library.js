// prompt-library.js
// Pure helpers for the reusable prompt library. No chrome.* or debug imports,
// so both the service worker and the options page can use this module.
//
// Prompt:    { id, name, text }
// ActionRef: { menuId, menuName, actionId, actionTitle }

const MAX_PROMPT_NAME_LENGTH = 50;

export function generatePromptId() {
  const timestamp = Date.now();
  const randomStr = Math.random().toString(36).substring(2, 7).padEnd(5, '0');
  return `prompt_${timestamp}_${randomStr}`;
}

export function findPrompt(config, promptId) {
  return (config?.prompts ?? []).find(p => p.id === promptId);
}

// Library text for a linked action, null for a broken link, else the manual text.
export function resolvePrompt(action, config) {
  if (action.promptId) {
    const prompt = findPrompt(config, action.promptId);
    return prompt ? prompt.text : null;
  }
  return action.prompt;
}

export function isBrokenPromptRef(action, config) {
  return !!action.promptId && !findPrompt(config, action.promptId);
}

export function actionMenuTitle(action, config) {
  return isBrokenPromptRef(action, config) ? `${action.title} (prompt missing)` : action.title;
}

// Yields [menu, action] pairs in menu order, then action order.
function* orderedActions(config) {
  const menus = [...(config?.menus ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const menu of menus) {
    const actions = [...(menu.actions ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const action of actions) {
      yield [menu, action];
    }
  }
}

function toRef(menu, action) {
  return { menuId: menu.id, menuName: menu.name, actionId: action.id, actionTitle: action.title };
}

// Remove redundant manual/cached prompt text on valid linked actions to save sync storage.
export function stripLinkedActionPrompts(config) {
  for (const [, action] of orderedActions(config)) {
    if (!action.promptId) continue;
    if (findPrompt(config, action.promptId)) {
      delete action.prompt;
    }
  }
}

export function findPromptUsage(config, promptId) {
  const refs = [];
  for (const [menu, action] of orderedActions(config)) {
    if (action.promptId === promptId) refs.push(toRef(menu, action));
  }
  return refs;
}

export function findBrokenPromptRefs(config) {
  const refs = [];
  for (const [menu, action] of orderedActions(config)) {
    if (isBrokenPromptRef(action, config)) refs.push(toRef(menu, action));
  }
  return refs;
}

export function unlinkPrompt(config, promptId, text) {
  let count = 0;
  for (const [, action] of orderedActions(config)) {
    if (action.promptId !== promptId) continue;
    delete action.promptId;
    action.prompt = text;
    count++;
  }
  return count;
}

export function detachMissingPromptRefs(config) {
  let count = 0;
  for (const [, action] of orderedActions(config)) {
    if (!isBrokenPromptRef(action, config)) continue;
    delete action.promptId;
    if (action.prompt === undefined) action.prompt = '';
    count++;
  }
  return count;
}

export function validatePromptName(name, prompts, excludeId = null) {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return 'Prompt name is required';
  if (trimmed.length > MAX_PROMPT_NAME_LENGTH) {
    return `Prompt name must be ${MAX_PROMPT_NAME_LENGTH} characters or less`;
  }
  const lower = trimmed.toLowerCase();
  const clash = (prompts ?? []).some(p => p.id !== excludeId && (p.name ?? '').trim().toLowerCase() === lower);
  if (clash) return `A prompt named "${trimmed}" already exists`;
  return null;
}

export function sortPromptsByName(prompts) {
  return [...(prompts ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export function computeDirtyPrompts(current, saved) {
  const dirty = new Set();
  const savedById = new Map((saved ?? []).map(p => [p.id, p]));
  const currentIds = new Set();
  for (const p of current ?? []) {
    currentIds.add(p.id);
    const s = savedById.get(p.id);
    if (!s || s.name !== p.name || s.text !== p.text) dirty.add(p.id);
  }
  for (const id of savedById.keys()) {
    if (!currentIds.has(id)) dirty.add(id);
  }
  return dirty;
}
