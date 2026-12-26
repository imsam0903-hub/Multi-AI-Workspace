/**
 * Unified local storage (chrome.storage.local) for settings, workspace panels,
 * custom AI providers, workspace presets, selector overrides, templates, and pinned/searchable history.
 */

import {
  APP_VERSION,
  BUILTIN_PRESETS,
  DEFAULT_PROVIDERS,
  DEFAULT_SETTINGS,
  detectDefaultLanguage,
  DEFAULT_WORKSPACE,
  STORAGE_KEYS
} from '../utils/constants.js';
import { validateBackupPayload, validateCustomProvider } from '../security/input-validator.js';

const MAX_HISTORY = 200;

function cloneDefaultWorkspace() {
  return {
    layout: DEFAULT_WORKSPACE.layout,
    panels: DEFAULT_WORKSPACE.panels.map((p) => ({ ...p }))
  };
}

function sortHistoryEntries(list) {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

export class LocalStore {
  constructor(storageArea = globalThis.chrome?.storage?.local) {
    this.storage = storageArea;
    this._mem = new Map();
  }

  async _get(key) {
    if (this.storage) {
      const res = await this.storage.get(key);
      return res?.[key];
    }
    return this._mem.get(key);
  }

  async _set(key, value) {
    if (this.storage) {
      await this.storage.set({ [key]: value });
    } else {
      this._mem.set(key, structuredClone(value));
    }
  }

  async getSettings() {
    const saved = await this._get(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, language: detectDefaultLanguage(), ...(saved && typeof saved === 'object' ? saved : {}) };
  }

  async saveSettings(partial) {
    const next = { ...(await this.getSettings()), ...(partial || {}) };
    await this._set(STORAGE_KEYS.SETTINGS, next);
    return next;
  }

  async getCustomProviders() {
    const list = await this._get(STORAGE_KEYS.CUSTOM_PROVIDERS);
    return Array.isArray(list) ? list : [];
  }

  async getAllProviders() {
    const custom = await this.getCustomProviders();
    return [...DEFAULT_PROVIDERS, ...custom];
  }

  async saveCustomProvider({ id = null, name, url, accent = '#0ea5e9' }) {
    const check = validateCustomProvider({ name, url, accent });
    if (!check.valid) throw new Error(check.reason);

    const list = await this.getCustomProviders();
    const record = {
      id: id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: check.value.name,
      url: check.value.url,
      newChatUrl: check.value.url,
      accent: check.value.accent,
      builtin: false,
      autoSendSupported: true
    };

    const idx = list.findIndex((p) => p.id === record.id);
    const next = idx >= 0 ? list.map((p, i) => (i === idx ? record : p)) : [...list, record];
    await this._set(STORAGE_KEYS.CUSTOM_PROVIDERS, next);
    return record;
  }

  async deleteCustomProvider(id) {
    const list = await this.getCustomProviders();
    const next = list.filter((p) => p.id !== id);
    await this._set(STORAGE_KEYS.CUSTOM_PROVIDERS, next);

    const ws = await this.getWorkspace();
    let changed = false;
    ws.panels = ws.panels.map((panel) => {
      if (panel.providerId === id) {
        changed = true;
        return { ...panel, providerId: 'chatgpt' };
      }
      return panel;
    });
    if (changed) await this.saveWorkspace(ws);
    return next;
  }

  // --- Workspace Presets ---
  async getCustomPresets() {
    const list = await this._get(STORAGE_KEYS.CUSTOM_PRESETS);
    return Array.isArray(list) ? list : [];
  }

  async getAllPresets() {
    const custom = await this.getCustomPresets();
    return [...BUILTIN_PRESETS, ...custom];
  }

  async saveCustomPreset({ id = null, name, layout, providerIds = [] }) {
    const cleanName = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!cleanName) throw new Error('presetNameRequired');
    const cleanProviders =
      Array.isArray(providerIds) && providerIds.length > 0
        ? providerIds.slice(0, 4)
        : ['chatgpt', 'gemini', 'claude'];

    const list = await this.getCustomPresets();
    const record = {
      id: id || `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      builtin: false,
      layout: layout || DEFAULT_WORKSPACE.layout,
      providerIds: cleanProviders
    };
    const idx = list.findIndex((p) => p.id === record.id);
    const next = idx >= 0 ? list.map((p, i) => (i === idx ? record : p)) : [...list, record];
    await this._set(STORAGE_KEYS.CUSTOM_PRESETS, next);
    return record;
  }

  async deleteCustomPreset(id) {
    const list = await this.getCustomPresets();
    const next = list.filter((p) => p.id !== id);
    await this._set(STORAGE_KEYS.CUSTOM_PRESETS, next);
    return next;
  }

  // --- Custom Selector Overrides (v0.6.0 DOM change resilience) ---
  async getSelectorOverrides() {
    const map = await this._get(STORAGE_KEYS.SELECTOR_OVERRIDES);
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  }

  async saveSelectorOverride(host, { editor = '', sendButton = '', response = '' } = {}) {
    const cleanHost = String(host || '').trim().toLowerCase();
    if (!cleanHost) return {};
    const current = await this.getSelectorOverrides();
    const next = { ...current };
    const cleanEntry = {
      editor: String(editor || '').trim(),
      sendButton: String(sendButton || '').trim(),
      response: String(response || '').trim()
    };
    if (!cleanEntry.editor && !cleanEntry.sendButton && !cleanEntry.response) {
      delete next[cleanHost];
    } else {
      next[cleanHost] = cleanEntry;
    }
    await this._set(STORAGE_KEYS.SELECTOR_OVERRIDES, next);
    return next;
  }

  async getWorkspace() {
    const saved = await this._get(STORAGE_KEYS.WORKSPACE);
    if (!saved || !Array.isArray(saved.panels) || saved.panels.length === 0) {
      return cloneDefaultWorkspace();
    }
    return {
      layout: saved.layout || DEFAULT_WORKSPACE.layout,
      panels: saved.panels.map((p, idx) => ({
        panelId: p.panelId || `p${idx + 1}`,
        providerId: p.providerId || 'chatgpt',
        selected: p.selected !== false,
        weight: typeof p.weight === 'number' && p.weight > 0.2 ? p.weight : 1,
        lastUrl: typeof p.lastUrl === 'string' && p.lastUrl.startsWith('https://') ? p.lastUrl : null
      }))
    };
  }

  async saveWorkspace(workspace) {
    await this._set(STORAGE_KEYS.WORKSPACE, workspace);
    return workspace;
  }

  // --- Searchable & Pinnable Prompt History (v0.6.0) ---
  async getHistory(query = '') {
    const raw = await this._get(STORAGE_KEYS.HISTORY);
    const sorted = sortHistoryEntries(Array.isArray(raw) ? raw : []);
    const q = String(query || '').trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (item) =>
        String(item.prompt || '').toLowerCase().includes(q) ||
        (Array.isArray(item.targets) && item.targets.join(' ').toLowerCase().includes(q))
    );
  }

  async addHistory({
    prompt,
    targets = [],
    id = null,
    pinned = false,
    createdAt = new Date().toISOString()
  }) {
    const list = await this.getHistory();
    const entry = {
      id: id || `h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt: String(prompt),
      targets: Array.isArray(targets) ? [...targets] : [],
      pinned: Boolean(pinned),
      createdAt
    };
    const next = sortHistoryEntries([entry, ...list.filter((item) => item.id !== entry.id)]).slice(
      0,
      MAX_HISTORY
    );
    await this._set(STORAGE_KEYS.HISTORY, next);
    return entry;
  }

  async toggleHistoryPin(id) {
    const list = await this.getHistory();
    const next = sortHistoryEntries(
      list.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item))
    );
    await this._set(STORAGE_KEYS.HISTORY, next);
    return next;
  }

  async clearHistory() {
    // Preserve pinned items? No, explicit Clear History clears all history cleanly.
    await this._set(STORAGE_KEYS.HISTORY, []);
  }

  async getTemplates(tagFilter = 'all') {
    const raw = await this._get(STORAGE_KEYS.TEMPLATES);
    const list = (Array.isArray(raw) ? raw : []).map((t) => ({
      ...t,
      tag: t.tag || 'general'
    }));
    if (!tagFilter || tagFilter === 'all') return list;
    return list.filter((t) => t.tag === tagFilter);
  }

  async saveTemplate({ id = null, title, content, tag = 'general', updatedAt = new Date().toISOString() }) {
    const list = await this.getTemplates('all');
    const tpl = {
      id: id || `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: String(title || 'Template').trim().slice(0, 80) || 'Template',
      content: String(content || ''),
      tag: String(tag || 'general'),
      updatedAt
    };
    const next = [tpl, ...list.filter((item) => item.id !== tpl.id)];
    await this._set(STORAGE_KEYS.TEMPLATES, next);
    return tpl;
  }

  async deleteTemplate(id) {
    const list = await this.getTemplates();
    await this._set(STORAGE_KEYS.TEMPLATES, list.filter((item) => item.id !== id));
  }

  async exportBackup() {
    const [settings, workspace, customProviders, customPresets, selectorOverrides, templates, history] =
      await Promise.all([
        this.getSettings(),
        this.getWorkspace(),
        this.getCustomProviders(),
        this.getCustomPresets(),
        this.getSelectorOverrides(),
        this.getTemplates(),
        this.getHistory()
      ]);
    return {
      app: 'Multi AI Workspace',
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      settings,
      workspace,
      customProviders,
      customPresets,
      selectorOverrides,
      templates,
      history
    };
  }

  async importBackup(jsonData) {
    const check = validateBackupPayload(jsonData);
    if (!check.valid) throw new Error(check.reason);

    if (jsonData.settings) await this.saveSettings(jsonData.settings);

    if (Array.isArray(jsonData.customProviders)) {
      const existing = await this.getCustomProviders();
      const map = new Map(existing.map((p) => [p.id, p]));
      for (const cp of jsonData.customProviders) {
        const valid = validateCustomProvider(cp || {});
        if (valid.valid && cp?.id) {
          map.set(cp.id, {
            id: String(cp.id),
            name: valid.value.name,
            url: valid.value.url,
            newChatUrl: valid.value.url,
            accent: valid.value.accent,
            builtin: false,
            autoSendSupported: true
          });
        }
      }
      await this._set(STORAGE_KEYS.CUSTOM_PROVIDERS, Array.from(map.values()));
    }

    if (Array.isArray(jsonData.customPresets)) {
      const existing = await this.getCustomPresets();
      const map = new Map(existing.map((p) => [p.id, p]));
      for (const pr of jsonData.customPresets) {
        if (pr && pr.id && pr.name && Array.isArray(pr.providerIds)) {
          map.set(String(pr.id), {
            id: String(pr.id),
            name: String(pr.name).slice(0, 40),
            builtin: false,
            layout: pr.layout || DEFAULT_WORKSPACE.layout,
            providerIds: pr.providerIds.slice(0, 4)
          });
        }
      }
      await this._set(STORAGE_KEYS.CUSTOM_PRESETS, Array.from(map.values()));
    }

    if (jsonData.selectorOverrides && typeof jsonData.selectorOverrides === 'object' && !Array.isArray(jsonData.selectorOverrides)) {
      const current = await this.getSelectorOverrides();
      await this._set(STORAGE_KEYS.SELECTOR_OVERRIDES, { ...current, ...jsonData.selectorOverrides });
    }

    if (jsonData.workspace) await this.saveWorkspace(jsonData.workspace);

    if (Array.isArray(jsonData.templates)) {
      const existing = await this.getTemplates();
      const map = new Map(existing.map((t) => [t.id, t]));
      for (const tpl of jsonData.templates) {
        if (tpl && tpl.id && typeof tpl.content === 'string') {
          map.set(tpl.id, {
            id: tpl.id,
            title: String(tpl.title || 'Template'),
            content: tpl.content,
            tag: String(tpl.tag || 'general'),
            updatedAt: tpl.updatedAt || new Date().toISOString()
          });
        }
      }
      await this._set(STORAGE_KEYS.TEMPLATES, Array.from(map.values()));
    }

    if (Array.isArray(jsonData.history)) {
      const existing = await this.getHistory();
      const map = new Map(existing.map((h) => [h.id, h]));
      for (const entry of jsonData.history) {
        if (entry && entry.id && typeof entry.prompt === 'string') {
          map.set(entry.id, {
            id: entry.id,
            prompt: entry.prompt,
            targets: Array.isArray(entry.targets) ? entry.targets : [],
            pinned: Boolean(entry.pinned),
            createdAt: entry.createdAt || new Date().toISOString()
          });
        }
      }
      const merged = sortHistoryEntries(Array.from(map.values())).slice(0, MAX_HISTORY);
      await this._set(STORAGE_KEYS.HISTORY, merged);
    }

    return { ok: true };
  }

  async wipeAll() {
    await Promise.all([
      this._set(STORAGE_KEYS.SETTINGS, { ...DEFAULT_SETTINGS, language: detectDefaultLanguage() }),
      this._set(STORAGE_KEYS.WORKSPACE, cloneDefaultWorkspace()),
      this._set(STORAGE_KEYS.CUSTOM_PROVIDERS, []),
      this._set(STORAGE_KEYS.CUSTOM_PRESETS, []),
      this._set(STORAGE_KEYS.SELECTOR_OVERRIDES, {}),
      this._set(STORAGE_KEYS.HISTORY, []),
      this._set(STORAGE_KEYS.TEMPLATES, [])
    ]);
    return { ok: true };
  }
}

export const localStore = new LocalStore();
