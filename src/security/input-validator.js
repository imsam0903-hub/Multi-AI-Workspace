/**
 * Input, HTTPS URL, custom AI provider, and backup JSON validation utilities.
 */

const ALLOWED_PROTOCOLS = new Set(['https:']);
const MAX_PROMPT_LENGTH = 50000;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function validatePromptText(text) {
  if (typeof text !== 'string') return { valid: false, reason: 'invalidPrompt' };
  const trimmed = text.trim();
  if (!trimmed) return { valid: false, reason: 'emptyPrompt' };
  if (text.length > MAX_PROMPT_LENGTH) return { valid: false, reason: 'promptTooLong' };
  return { valid: true, value: text, trimmed };
}

export function validateHttpsUrl(urlString) {
  if (typeof urlString !== 'string' || !urlString.trim()) {
    return { valid: false, reason: 'urlEmpty' };
  }
  try {
    const parsed = new URL(urlString.trim());
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      return { valid: false, reason: 'urlHttpsOnly' };
    }
    return { valid: true, value: parsed.toString(), origin: parsed.origin, hostname: parsed.hostname };
  } catch {
    return { valid: false, reason: 'urlInvalid' };
  }
}

export function validateCustomProvider({ name, url, accent = '#0ea5e9' }) {
  const cleanName = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  if (!cleanName) {
    return { valid: false, reason: 'customNameRequired' };
  }
  const urlCheck = validateHttpsUrl(url);
  if (!urlCheck.valid) {
    return { valid: false, reason: urlCheck.reason };
  }
  const cleanAccent = HEX_COLOR_RE.test(accent) ? accent : '#0ea5e9';
  return {
    valid: true,
    value: {
      name: cleanName,
      url: urlCheck.value,
      origin: urlCheck.origin,
      hostname: urlCheck.hostname,
      accent: cleanAccent
    }
  };
}

export function validateBackupPayload(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, reason: 'invalidBackup' };
  }
  if (data.app !== 'Multi AI Workspace') {
    return { valid: false, reason: 'invalidBackup' };
  }
  if (data.settings && (typeof data.settings !== 'object' || Array.isArray(data.settings))) {
    return { valid: false, reason: 'invalidBackup' };
  }
  if (data.workspace && (!Array.isArray(data.workspace.panels) || data.workspace.panels.length === 0)) {
    return { valid: false, reason: 'invalidBackup' };
  }
  if (data.customProviders && !Array.isArray(data.customProviders)) {
    return { valid: false, reason: 'invalidBackup' };
  }
  if (data.history && !Array.isArray(data.history)) {
    return { valid: false, reason: 'invalidBackup' };
  }
  if (data.templates && !Array.isArray(data.templates)) {
    return { valid: false, reason: 'invalidBackup' };
  }
  return { valid: true };
}
