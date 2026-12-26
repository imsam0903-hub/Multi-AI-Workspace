/**
 * Multi AI Workspace v1.1.1 - Shared Constants
 * Fully backward-compatible with v0.3.0 ~ v0.7.x storage keys.
 */

export const APP_NAMESPACE = 'multi_ai_workspace';
export const APP_VERSION = '1.1.1';

export const STORAGE_KEYS = Object.freeze({
  WORKSPACE: `${APP_NAMESPACE}:workspace_v3`,
  SETTINGS: `${APP_NAMESPACE}:settings`,
  CUSTOM_PROVIDERS: `${APP_NAMESPACE}:custom_providers`,
  CUSTOM_PRESETS: `${APP_NAMESPACE}:custom_presets`,
  SELECTOR_OVERRIDES: `${APP_NAMESPACE}:selector_overrides`,
  WORKSPACE_TABS: `${APP_NAMESPACE}:workspace_tabs`,
  HISTORY: `${APP_NAMESPACE}:history_v3`,
  TEMPLATES: `${APP_NAMESPACE}:templates_v3`
});

export const LAYOUTS = Object.freeze({
  ONE_BY_TWO: '1x2',
  ONE_BY_THREE: '1x3',
  TWO_BY_TWO: '2x2'
});

export const TEMPLATE_TAGS = Object.freeze(['general', 'coding', 'planning', 'translation', 'review']);

export const DISPATCH_RESULT = Object.freeze({
  IDLE: 'IDLE',
  SENDING: 'SENDING',
  SENT: 'SENT',
  FILLED: 'FILLED',
  DRAFT_EXISTS: 'DRAFT_EXISTS',
  NO_EDITOR: 'NO_EDITOR',
  NO_SEND_BUTTON: 'NO_SEND_BUTTON',
  PERMISSION_REQUIRED: 'PERMISSION_REQUIRED',
  NOT_LOADED: 'NOT_LOADED',
  DUPLICATE: 'DUPLICATE',
  ERROR: 'ERROR'
});

export const MESSAGE_TYPES = Object.freeze({
  REGISTER_WORKSPACE_TAB: 'MAW_REGISTER_WORKSPACE_TAB',
  SYNC_CUSTOM_DOMAINS: 'MAW_SYNC_CUSTOM_DOMAINS',
  OPEN_EXTERNAL_LOGIN: 'MAW_OPEN_EXTERNAL_LOGIN',
  DISPATCH_TO_FRAMES: 'MAW_DISPATCH_TO_FRAMES',
  RELOAD_FRAMES: 'MAW_RELOAD_FRAMES',
  SNAPSHOT_FRAME_URLS: 'MAW_SNAPSHOT_FRAME_URLS',
  GET_RULE_STATUS: 'MAW_GET_RULE_STATUS'
});

export const BUILTIN_EMBED_DOMAINS = Object.freeze([
  'chatgpt.com',
  'openai.com',
  'gemini.google.com',
  'claude.ai',
  'muse.ai',
  'grok.com'
]);

export const DEFAULT_PROVIDERS = Object.freeze([
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com/',
    newChatUrl: 'https://chatgpt.com/',
    accent: '#10a37f',
    builtin: true,
    autoSendSupported: true
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    url: 'https://gemini.google.com/',
    newChatUrl: 'https://gemini.google.com/app',
    accent: '#2563eb',
    builtin: true,
    autoSendSupported: true
  },
  {
    id: 'claude',
    name: 'Claude',
    url: 'https://claude.ai/',
    newChatUrl: 'https://claude.ai/new',
    accent: '#d97706',
    builtin: true,
    autoSendSupported: true
  },
  {
    id: 'meta-muse',
    name: 'Meta Muse',
    url: 'https://muse.ai/',
    newChatUrl: 'https://muse.ai/',
    accent: '#7c3aed',
    builtin: true,
    autoSendSupported: true
  },
  {
    id: 'grok',
    name: 'Grok',
    url: 'https://grok.com/',
    newChatUrl: 'https://grok.com/',
    accent: '#334155',
    builtin: true,
    autoSendSupported: true
  }
]);

export const BUILTIN_PRESETS = Object.freeze([
  {
    id: 'preset_default_3',
    nameKey: 'presetDefault3',
    builtin: true,
    layout: LAYOUTS.ONE_BY_THREE,
    providerIds: ['chatgpt', 'gemini', 'claude']
  },
  {
    id: 'preset_research_3',
    nameKey: 'presetResearch3',
    builtin: true,
    layout: LAYOUTS.ONE_BY_THREE,
    providerIds: ['chatgpt', 'gemini', 'meta-muse']
  },
  {
    id: 'preset_compare_2',
    nameKey: 'presetCompare2',
    builtin: true,
    layout: LAYOUTS.ONE_BY_TWO,
    providerIds: ['chatgpt', 'gemini']
  }
]);


export const SUPPORTED_LANG_CODES = Object.freeze(['ko', 'en', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ro', 'vi']);

export function detectDefaultLanguage(langInput = null) {
  const raw = String(
    langInput ??
      globalThis.chrome?.i18n?.getUILanguage?.() ??
      globalThis.navigator?.language ??
      'en'
  ).toLowerCase();
  const base = raw.split(/[-_]/)[0];
  return SUPPORTED_LANG_CODES.includes(base) ? base : 'en';
}

export const DEFAULT_SETTINGS = Object.freeze({
  language: detectDefaultLanguage(),
  theme: 'light',
  showPromptBar: true,
  savePromptHistory: true,
  protectDrafts: true,
  restoreLastUrls: true
});

export const DEFAULT_WORKSPACE = Object.freeze({
  layout: LAYOUTS.ONE_BY_THREE,
  panels: [
    { panelId: 'p1', providerId: 'chatgpt', selected: true, weight: 1, lastUrl: null },
    { panelId: 'p2', providerId: 'gemini', selected: true, weight: 1, lastUrl: null },
    { panelId: 'p3', providerId: 'claude', selected: true, weight: 1, lastUrl: null }
  ]
});
