// options-prompts.js
// Renders the Prompts tab of the options page: the prompt list and the
// selected prompt's details. options.js owns saving, reverting and tabs.

import {
  generatePromptId,
  sortPromptsByName,
  computeDirtyPrompts,
  findPromptUsage,
  unlinkPrompt
} from './prompt-library.js';

/**
 * @param {object} ctx
 * @param {() => object} ctx.getConfig       current in-memory config
 * @param {() => void} ctx.onChange          called after any prompt edit or selection
 * @param {(refs: object[]) => void} ctx.onPromptRemoved  called after a prompt is removed;
 *        refs are the actions that were converted to manual prompts
 * @param {(menuId: string, actionId: string) => void} ctx.openAction
 * @param {Function} ctx.confirm             showConfirmModal
 * @param {(message: string) => void} ctx.showError
 */
export function initPromptsTab(ctx) {
  const listEl = document.getElementById('prompt-list');
  const detailEl = document.getElementById('prompt-detail-content');
  const emptyEl = document.getElementById('no-prompt-selected');
  const nameInput = document.getElementById('promptName');
  const textInput = document.getElementById('promptText');
  const usedByEl = document.getElementById('prompt-used-by');

  let selectedId = null;
  let savedPrompts = [];

  function prompts() {
    const config = ctx.getConfig();
    if (!Array.isArray(config.prompts)) config.prompts = [];
    return config.prompts;
  }

  function findSelected() {
    return prompts().find(p => p.id === selectedId) ?? null;
  }

  function dirtyIds() {
    return computeDirtyPrompts(prompts(), savedPrompts);
  }

  function renderList() {
    listEl.innerHTML = '';
    const dirty = dirtyIds();
    for (const prompt of sortPromptsByName(prompts())) {
      const item = document.createElement('div');
      item.className = 'menu-item prompt-item';
      item.dataset.promptId = prompt.id;
      if (prompt.id === selectedId) item.classList.add('selected');

      if (dirty.has(prompt.id)) {
        const indicator = document.createElement('span');
        indicator.className = 'menu-unsaved-indicator';
        item.appendChild(indicator);
      }

      const name = document.createElement('span');
      name.className = 'menu-name';
      name.textContent = prompt.name || '(unnamed)';
      item.appendChild(name);

      item.addEventListener('click', () => selectPrompt(prompt.id));
      listEl.appendChild(item);
    }
  }

  function renderUsedBy(prompt) {
    usedByEl.innerHTML = '';
    const refs = findPromptUsage(ctx.getConfig(), prompt.id);
    if (refs.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Not used by any action';
      usedByEl.appendChild(li);
      return;
    }
    for (const ref of refs) {
      const li = document.createElement('li');
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'btn-link';
      link.textContent = `${ref.menuName} > ${ref.actionTitle}`;
      link.addEventListener('click', () => ctx.openAction(ref.menuId, ref.actionId));
      li.appendChild(link);
      usedByEl.appendChild(li);
    }
  }

  function renderDetail() {
    const prompt = findSelected();
    if (!prompt) {
      selectedId = null;
      detailEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }
    emptyEl.classList.add('hidden');
    detailEl.classList.remove('hidden');
    nameInput.value = prompt.name;
    textInput.value = prompt.text;
    renderUsedBy(prompt);
  }

  function render() {
    renderList();
    renderDetail();
  }

  // Copies the detail form into the in-memory prompt.
  function syncFormToConfig() {
    const prompt = findSelected();
    if (!prompt) return;
    prompt.name = nameInput.value.trim();
    prompt.text = textInput.value.trim();
  }

  function selectPrompt(id) {
    syncFormToConfig();
    selectedId = id;
    render();
    ctx.onChange();
  }

  // Removes a prompt after confirmation. Actions linked to it become manual
  // prompts that keep its text. Resolves to true if the prompt was removed.
  async function confirmRemovePrompt(promptId, title = 'Delete Prompt') {
    syncFormToConfig();
    const prompt = prompts().find(p => p.id === promptId);
    if (!prompt) return false;

    const refs = findPromptUsage(ctx.getConfig(), promptId);
    const message = refs.length === 0
      ? `Delete "${prompt.name}"?`
      : `"${prompt.name}" is used by:\n${refs.map(r => `${r.menuName} > ${r.actionTitle}`).join('\n')}\nThose actions will keep the text as a manual prompt.`;
    if (!(await ctx.confirm(title, message, 'warning'))) return false;

    unlinkPrompt(ctx.getConfig(), promptId, prompt.text);
    const config = ctx.getConfig();
    config.prompts = config.prompts.filter(p => p.id !== promptId);
    if (selectedId === promptId) selectedId = null;
    render();
    ctx.onPromptRemoved(refs);
    ctx.onChange();
    return true;
  }

  function uniqueNewName() {
    const taken = new Set(prompts().map(p => p.name.toLowerCase()));
    let name = 'New Prompt';
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `New Prompt ${n}`;
    return name;
  }

  function addPrompt() {
    syncFormToConfig();
    const prompt = { id: generatePromptId(), name: uniqueNewName(), text: '' };
    prompts().push(prompt);
    selectedId = prompt.id;
    render();
    ctx.onChange();
    nameInput.focus();
    nameInput.select();
  }

  function handleInput() {
    syncFormToConfig();
    renderList();
    ctx.onChange();
  }

  nameInput.addEventListener('input', handleInput);
  textInput.addEventListener('input', handleInput);
  document.getElementById('add-prompt').addEventListener('click', addPrompt);
  document.getElementById('delete-prompt').addEventListener('click', () => {
    if (selectedId) confirmRemovePrompt(selectedId);
  });

  return {
    render,
    selectPrompt,
    syncFormToConfig,
    confirmRemovePrompt,
    selectedPromptId: () => selectedId,
    setSavedPrompts(list) {
      savedPrompts = structuredClone(list ?? []);
      render();
    },
    dirtyIds
  };
}
