/**
 * Multi AI Workspace v1.1.1 - Workspace Controller
 *
 * New in v1.1.0:
 * 1. Workspace Presets: 1-click switch in top bar + save/delete custom presets + JSON backup.
 * 2. Per-panel "Copy Last Response" (📋) button for instant handoff to AI Team Studio.
 * 3. Variable Prompt Templates (`{{topic}}`) with auto-opened fill & apply/send modal.
 */

import { APP_VERSION, DISPATCH_RESULT, LAYOUTS, MESSAGE_TYPES, TEMPLATE_TAGS } from '../utils/constants.js';
import { localStore } from '../storage/store.js';
import { validateCustomProvider, validatePromptText } from '../security/input-validator.js';
import { createTranslator } from '../i18n/messages.js';
import { extractTemplateVariables, fillTemplateVariables } from '../utils/template-vars.js';
import { computeSoloSelection, classifyWorkspaceShortcut } from '../utils/response-bundle.js';
import { bindPromptEditor } from './prompt-editor.js';

const state = {
  settings: null,
  workspace: null,
  providers: [],
  presets: [],
  maximizedPanelId: null,
  isDispatching: false,
  pendingTemplateContent: '',
  activeTemplateTag: 'all',
  sleepingPanels: new Set(),
  t: createTranslator('ko'),
  framesByPanelId: new Map(),
  panelStatuses: new Map()
};

let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3000);
}

function sendMessage(type, payload = {}) {
  return new Promise((resolve) => {
    if (!globalThis.chrome?.runtime?.sendMessage) {
      resolve({ ok: false, error: 'runtime unavailable' });
      return;
    }
    chrome.runtime.sendMessage({ type, payload }, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(res || { ok: false });
    });
  });
}

function showConfirmDialog(message) {
  return new Promise((resolve) => {
    const dialog = document.getElementById('confirmDialog');
    const msgEl = document.getElementById('confirmMessage');
    const okBtn = document.getElementById('confirmOkBtn');
    const cancelBtn = document.getElementById('confirmCancelBtn');
    msgEl.textContent = message;

    const cleanup = (result) => {
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      if (dialog.open) dialog.close();
      resolve(result);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    dialog.showModal();
  });
}

function getProviderById(id) {
  return state.providers.find((p) => p.id === id) || state.providers[0];
}

function getPresetLabel(preset) {
  return preset.nameKey ? state.t(preset.nameKey) : preset.name;
}

function renderPresetSelect() {
  const select = document.getElementById('presetSelect');
  if (!select) return;
  select.replaceChildren();

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = `⚡ ${state.t('presetSelectLabel')}`;
  select.appendChild(placeholder);

  for (const preset of state.presets) {
    const opt = document.createElement('option');
    opt.value = preset.id;
    opt.textContent = getPresetLabel(preset);
    select.appendChild(opt);
  }
}

function statusPillClass(code) {
  if (code === DISPATCH_RESULT.SENT || code === DISPATCH_RESULT.FILLED) return 'status-pill status-sent';
  if (code === DISPATCH_RESULT.SENDING) return 'status-pill status-sending';
  if (code === DISPATCH_RESULT.ERROR) return 'status-pill status-error';
  if (code && code !== DISPATCH_RESULT.IDLE) return 'status-pill status-warn';
  return 'status-pill';
}

function updatePanelStatusPill(panelId, code) {
  state.panelStatuses.set(panelId, code || DISPATCH_RESULT.IDLE);
  const pill = document.querySelector(`[data-status-panel="${panelId}"]`);
  if (!pill) return;
  pill.className = statusPillClass(code);
  pill.textContent = state.t(`status${code || DISPATCH_RESULT.IDLE}`);
}

function applyThemeAndLocale() {
  document.documentElement.setAttribute('data-theme', state.settings.theme || 'light');
  document.documentElement.setAttribute('lang', state.settings.language || 'ko');
  state.t = createTranslator(state.settings.language);

  document.getElementById('quickLangSelect').value = state.settings.language;
  document.getElementById('langSelect').value = state.settings.language;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = state.t(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', state.t(el.getAttribute('data-i18n-placeholder')));
  });
  document.getElementById('promptBar').classList.toggle('hidden', !state.settings.showPromptBar);
  renderPresetSelect();

  for (const [panelId, code] of state.panelStatuses.entries()) {
    updatePanelStatusPill(panelId, code);
  }
}

function targetPanelCountForLayout(layout) {
  if (layout === LAYOUTS.ONE_BY_TWO) return 2;
  if (layout === LAYOUTS.TWO_BY_TWO) return 4;
  return 3;
}

function ensurePanelCount(layout) {
  const needed = targetPanelCountForLayout(layout);
  const defaults = ['chatgpt', 'gemini', 'claude', 'meta-muse'];
  while (state.workspace.panels.length < needed) {
    const idx = state.workspace.panels.length;
    state.workspace.panels.push({
      panelId: `p${Date.now()}_${idx}`,
      providerId: defaults[idx % defaults.length],
      selected: true,
      weight: 1
    });
  }
}

async function reloadPanelsInPlace(panels) {
  const targets = panels.map((p) => {
    const provider = getProviderById(p.providerId);
    return { panelId: p.panelId, providerId: provider.id, url: provider.url };
  });

  const res = await sendMessage(MESSAGE_TYPES.RELOAD_FRAMES, { targets });
  const reloadedSet = new Set(Array.isArray(res?.reloaded) ? res.reloaded : []);

  for (const p of panels) {
    if (!reloadedSet.has(p.panelId)) {
      const frame = state.framesByPanelId.get(p.panelId);
      if (frame) frame.src = getProviderById(p.providerId).url;
    }
  }
}

function createSplitter(leftPanel, rightPanel, leftEl, rightEl, stageEl) {
  const splitter = document.createElement('div');
  splitter.className = 'splitter';

  splitter.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    splitter.classList.add('dragging');
    stageEl.classList.add('dragging');

    const startX = e.clientX;
    const leftRect = leftEl.getBoundingClientRect();
    const rightRect = rightEl.getBoundingClientRect();
    const totalPx = leftRect.width + rightRect.width;
    const totalWeight = (leftPanel.weight || 1) + (rightPanel.weight || 1);

    const onMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const nextLeftPx = Math.max(220, Math.min(totalPx - 220, leftRect.width + dx));
      const ratio = nextLeftPx / totalPx;
      leftPanel.weight = Number((totalWeight * ratio).toFixed(3));
      rightPanel.weight = Number((totalWeight * (1 - ratio)).toFixed(3));
      leftEl.style.flex = `${leftPanel.weight} 1 0px`;
      rightEl.style.flex = `${rightPanel.weight} 1 0px`;
    };

    const onUp = () => {
      splitter.classList.remove('dragging');
      stageEl.classList.remove('dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      localStore.saveWorkspace(state.workspace);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  return splitter;
}


function syncPanelSelectionUi() {
  const visibleCount = targetPanelCountForLayout(state.workspace.layout);
  const visibleSlice = state.workspace.panels.slice(0, visibleCount);
  const selectedCount = visibleSlice.filter((vp) => vp.selected !== false).length;

  visibleSlice.forEach((vp) => {
    const cb = document.querySelector(`[data-select-panel="${vp.panelId}"]`);
    if (cb) cb.checked = vp.selected !== false;

    const soloBtn = document.querySelector(`[data-solo-panel="${vp.panelId}"]`);
    if (soloBtn) {
      const isSolo = visibleSlice.length > 1 && selectedCount === 1 && vp.selected !== false;
      soloBtn.classList.toggle('btn-accent-soft', isSolo);
    }
  });
}

function renderStage({ preserveFrames = true } = {}) {
  const stage = document.getElementById('stage');
  const layout = state.workspace.layout || LAYOUTS.ONE_BY_THREE;
  ensurePanelCount(layout);

  const visibleCount = targetPanelCountForLayout(layout);
  const visiblePanels = state.workspace.panels.slice(0, visibleCount);
  const isGrid = layout === LAYOUTS.TWO_BY_TWO;

  stage.classList.toggle('grid-2x2', isGrid);
  document.querySelectorAll('[data-layout]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layout === layout);
  });

  const nextFrameMap = new Map();
  stage.replaceChildren();
  const panelElements = [];

  visiblePanels.forEach((panel, index) => {
    const provider = getProviderById(panel.providerId);
    const isMax = state.maximizedPanelId === panel.panelId;
    const hideBecauseOtherMax = Boolean(state.maximizedPanelId && !isMax);

    const panelEl = document.createElement('section');
    panelEl.className = `panel${isMax ? ' maximized' : ''}${hideBecauseOtherMax ? ' hidden' : ''}`;
    if (!isGrid) {
      panelEl.style.flex = `${panel.weight || 1} 1 0px`;
    }

    const header = document.createElement('div');
    header.className = 'panel-header';

    const left = document.createElement('div');
    left.className = 'panel-left';

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.dataset.selectPanel = panel.panelId;
    check.checked = panel.selected !== false;
    check.title = state.t('panelSelectTip');
    check.addEventListener('change', async () => {
      panel.selected = check.checked;
      syncPanelSelectionUi();
      await localStore.saveWorkspace(state.workspace);
    });

    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.backgroundColor = provider.accent;

    const select = document.createElement('select');
    select.className = 'provider-select';
    for (const optProvider of state.providers) {
      const opt = document.createElement('option');
      opt.value = optProvider.id;
      opt.textContent = optProvider.name;
      opt.selected = optProvider.id === provider.id;
      select.appendChild(opt);
    }
    select.addEventListener('change', async () => {
      panel.providerId = select.value;
      panel.lastUrl = null;
      const nextProvider = getProviderById(panel.providerId);
      dot.style.backgroundColor = nextProvider.accent;
      updatePanelStatusPill(panel.panelId, DISPATCH_RESULT.IDLE);
      const frame = state.framesByPanelId.get(panel.panelId);
      if (frame) frame.src = nextProvider.url;
      await localStore.saveWorkspace(state.workspace);
    });

    const statusPill = document.createElement('span');
    statusPill.dataset.statusPanel = panel.panelId;
    const existingStatus = state.panelStatuses.get(panel.panelId) || DISPATCH_RESULT.IDLE;
    statusPill.className = statusPillClass(existingStatus);
    statusPill.textContent = state.t(`status${existingStatus}`);

    left.append(check, dot, select, statusPill);

    const actions = document.createElement('div');
    actions.className = 'panel-actions';

    const makeIconBtn = (label, titleKey, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn-icon';
      b.textContent = label;
      b.title = state.t(titleKey);
      b.addEventListener('click', onClick);
      return b;
    };

    const visibleSlice = state.workspace.panels.slice(0, visibleCount);
    const isSoloActive =
      visibleSlice.length > 1 &&
      visibleSlice.every((vp) => (vp.panelId === panel.panelId ? vp.selected !== false : vp.selected === false));

    const soloBtn = document.createElement('button');
    soloBtn.type = 'button';
    soloBtn.className = isSoloActive ? 'btn btn-accent-soft' : 'btn';
    soloBtn.style.padding = '1px 6px';
    soloBtn.style.fontSize = '11px';
    soloBtn.dataset.soloPanel = panel.panelId;
    soloBtn.textContent = state.t('panelSoloBtn');
    soloBtn.title = state.t('panelSoloTip');
    soloBtn.addEventListener('click', async () => {
      const curCount = targetPanelCountForLayout(state.workspace.layout);
      const curSlice = state.workspace.panels.slice(0, curCount);
      const updated = computeSoloSelection(curSlice, panel.panelId);
      updated.forEach((u, idx) => { state.workspace.panels[idx].selected = u.selected; });
      syncPanelSelectionUi();
      await localStore.saveWorkspace(state.workspace);
      const nowSolo = updated.filter((u) => u.selected).length === 1;
      showToast(nowSolo ? `${provider.name}${state.t('toastSoloOn')}` : state.t('toastSoloOff'));
    });

    const sleepBtn = makeIconBtn('💤', 'panelSleepTip', async () => {
      const frame = state.framesByPanelId.get(panel.panelId);
      const overlay = document.querySelector(`[data-sleep-overlay="${panel.panelId}"]`);
      if (!frame || !overlay) return;
      const isSleeping = state.sleepingPanels.has(panel.panelId);
      if (isSleeping) {
        state.sleepingPanels.delete(panel.panelId);
        const prov = getProviderById(panel.providerId);
        const resume = Boolean(state.settings?.restoreLastUrls && panel.lastUrl && panel.lastUrl.startsWith('https://'));
        frame.src = resume ? panel.lastUrl : prov.url;
        overlay.classList.add('hidden');
      } else {
        // Snapshot current URL before sleeping
        const prov = getProviderById(panel.providerId);
        const snap = await sendMessage(MESSAGE_TYPES.SNAPSHOT_FRAME_URLS, {
          targets: [{ panelId: panel.panelId, providerId: prov.id, url: prov.url }]
        });
        if (snap?.ok && snap.urls?.[panel.panelId]) {
          panel.lastUrl = snap.urls[panel.panelId];
          await localStore.saveWorkspace(state.workspace);
        }
        state.sleepingPanels.add(panel.panelId);
        frame.src = 'about:blank';
        overlay.classList.remove('hidden');
      }
    });

    const reloadBtn = makeIconBtn('↻', 'panelReload', () => {
      if (state.sleepingPanels.has(panel.panelId)) {
        state.sleepingPanels.delete(panel.panelId);
        document.querySelector(`[data-sleep-overlay="${panel.panelId}"]`)?.classList.add('hidden');
      }
      reloadPanelsInPlace([panel]);
    });

    const loginTabBtn = makeIconBtn('↗', 'panelOpenTab', () => {
      sendMessage(MESSAGE_TYPES.OPEN_EXTERNAL_LOGIN, { url: getProviderById(panel.providerId).url });
    });

    const maxBtn = makeIconBtn(isMax ? '⤡' : '⤢', 'panelMaximize', () => {
      state.maximizedPanelId = isMax ? null : panel.panelId;
      renderStage({ preserveFrames: true });
    });

    actions.append(soloBtn, sleepBtn, reloadBtn, loginTabBtn, maxBtn);

    if (index > 0 && !state.maximizedPanelId) {
      actions.append(
        makeIconBtn('←', 'panelMoveLeft', async () => {
          const arr = state.workspace.panels;
          [arr[index - 1], arr[index]] = [arr[index], arr[index - 1]];
          await localStore.saveWorkspace(state.workspace);
          renderStage({ preserveFrames: true });
        })
      );
    }

    if (index < visiblePanels.length - 1 && !state.maximizedPanelId) {
      actions.append(
        makeIconBtn('→', 'panelMoveRight', async () => {
          const arr = state.workspace.panels;
          [arr[index], arr[index + 1]] = [arr[index + 1], arr[index]];
          await localStore.saveWorkspace(state.workspace);
          renderStage({ preserveFrames: true });
        })
      );
    }

    header.append(left, actions);

    const frameWrap = document.createElement('div');
    frameWrap.className = 'panel-frame-wrap';

    let iframe = preserveFrames ? state.framesByPanelId.get(panel.panelId) : null;
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.className = 'panel-frame';
      iframe.setAttribute('allow', 'clipboard-read; clipboard-write; microphone');
      const shouldResume = Boolean(state.settings?.restoreLastUrls && panel.lastUrl && panel.lastUrl.startsWith('https://'));
      iframe.src = shouldResume ? panel.lastUrl : provider.url;
    }
    nextFrameMap.set(panel.panelId, iframe);
    frameWrap.appendChild(iframe);

    const sleepOverlay = document.createElement('div');
    sleepOverlay.className = state.sleepingPanels.has(panel.panelId) ? 'sleep-overlay' : 'sleep-overlay hidden';
    sleepOverlay.dataset.sleepOverlay = panel.panelId;
    const sleepLabel = document.createElement('div');
    sleepLabel.textContent = `💤 ${provider.name} · ${state.t('panelSleepingTitle')}`;
    const wakeBtn = document.createElement('button');
    wakeBtn.type = 'button';
    wakeBtn.className = 'btn btn-primary';
    wakeBtn.textContent = state.t('panelWakeBtn');
    wakeBtn.addEventListener('click', () => {
      state.sleepingPanels.delete(panel.panelId);
      const prov = getProviderById(panel.providerId);
      const resume = Boolean(state.settings?.restoreLastUrls && panel.lastUrl && panel.lastUrl.startsWith('https://'));
      iframe.src = resume ? panel.lastUrl : prov.url;
      sleepOverlay.classList.add('hidden');
    });
    sleepOverlay.append(sleepLabel, wakeBtn);
    frameWrap.appendChild(sleepOverlay);

    panelEl.append(header, frameWrap);
    panelElements.push({ panel, panelEl });
  });

  state.framesByPanelId = nextFrameMap;

  panelElements.forEach(({ panel, panelEl }, idx) => {
    stage.appendChild(panelEl);
    if (!isGrid && !state.maximizedPanelId && idx < panelElements.length - 1) {
      const nextEntry = panelElements[idx + 1];
      stage.appendChild(createSplitter(panel, nextEntry.panel, panelEl, nextEntry.panelEl, stage));
    }
  });
}

function setDispatchButtonsDisabled(disabled) {
  document.getElementById('sendSelectedBtn').disabled = disabled;
  document.getElementById('fillSelectedBtn').disabled = disabled;
}

async function broadcastPromptToSelected({ autoSend = true } = {}) {
  if (state.isDispatching) return;

  const input = document.getElementById('promptInput');
  const check = validatePromptText(input.value);
  if (!check.valid) {
    showToast(state.t('toastEmpty'));
    return;
  }

  const visibleCount = targetPanelCountForLayout(state.workspace.layout);
  const selectedPanels = state.workspace.panels
    .slice(0, visibleCount)
    .filter((p) => p.selected !== false);

  if (selectedPanels.length === 0) {
    showToast(state.t('toastNoTarget'));
    return;
  }

  state.isDispatching = true;
  setDispatchButtonsDisabled(true);

  try {
    const targets = selectedPanels.map((p) => {
      const provider = getProviderById(p.providerId);
      updatePanelStatusPill(p.panelId, DISPATCH_RESULT.SENDING);
      return { panelId: p.panelId, providerId: provider.id, url: provider.url };
    });

    navigator.clipboard?.writeText(check.value).catch(() => {});

    const res = await sendMessage(MESSAGE_TYPES.DISPATCH_TO_FRAMES, {
      prompt: check.value,
      targets,
      autoSend,
      protectDrafts: Boolean(state.settings.protectDrafts)
    });

    const results = res?.results || {};
    let anySent = false;
    for (const t of targets) {
      const status = results[t.panelId] || DISPATCH_RESULT.ERROR;
      updatePanelStatusPill(t.panelId, status);
      if (status === DISPATCH_RESULT.SENT) anySent = true;
    }

    if (state.settings.savePromptHistory && !res?.duplicate) {
      await localStore.addHistory({
        prompt: check.value,
        targets: targets.map((t) => t.providerId)
      });
    }

    if (autoSend && anySent) {
      input.value = '';
    }
    showToast(autoSend ? state.t('toastSentSummary') : state.t('toastFilledSummary'));
  } finally {
    state.isDispatching = false;
    setDispatchButtonsDisabled(false);
  }
}

async function copyUnifiedPrompt() {
  const input = document.getElementById('promptInput');
  const check = validatePromptText(input.value);
  if (!check.valid) {
    showToast(state.t('toastEmpty'));
    return;
  }
  try {
    await navigator.clipboard.writeText(check.value);
    showToast(state.t('toastCopied'));
  } catch {
    showToast(state.t('toastCopyFail'));
  }
}

async function applyPresetById(presetId) {
  const preset = state.presets.find((p) => p.id === presetId);
  if (!preset) return;

  state.workspace.layout = preset.layout || LAYOUTS.ONE_BY_THREE;
  state.maximizedPanelId = null;
  ensurePanelCount(state.workspace.layout);

  preset.providerIds.forEach((pid, idx) => {
    const validProvider = getProviderById(pid);
    const panel = state.workspace.panels[idx];
    if (panel && validProvider) {
      const changed = panel.providerId !== validProvider.id;
      panel.providerId = validProvider.id;
      panel.selected = true;
      panel.weight = 1;
      if (changed) {
        const frame = state.framesByPanelId.get(panel.panelId);
        if (frame) frame.src = validProvider.url;
        updatePanelStatusPill(panel.panelId, DISPATCH_RESULT.IDLE);
      }
    }
  });

  await localStore.saveWorkspace(state.workspace);
  renderStage({ preserveFrames: true });
  showToast(`${getPresetLabel(preset)} · ${state.t('toastPresetApplied')}`);
}

async function renderCustomPresetList() {
  const container = document.getElementById('customPresetList');
  const list = await localStore.getCustomPresets();
  container.replaceChildren();

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = state.t('presetEmpty');
    container.appendChild(empty);
    return;
  }

  for (const pr of list) {
    const card = document.createElement('div');
    card.className = 'list-card';
    const row = document.createElement('div');
    row.className = 'list-row';
    const title = document.createElement('strong');
    title.textContent = `${pr.name} (${pr.layout})`;

    const btns = document.createElement('div');
    btns.className = 'topbar-group';

    const useBtn = document.createElement('button');
    useBtn.type = 'button';
    useBtn.className = 'btn';
    useBtn.textContent = state.t('useBtn');
    useBtn.addEventListener('click', async () => {
      await applyPresetById(pr.id);
      document.getElementById('presetDialog').close();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger';
    delBtn.textContent = state.t('deleteBtn');
    delBtn.addEventListener('click', async () => {
      await localStore.deleteCustomPreset(pr.id);
      state.presets = await localStore.getAllPresets();
      renderPresetSelect();
      await renderCustomPresetList();
      showToast(state.t('toastPresetDeleted'));
    });

    btns.append(useBtn, delBtn);
    row.append(title, btns);

    const sub = document.createElement('div');
    sub.className = 'muted';
    sub.textContent = pr.providerIds.map((id) => getProviderById(id).name).join(' · ');

    card.append(row, sub);
    container.appendChild(card);
  }
}

function openTemplateWithVars(content) {
  const vars = extractTemplateVariables(content);
  if (vars.length === 0) {
    document.getElementById('promptInput').value = content;
    document.getElementById('historyDialog').close();
    return;
  }

  state.pendingTemplateContent = content;
  const fieldsEl = document.getElementById('templateVarFields');
  fieldsEl.replaceChildren();

  for (const varName of vars) {
    const wrap = document.createElement('div');
    wrap.className = 'form-field';
    const label = document.createElement('label');
    label.textContent = varName;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'text-input';
    input.dataset.varName = varName;
    input.placeholder = `{{${varName}}}`;
    wrap.append(label, input);
    fieldsEl.appendChild(wrap);
  }

  document.getElementById('historyDialog').close();
  document.getElementById('templateVarDialog').showModal();
  fieldsEl.querySelector('input')?.focus();
}

function collectFilledTemplate() {
  const values = {};
  document.querySelectorAll('#templateVarFields input[data-var-name]').forEach((input) => {
    values[input.dataset.varName] = input.value;
  });
  return fillTemplateVariables(state.pendingTemplateContent, values);
}

function resetCustomAiForm() {
  document.getElementById('customAiEditId').value = '';
  document.getElementById('customAiName').value = '';
  document.getElementById('customAiUrl').value = '';
  document.getElementById('customAiColor').value = '#0ea5e9';
  document.getElementById('customAiSubmitBtn').textContent = state.t('customAddSubmit');
  document.getElementById('customAiCancelEditBtn').hidden = true;
}

async function renderCustomAiList() {
  const container = document.getElementById('customAiList');
  const customList = await localStore.getCustomProviders();
  container.replaceChildren();

  if (customList.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = state.t('customEmpty');
    container.appendChild(empty);
    return;
  }

  for (const cp of customList) {
    const card = document.createElement('div');
    card.className = 'list-card';

    const row = document.createElement('div');
    row.className = 'list-row';

    const left = document.createElement('div');
    left.className = 'topbar-group';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.backgroundColor = cp.accent;
    const title = document.createElement('strong');
    title.textContent = cp.name;
    left.append(dot, title);

    const btnGroup = document.createElement('div');
    btnGroup.className = 'topbar-group';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn';
    editBtn.textContent = state.t('editBtn');
    editBtn.addEventListener('click', () => {
      document.getElementById('customAiEditId').value = cp.id;
      document.getElementById('customAiName').value = cp.name;
      document.getElementById('customAiUrl').value = cp.url;
      document.getElementById('customAiColor').value = cp.accent || '#0ea5e9';
      document.getElementById('customAiSubmitBtn').textContent = state.t('customUpdateSubmit');
      document.getElementById('customAiCancelEditBtn').hidden = false;
      document.getElementById('customAiName').focus();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger';
    delBtn.textContent = state.t('deleteBtn');
    delBtn.addEventListener('click', async () => {
      await localStore.deleteCustomProvider(cp.id);
      if (document.getElementById('customAiEditId').value === cp.id) {
        resetCustomAiForm();
      }
      state.providers = await localStore.getAllProviders();
      state.workspace = await localStore.getWorkspace();
      await sendMessage(MESSAGE_TYPES.SYNC_CUSTOM_DOMAINS);
      await renderCustomAiList();
      renderStage({ preserveFrames: true });
      showToast(state.t('toastCustomDeleted'));
    });

    btnGroup.append(editBtn, delBtn);
    row.append(left, btnGroup);

    const urlEl = document.createElement('div');
    urlEl.className = 'muted';
    urlEl.textContent = cp.url;

    card.append(row, urlEl);
    container.appendChild(card);
  }
}

async function renderHistoryDialog() {
  const tplList = document.getElementById('templateList');
  const histList = document.getElementById('historyList');
  const tagBar = document.getElementById('templateTagBar');
  if (tagBar) {
    tagBar.replaceChildren();
    const tagDefs = [
      { id: 'all', key: 'tagAll' },
      { id: 'general', key: 'tagGeneral' },
      { id: 'coding', key: 'tagCoding' },
      { id: 'planning', key: 'tagPlanning' },
      { id: 'translation', key: 'tagTranslation' },
      { id: 'review', key: 'tagReview' }
    ];
    for (const td of tagDefs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = state.activeTemplateTag === td.id ? 'btn active' : 'btn';
      b.textContent = state.t(td.key);
      b.addEventListener('click', () => {
        state.activeTemplateTag = td.id;
        renderHistoryDialog();
      });
      tagBar.appendChild(b);
    }
  }

  const searchQuery = document.getElementById('historySearchInput')?.value || '';
  const [templates, history] = await Promise.all([
    localStore.getTemplates(state.activeTemplateTag),
    localStore.getHistory(searchQuery)
  ]);

  tplList.replaceChildren();
  if (templates.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = state.t('noItems');
    tplList.appendChild(empty);
  } else {
    for (const tpl of templates) {
      const card = document.createElement('div');
      card.className = 'list-card';
      const tagKeyMap = {
        general: 'tagGeneral',
        coding: 'tagCoding',
        planning: 'tagPlanning',
        translation: 'tagTranslation',
        review: 'tagReview'
      };
      const title = document.createElement('strong');
      title.textContent = `[${state.t(tagKeyMap[tpl.tag] || 'tagGeneral')}] ${tpl.title}`;
      const body = document.createElement('div');
      body.className = 'list-text';
      body.textContent = tpl.content;
      const row = document.createElement('div');
      row.className = 'topbar-group';

      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'btn';
      useBtn.textContent = state.t('useBtn');
      useBtn.addEventListener('click', () => openTemplateWithVars(tpl.content));

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn';
      editBtn.textContent = state.t('editBtn');
      editBtn.addEventListener('click', () => {
        document.getElementById('editTemplateId').value = tpl.id;
        document.getElementById('editTemplateTitle').value = tpl.title;
        document.getElementById('editTemplateTag').value = tpl.tag || 'general';
        document.getElementById('editTemplateContent').value = tpl.content;
        document.getElementById('templateEditDialog').showModal();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger';
      delBtn.textContent = state.t('deleteBtn');
      delBtn.addEventListener('click', async () => {
        await localStore.deleteTemplate(tpl.id);
        renderHistoryDialog();
      });

      row.append(useBtn, editBtn, delBtn);
      card.append(title, body, row);
      tplList.appendChild(card);
    }
  }

  histList.replaceChildren();
  if (history.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = state.t('noItems');
    histList.appendChild(empty);
  } else {
    for (const entry of history) {
      const card = document.createElement('div');
      card.className = 'list-card';
      const meta = document.createElement('div');
      meta.className = 'muted';
      meta.textContent = `${entry.pinned ? '📌 ' : ''}${new Date(entry.createdAt).toLocaleString()} · ${(entry.targets || []).join(', ')}`;
      const body = document.createElement('div');
      body.className = 'list-text';
      body.textContent = entry.prompt;
      const row = document.createElement('div');
      row.className = 'topbar-group';
      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'btn';
      useBtn.textContent = state.t('useBtn');
      useBtn.addEventListener('click', () => {
        document.getElementById('promptInput').value = entry.prompt;
        document.getElementById('historyDialog').close();
      });
      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = entry.pinned ? 'btn btn-accent-soft' : 'btn';
      pinBtn.textContent = entry.pinned ? state.t('unpinBtn') : state.t('pinBtn');
      pinBtn.addEventListener('click', async () => {
        await localStore.toggleHistoryPin(entry.id);
        renderHistoryDialog();
      });
      row.append(useBtn, pinBtn);
      card.append(meta, body, row);
      histList.appendChild(card);
    }
  }
}

async function changeLanguage(nextLang) {
  state.settings = await localStore.saveSettings({ language: nextLang });
  applyThemeAndLocale();
  renderStage({ preserveFrames: true });
}


async function populateSelectorHostOptions() {
  const select = document.getElementById('selectorHostSelect');
  if (!select) return;
  const hosts = Array.from(
    new Set(
      state.providers
        .map((p) => {
          try { return new URL(p.url).hostname.toLowerCase(); } catch { return null; }
        })
        .filter(Boolean)
    )
  );
  select.replaceChildren();
  for (const h of hosts) {
    const opt = document.createElement('option');
    opt.value = h;
    opt.textContent = h;
    select.appendChild(opt);
  }
  await loadSelectorOverrideInputs(select.value);
}

async function loadSelectorOverrideInputs(host) {
  const overrides = await localStore.getSelectorOverrides();
  const entry = overrides[host] || {};
  document.getElementById('selectorEditorInput').value = entry.editor || '';
  document.getElementById('selectorSendInput').value = entry.sendButton || '';
}

function bindEvents() {
  document.querySelectorAll('[data-layout]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.workspace.layout = btn.dataset.layout;
      state.maximizedPanelId = null;
      await localStore.saveWorkspace(state.workspace);
      renderStage({ preserveFrames: true });
    });
  });

  // Preset quick switch & manage modal
  document.getElementById('presetSelect').addEventListener('change', async (e) => {
    const id = e.target.value;
    if (!id) return;
    await applyPresetById(id);
    e.target.value = '';
  });

  document.getElementById('openPresetBtn').addEventListener('click', async () => {
    document.getElementById('presetNameInput').value = '';
    await renderCustomPresetList();
    document.getElementById('presetDialog').showModal();
  });

  document.getElementById('presetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameEl = document.getElementById('presetNameInput');
    const visibleCount = targetPanelCountForLayout(state.workspace.layout);
    const providerIds = state.workspace.panels.slice(0, visibleCount).map((p) => p.providerId);
    try {
      await localStore.saveCustomPreset({
        name: nameEl.value,
        layout: state.workspace.layout,
        providerIds
      });
      nameEl.value = '';
      state.presets = await localStore.getAllPresets();
      renderPresetSelect();
      await renderCustomPresetList();
      showToast(state.t('toastPresetSaved'));
    } catch (err) {
      showToast(state.t(err?.message) || state.t('presetNameRequired'));
    }
  });

  // Variable template modal actions
  document.getElementById('templateVarApplyBtn').addEventListener('click', () => {
    document.getElementById('promptInput').value = collectFilledTemplate();
    document.getElementById('templateVarDialog').close();
    document.getElementById('promptInput').focus();
  });

  document.getElementById('templateVarApplySendBtn').addEventListener('click', () => {
    document.getElementById('promptInput').value = collectFilledTemplate();
    document.getElementById('templateVarDialog').close();
    broadcastPromptToSelected({ autoSend: true });
  });

  document.getElementById('quickLangSelect').addEventListener('change', (e) => {
    changeLanguage(e.target.value);
  });

  const triggerNewChatAll = async () => {
    const visibleCount = targetPanelCountForLayout(state.workspace.layout);
    const visiblePanels = state.workspace.panels.slice(0, visibleCount);
    for (const panel of visiblePanels) {
      const provider = getProviderById(panel.providerId);
      panel.lastUrl = null;
      const frame = state.framesByPanelId.get(panel.panelId);
      if (frame) frame.src = provider.newChatUrl || provider.url;
      updatePanelStatusPill(panel.panelId, DISPATCH_RESULT.IDLE);
    }
    await localStore.saveWorkspace(state.workspace);
    showToast(state.t('toastNewChatAll'));
  };

  document.getElementById('newChatAllBtn').addEventListener('click', triggerNewChatAll);

  document.getElementById('openCustomAiBtn').addEventListener('click', async () => {
    resetCustomAiForm();
    await renderCustomAiList();
    document.getElementById('customAiDialog').showModal();
  });

  document.getElementById('customAiCancelEditBtn').addEventListener('click', resetCustomAiForm);

  document.getElementById('customAiForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('customAiEditId').value || null;
    const nameEl = document.getElementById('customAiName');
    const urlEl = document.getElementById('customAiUrl');
    const colorEl = document.getElementById('customAiColor');

    const check = validateCustomProvider({
      name: nameEl.value,
      url: urlEl.value,
      accent: colorEl.value
    });
    if (!check.valid) {
      showToast(state.t(check.reason));
      return;
    }

    if (globalThis.chrome?.permissions?.request) {
      try {
        const granted = await chrome.permissions.request({
          origins: [`${check.value.origin}/*`]
        });
        if (!granted) showToast(state.t('toastPermissionDenied'));
      } catch {
        // Proceed
      }
    }

    const saved = await localStore.saveCustomProvider({ id: editId, ...check.value });
    state.providers = await localStore.getAllProviders();
    await sendMessage(MESSAGE_TYPES.SYNC_CUSTOM_DOMAINS);

    if (editId) {
      for (const panel of state.workspace.panels) {
        if (panel.providerId === saved.id) {
          const frame = state.framesByPanelId.get(panel.panelId);
          if (frame && frame.src !== saved.url) frame.src = saved.url;
        }
      }
    }

    resetCustomAiForm();
    await renderCustomAiList();
    renderStage({ preserveFrames: true });
    showToast(editId ? state.t('toastCustomUpdated') : state.t('toastCustomSaved'));
  });

  document.getElementById('reloadAllBtn').addEventListener('click', () => {
    const visibleCount = targetPanelCountForLayout(state.workspace.layout);
    reloadPanelsInPlace(state.workspace.panels.slice(0, visibleCount));
  });

  const togglePromptBarAction = async (focusWhenShown = false) => {
    const nextShow = !state.settings.showPromptBar;
    state.settings = await localStore.saveSettings({ showPromptBar: nextShow });
    applyThemeAndLocale();
    if (nextShow && focusWhenShown) {
      document.getElementById('promptInput').focus();
    }
  };

  document.getElementById('togglePromptBarBtn').addEventListener('click', () => {
    togglePromptBarAction(true);
  });

  if (globalThis.chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || msg.type !== 'MAW_COMMAND') return;
      if (msg.command === 'toggle-prompt-bar') {
        togglePromptBarAction(true);
      } else if (msg.command === 'new-chat-all') {
        triggerNewChatAll();
      }
    });
  }

  document.getElementById('sendSelectedBtn').addEventListener('click', () => {
    broadcastPromptToSelected({ autoSend: true });
  });

  document.getElementById('fillSelectedBtn').addEventListener('click', () => {
    broadcastPromptToSelected({ autoSend: false });
  });

  document.getElementById('copySelectedBtn').addEventListener('click', copyUnifiedPrompt);

  bindPromptEditor(document.getElementById('promptInput'), {
    onCtrlEnterSend: () => broadcastPromptToSelected({ autoSend: true }),
    onCtrlShiftEnterFill: () => broadcastPromptToSelected({ autoSend: false })
  });

  document.getElementById('saveTemplateBtn').addEventListener('click', async () => {
    const content = document.getElementById('promptInput').value.trim();
    if (!content) {
      showToast(state.t('toastEmpty'));
      return;
    }
    await localStore.saveTemplate({
      title: content.split('\n')[0].slice(0, 40),
      content
    });
    showToast(state.t('toastTemplateSaved'));
  });

  document.getElementById('openHistoryBtn').addEventListener('click', async () => {
    await renderHistoryDialog();
    document.getElementById('historyDialog').showModal();
  });

  document.getElementById('clearHistoryBtn').addEventListener('click', async () => {
    await localStore.clearHistory();
    renderHistoryDialog();
  });

  document.getElementById('historySearchInput').addEventListener('input', () => { renderHistoryDialog(); });

  document.getElementById('selectorHostSelect').addEventListener('change', (e) => {
    loadSelectorOverrideInputs(e.target.value);
  });

  document.getElementById('saveSelectorBtn').addEventListener('click', async () => {
    const host = document.getElementById('selectorHostSelect').value;
    await localStore.saveSelectorOverride(host, {
      editor: document.getElementById('selectorEditorInput').value,
      sendButton: document.getElementById('selectorSendInput').value,
    });
    showToast(state.t('toastSelectorSaved'));
  });

  document.getElementById('resetSelectorBtn').addEventListener('click', async () => {
    const host = document.getElementById('selectorHostSelect').value;
    await localStore.saveSelectorOverride(host, { editor: '', sendButton: '' });
    await loadSelectorOverrideInputs(host);
    showToast(state.t('toastSelectorSaved'));
  });

  document.getElementById('openSettingsBtn').addEventListener('click', async () => {
    await populateSelectorHostOptions();
    document.getElementById('langSelect').value = state.settings.language;
    document.getElementById('themeSelect').value = state.settings.theme;
    document.getElementById('restoreLastUrlsToggle').checked = Boolean(state.settings.restoreLastUrls);
    document.getElementById('protectDraftsToggle').checked = Boolean(state.settings.protectDrafts);
    document.getElementById('saveHistoryToggle').checked = Boolean(state.settings.savePromptHistory);
    document.getElementById('settingsDialog').showModal();
  });

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.getAttribute('data-close')).close();
    });
  });

  document.getElementById('langSelect').addEventListener('change', (e) => {
    changeLanguage(e.target.value);
  });

  document.getElementById('themeSelect').addEventListener('change', async (e) => {
    state.settings = await localStore.saveSettings({ theme: e.target.value });
    applyThemeAndLocale();
  });

  document.getElementById('restoreLastUrlsToggle').addEventListener('change', async (e) => {
    state.settings = await localStore.saveSettings({ restoreLastUrls: e.target.checked });
  });

  document.getElementById('protectDraftsToggle').addEventListener('change', async (e) => {
    state.settings = await localStore.saveSettings({ protectDrafts: e.target.checked });
  });

  document.getElementById('saveHistoryToggle').addEventListener('change', async (e) => {
    state.settings = await localStore.saveSettings({ savePromptHistory: e.target.checked });
  });

  document.getElementById('exportJsonBtn').addEventListener('click', async () => {
    const backup = await localStore.exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `multi-ai-workspace-v${APP_VERSION}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(state.t('toastExported'));
  });

  const importInput = document.getElementById('importFileInput');
  document.getElementById('importJsonBtn').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      await localStore.importBackup(parsed);
      await sendMessage(MESSAGE_TYPES.SYNC_CUSTOM_DOMAINS);
      await init();
      showToast(state.t('toastImported'));
    } catch (err) {
      showToast(state.t(err?.message) || state.t('invalidBackup'));
    } finally {
      importInput.value = '';
    }
  });


  document.getElementById('templateEditForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('editTemplateId').value;
    const title = document.getElementById('editTemplateTitle').value;
    const tag = document.getElementById('editTemplateTag').value;
    const content = document.getElementById('editTemplateContent').value;
    await localStore.saveTemplate({ id, title, tag, content });
    document.getElementById('templateEditDialog').close();
    await renderHistoryDialog();
    showToast(state.t('toastTemplateUpdated'));
  });

  // Workspace-level shortcuts (Alt+1..4 maximize/restore, Alt+N new chat, Alt+P focus prompt)
  window.addEventListener('keydown', (e) => {
    const cmd = classifyWorkspaceShortcut(e);
    if (!cmd) return;
    e.preventDefault();
    if (cmd.action === 'toggleMaximize') {
      const visibleCount = targetPanelCountForLayout(state.workspace.layout);
      const panel = state.workspace.panels[cmd.index];
      if (panel && cmd.index < visibleCount) {
        state.maximizedPanelId = state.maximizedPanelId === panel.panelId ? null : panel.panelId;
        renderStage({ preserveFrames: true });
      }
    }
  });

  // Periodically snapshot live chat room URLs so "마지막 채팅방 이어서 열기" works on reopen
  const snapshotLiveUrls = async () => {
    if (!state.settings?.restoreLastUrls || !state.workspace) return;
    const visibleCount = targetPanelCountForLayout(state.workspace.layout);
    const visiblePanels = state.workspace.panels.slice(0, visibleCount);
    const targets = visiblePanels.map((vp) => {
      const prov = getProviderById(vp.providerId);
      return { panelId: vp.panelId, providerId: prov.id, url: prov.url };
    });
    const res = await sendMessage(MESSAGE_TYPES.SNAPSHOT_FRAME_URLS, { targets });
    if (!res?.ok || !res.urls) return;
    let changed = false;
    for (const vp of visiblePanels) {
      if (res.urls[vp.panelId] && vp.lastUrl !== res.urls[vp.panelId]) {
        vp.lastUrl = res.urls[vp.panelId];
        changed = true;
      }
    }
    if (changed) {
      await localStore.saveWorkspace(state.workspace);
    }
  };

  setInterval(() => { snapshotLiveUrls().catch(() => {}); }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      snapshotLiveUrls().catch(() => {});
    }
  });

  document.getElementById('wipeAllBtn').addEventListener('click', async () => {
    const ok = await showConfirmDialog(state.t('confirmWipeText'));
    if (!ok) return;
    await localStore.wipeAll();
    await sendMessage(MESSAGE_TYPES.SYNC_CUSTOM_DOMAINS);
    document.getElementById('settingsDialog').close();
    await init();
    showToast(state.t('toastWiped'));
  });
}

async function init() {
  await sendMessage(MESSAGE_TYPES.REGISTER_WORKSPACE_TAB);

  const [settings, workspace, providers, presets] = await Promise.all([
    localStore.getSettings(),
    localStore.getWorkspace(),
    localStore.getAllProviders(),
    localStore.getAllPresets()
  ]);
  state.settings = settings;
  state.workspace = workspace;
  state.providers = providers;
  state.presets = presets;
  applyThemeAndLocale();
  renderStage({ preserveFrames: false });
}

bindEvents();
init().catch((err) => {
  console.error('[MAW:Workspace] Init error:', err);
});
