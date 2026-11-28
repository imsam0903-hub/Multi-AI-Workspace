/**
 * Tab-scoped declarativeNetRequest session rule manager.
 *
 * CRITICAL SAFETY GUARANTEE:
 * - Applies ONLY to `sub_frame` requests inside registered workspace.html tabIds.
 * - NEVER modifies headers on `main_frame` or on regular user AI tabs.
 * - Dynamically includes custom AI domains added by the user.
 */

import { BUILTIN_EMBED_DOMAINS } from '../utils/constants.js';

export const FRAME_RULE_ID = 3001;

export function extractHostname(urlString) {
  try {
    return new URL(urlString).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function buildScopedFrameRule(tabIds = [], extraDomains = []) {
  const validTabIds = Array.from(new Set(tabIds)).filter(
    (id) => Number.isInteger(id) && id >= 0
  );
  if (validTabIds.length === 0) {
    return null;
  }

  const domains = Array.from(
    new Set([
      ...BUILTIN_EMBED_DOMAINS,
      ...(Array.isArray(extraDomains) ? extraDomains : [])
    ])
  ).filter((d) => typeof d === 'string' && d.includes('.'));

  return {
    id: FRAME_RULE_ID,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      responseHeaders: [
        { header: 'x-frame-options', operation: 'remove' },
        { header: 'content-security-policy', operation: 'remove' },
        { header: 'content-security-policy-report-only', operation: 'remove' }
      ]
    },
    condition: {
      tabIds: validTabIds,
      requestDomains: domains,
      resourceTypes: ['sub_frame']
    }
  };
}

export async function syncWorkspaceFrameRules(
  tabIds,
  extraDomains = [],
  dnrApi = globalThis.chrome?.declarativeNetRequest
) {
  if (!dnrApi?.updateSessionRules) {
    return { applied: false, tabIds: [], domains: [] };
  }

  const rule = buildScopedFrameRule(tabIds, extraDomains);
  if (!rule) {
    await dnrApi.updateSessionRules({
      removeRuleIds: [FRAME_RULE_ID],
      addRules: []
    });
    return { applied: false, tabIds: [], domains: [] };
  }

  await dnrApi.updateSessionRules({
    removeRuleIds: [FRAME_RULE_ID],
    addRules: [rule]
  });
  return {
    applied: true,
    tabIds: rule.condition.tabIds,
    domains: rule.condition.requestDomains
  };
}
