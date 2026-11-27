// options-prompts.js
// Renders the Prompts tab of the options page: the prompt list and the
// selected prompt's details. options.js owns saving, reverting and tabs.

import {
  generatePromptId,
  sortPromptsByName,
  computeDirtyPrompts,
  findPromptUsage
} from './prompt-library.js';

/**
 * @param {object} ctx
 * @param {() => object} ctx.getConfig       current in-memory config
 * @param {() => void} ctx.onChange          called after any prompt edit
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

  return {
    render,
    selectPrompt,
    syncFormToConfig,
    selectedPromptId: () => selectedId,
    setSavedPrompts(list) {
      savedPrompts = structuredClone(list ?? []);
      render();
    },
    dirtyIds
  };
}
