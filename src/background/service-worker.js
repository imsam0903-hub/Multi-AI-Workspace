/**
 * Multi AI Workspace v1.0.0 - Self-Contained MV3 Service Worker (Zero ES imports)
 *
 * - Classic self-contained Service Worker (zero module-load errors).
 * - Uses chrome.webNavigation.getAllFrames({ tabId }) + explicit `frameIds: [frameId]`
 *   for ONLY matched HTTPS AI sub-frames.
 * - Supports `protectDrafts` (skips panels with existing draft text instead of overwriting)
 *   and `autoSend: false` (fill-only mode via Ctrl+Shift+Enter).
 */

const WORKSPACE_PAGE = 'src/ui/workspace.html';
const FRAME_RULE_ID = 3001;

const STORAGE_KEYS = {
  CUSTOM_PROVIDERS: 'multi_ai_workspace:custom_providers',
  WORKSPACE_TABS: 'multi_ai_workspace:workspace_tabs',
  SELECTOR_OVERRIDES: 'multi_ai_workspace:selector_overrides'
};

const MESSAGE_TYPES = {
  REGISTER_WORKSPACE_TAB: 'MAW_REGISTER_WORKSPACE_TAB',
  SYNC_CUSTOM_DOMAINS: 'MAW_SYNC_CUSTOM_DOMAINS',
  OPEN_EXTERNAL_LOGIN: 'MAW_OPEN_EXTERNAL_LOGIN',
  DISPATCH_TO_FRAMES: 'MAW_DISPATCH_TO_FRAMES',
  RELOAD_FRAMES: 'MAW_RELOAD_FRAMES',
  SNAPSHOT_FRAME_URLS: 'MAW_SNAPSHOT_FRAME_URLS'
};

const DISPATCH_RESULT = {
  SENT: 'SENT',
  FILLED: 'FILLED',
  DRAFT_EXISTS: 'DRAFT_EXISTS',
  NO_EDITOR: 'NO_EDITOR',
  NO_SEND_BUTTON: 'NO_SEND_BUTTON',
  PERMISSION_REQUIRED: 'PERMISSION_REQUIRED',
  NOT_LOADED: 'NOT_LOADED',
  DUPLICATE: 'DUPLICATE',
  ERROR: 'ERROR'
};

const BUILTIN_EMBED_DOMAINS = [
  'chatgpt.com',
  'openai.com',
  'gemini.google.com',
  'claude.ai',
  'muse.ai',
  'grok.com'
];

const ADAPTER_SELECTORS = {
  'chatgpt.com': {
    editors: [
      '#prompt-textarea',
      'div.ProseMirror[contenteditable="true"]',
      'textarea[data-id="root"]',
      'textarea'
    ],
    sendButtons: [
      'button[data-testid="send-button"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="보내기"]',
      'button[aria-label*="전송"]'
    ],
    allowEnterFallback: true
  },
  'gemini.google.com': {
    editors: [
      'rich-textarea .ql-editor[contenteditable="true"]',
      'rich-textarea [contenteditable="true"]',
      'div.ql-editor[contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]'
    ],
    sendButtons: [
      'button.send-button',
      'button[aria-label*="보내기"]',
      'button[aria-label*="전송"]',
      'button[aria-label*="Send"]',
      'button.submit'
    ],
    allowEnterFallback: true
  },
  'claude.ai': {
    editors: [
      'div.ProseMirror[contenteditable="true"]',
      '[contenteditable="true"][role="textbox"]',
      'textarea'
    ],
    sendButtons: [
      'button[aria-label*="Send"]',
      'button[aria-label*="보내기"]',
      'button[aria-label*="전송"]',
      'button[type="submit"]'
    ],
    allowEnterFallback: true
  },
  'muse.ai': {
    editors: [
      'textarea',
      '[contenteditable="true"][role="textbox"]',
      '[contenteditable="true"]',
      'input[type="text"]'
    ],
    sendButtons: [
      'button[type="submit"]',
      'button[aria-label*="보내기"]',
      'button[aria-label*="전송"]',
      'button[aria-label*="Send"]'
    ],
    allowEnterFallback: true
  },
  'grok.com': {
    editors: ['textarea', '[contenteditable="true"][role="textbox"]', '[contenteditable="true"]'],
    sendButtons: [
      'button[type="submit"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="보내기"]'
    ],
    allowEnterFallback: true
  },
  default: {
    editors: [
      'textarea:not([readonly]):not([disabled])',
      '[contenteditable="true"][role="textbox"]',
      '[contenteditable="true"]',
      'input[type="text"]:not([readonly]):not([disabled])'
    ],
    sendButtons: [
      'button[type="submit"]',
      'button[data-testid*="send"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="Submit"]',
      'button[aria-label*="보내기"]',
      'button[aria-label*="전송"]'
    ],
    allowEnterFallback: true
  }
};

let lastDispatchSignature = '';
let lastDispatchTime = 0;

function extractHostname(urlString) {
  try {
    return new URL(urlString).hostname.toLowerCase();
  } catch {
    return null;
  }
}

async function getCustomDomains() {
  const res = await chrome.storage.local.get(STORAGE_KEYS.CUSTOM_PROVIDERS);
  const customList = Array.isArray(res?.[STORAGE_KEYS.CUSTOM_PROVIDERS])
    ? res[STORAGE_KEYS.CUSTOM_PROVIDERS]
    : [];
  return customList.map((p) => extractHostname(p.url)).filter(Boolean);
}

async function getRegisteredTabIds() {
  const area = chrome.storage.session || chrome.storage.local;
  const res = await area.get(STORAGE_KEYS.WORKSPACE_TABS);
  const ids = Array.isArray(res?.[STORAGE_KEYS.WORKSPACE_TABS])
    ? res[STORAGE_KEYS.WORKSPACE_TABS]
    : [];
  const alive = [];
  for (const id of ids) {
    try {
      const tab = await chrome.tabs.get(id);
      if (tab) alive.push(tab.id);
    } catch {
      // Closed tab
    }
  }
  await area.set({ [STORAGE_KEYS.WORKSPACE_TABS]: alive });
  return alive;
}

async function syncAllRules(tabIdsOverride = null) {
  if (!chrome?.declarativeNetRequest?.updateSessionRules) return { applied: false, tabIds: [] };
  const [tabIds, customDomains] = await Promise.all([
    tabIdsOverride ? Promise.resolve(tabIdsOverride) : getRegisteredTabIds(),
    getCustomDomains()
  ]);

  const validTabIds = Array.from(new Set(tabIds)).filter((id) => Number.isInteger(id) && id >= 0);
  if (validTabIds.length === 0) {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [FRAME_RULE_ID],
      addRules: []
    });
    return { applied: false, tabIds: [] };
  }

  const domains = Array.from(new Set([...BUILTIN_EMBED_DOMAINS, ...customDomains])).filter(
    (d) => typeof d === 'string' && d.includes('.')
  );

  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [FRAME_RULE_ID],
    addRules: [
      {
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
      }
    ]
  });

  return { applied: true, tabIds: validTabIds, domains };
}

async function registerWorkspaceTab(tabId) {
  if (!Number.isInteger(tabId) || tabId < 0) return { applied: false, tabIds: [] };
  const area = chrome.storage.session || chrome.storage.local;
  const current = await getRegisteredTabIds();
  const next = Array.from(new Set([...current, tabId]));
  await area.set({ [STORAGE_KEYS.WORKSPACE_TABS]: next });
  return syncAllRules(next);
}

async function unregisterWorkspaceTab(tabId) {
  const area = chrome.storage.session || chrome.storage.local;
  const current = await getRegisteredTabIds();
  const next = current.filter((id) => id !== tabId);
  await area.set({ [STORAGE_KEYS.WORKSPACE_TABS]: next });
  return syncAllRules(next);
}

async function openOrFocusWorkspaceTab() {
  const workspaceUrl = chrome.runtime.getURL(WORKSPACE_PAGE);
  const existingIds = await getRegisteredTabIds();

  if (existingIds.length > 0) {
    try {
      const tab = await chrome.tabs.update(existingIds[0], { active: true });
      if (tab?.windowId != null) {
        await chrome.windows.update(tab.windowId, { focused: true });
      }
      await syncAllRules(existingIds);
      return tab;
    } catch {
      // Fall through
    }
  }

  const created = await chrome.tabs.create({ url: workspaceUrl, active: true });
  if (created?.id != null) {
    await registerWorkspaceTab(created.id);
  }
  return created;
}

function matchTargetFrames(allFrames, targets) {
  const allWebFrames = (Array.isArray(allFrames) ? allFrames : []).filter(
    (f) => f && f.frameId > 0 && typeof f.url === 'string' && f.url.startsWith('https://')
  );
  // Prioritize direct children of workspace.html (parentFrameId === 0) so nested auth/sandbox iframes are never picked
  const directFrames = allWebFrames.filter((f) => f.parentFrameId === 0 || f.parentFrameId === undefined);
  const webFrames = directFrames.length > 0 ? directFrames : allWebFrames;
  const used = new Set();
  const assignments = [];

  for (const target of targets) {
    let targetHost = '';
    try {
      targetHost = new URL(target.url).hostname.toLowerCase();
    } catch {
      continue;
    }

    const found = webFrames.find((f) => {
      if (used.has(f.frameId)) return false;
      try {
        const frameHost = new URL(f.url).hostname.toLowerCase();
        return (
          frameHost === targetHost ||
          frameHost.endsWith(`.${targetHost}`) ||
          targetHost.endsWith(`.${frameHost}`)
        );
      } catch {
        return false;
      }
    });

    if (found) {
      used.add(found.frameId);
      assignments.push({
        panelId: target.panelId,
        providerId: target.providerId,
        frameId: found.frameId
      });
    }
  }
  return assignments;
}

async function injectAndDispatchInFrame(
  panelId,
  providerId,
  promptText,
  autoSend,
  protectDrafts,
  selectorTable
) {
  const currentHost = location.hostname.toLowerCase();
  const config =
    selectorTable[currentHost] ||
    Object.entries(selectorTable).find(
      ([host]) => host !== 'default' && currentHost.endsWith(`.${host}`)
    )?.[1] ||
    selectorTable.default;

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  let editor = null;
  for (const sel of config.editors) {
    const candidates = Array.from(document.querySelectorAll(sel)).filter(isVisible);
    if (candidates.length > 0) {
      editor = candidates[0];
      break;
    }
  }

  if (!editor) {
    return { panelId, providerId, status: 'NO_EDITOR' };
  }

  const readText = (el) => {
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      return el.value.trim();
    }
    return (el.innerText || el.textContent || '').trim();
  };

  const existingDraft = readText(editor);
  if (protectDrafts && existingDraft && existingDraft !== promptText.trim()) {
    return { panelId, providerId, status: 'DRAFT_EXISTS' };
  }

  try {
    if (!existingDraft || existingDraft !== promptText.trim()) {
      editor.focus({ preventScroll: true });

      if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
        const proto =
          editor instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(editor, promptText);
        else editor.value = promptText;

        editor.dispatchEvent(
          new InputEvent('input', { bubbles: true, inputType: 'insertText', data: promptText })
        );
        editor.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (editor.isContentEditable) {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editor);
        sel.removeAllRanges();
        sel.addRange(range);

        let inserted = false;
        try {
          inserted = document.execCommand('insertText', false, promptText);
        } catch {
          inserted = false;
        }

        if (!inserted || !readText(editor)) {
          editor.textContent = '';
          const p = document.createElement('p');
          p.textContent = promptText;
          editor.appendChild(p);
          editor.classList.remove('ql-blank');
          editor.dispatchEvent(
            new InputEvent('input', { bubbles: true, inputType: 'insertText', data: promptText })
          );
        }
      }
    }
  } catch {
    return { panelId, providerId, status: 'ERROR' };
  }

  if (!autoSend) {
    return { panelId, providerId, status: 'FILLED' };
  }

  for (let attempt = 0; attempt < 15; attempt++) {
    for (const btnSel of config.sendButtons) {
      const btn = Array.from(document.querySelectorAll(btnSel)).find(
        (b) => isVisible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true'
      );
      if (btn) {
        btn.click();
        return { panelId, providerId, status: 'SENT' };
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  if (config.allowEnterFallback) {
    editor.focus({ preventScroll: true });
    editor.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      })
    );
    return { panelId, providerId, status: 'SENT' };
  }

  return { panelId, providerId, status: 'NO_SEND_BUTTON' };
}


async function getMergedSelectors() {
  const res = await chrome.storage.local.get(STORAGE_KEYS.SELECTOR_OVERRIDES);
  const overrides = res?.[STORAGE_KEYS.SELECTOR_OVERRIDES] || {};
  const mergedAdapters = {};
  for (const [k, v] of Object.entries(ADAPTER_SELECTORS)) {
    mergedAdapters[k] = {
      editors: [...v.editors],
      sendButtons: [...v.sendButtons],
      allowEnterFallback: v.allowEnterFallback
    };
  }

  for (const [host, ov] of Object.entries(overrides)) {
    if (!ov || typeof ov !== 'object') continue;
    const h = String(host).toLowerCase();
    if (!mergedAdapters[h]) {
      mergedAdapters[h] = {
        editors: [...ADAPTER_SELECTORS.default.editors],
        sendButtons: [...ADAPTER_SELECTORS.default.sendButtons],
        allowEnterFallback: true
      };
    }
    if (ov.editor) mergedAdapters[h].editors.unshift(ov.editor);
    if (ov.sendButton) mergedAdapters[h].sendButtons.unshift(ov.sendButton);

  }
  return { mergedAdapters };
}

async function handleFrameDispatch(
  tabId,
  { prompt, targets = [], autoSend = true, protectDrafts = true }
) {
  if (!Number.isInteger(tabId) || tabId < 0) {
    return { ok: false, error: '워크스페이스 탭을 확인할 수 없습니다.' };
  }
  if (!prompt || !prompt.trim() || !Array.isArray(targets) || targets.length === 0) {
    return { ok: false, error: '전송할 질문과 대상 AI를 확인해 주세요.' };
  }

  const now = Date.now();
  const sig = `${tabId}|${targets.map((t) => t.panelId).join(',')}|${prompt.trim()}|${autoSend}`;
  if (sig === lastDispatchSignature && now - lastDispatchTime < 2500) {
    const dupMap = {};
    for (const t of targets) dupMap[t.panelId] = DISPATCH_RESULT.DUPLICATE;
    return { ok: true, duplicate: true, results: dupMap };
  }
  lastDispatchSignature = sig;
  lastDispatchTime = now;

  const results = {};
  for (const t of targets) {
    results[t.panelId] = DISPATCH_RESULT.NOT_LOADED;
  }

  if (!chrome?.webNavigation?.getAllFrames || !chrome?.scripting?.executeScript) {
    return { ok: false, error: '스토어 에디션에서는 수동 복사 모드를 사용합니다.', results };
  }
  let allFrames = [];
  try {
    allFrames = await chrome.webNavigation.getAllFrames({ tabId });
  } catch (err) {
    return { ok: false, error: err?.message || '프레임 목록 조회 실패', results };
  }

  const assignments = matchTargetFrames(allFrames, targets);
  const { mergedAdapters } = await getMergedSelectors();

  await Promise.allSettled(
    assignments.map(async (item) => {
      try {
        const [frameRes] = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [item.frameId] },
          func: injectAndDispatchInFrame,
          args: [
            item.panelId,
            item.providerId,
            prompt,
            Boolean(autoSend),
            Boolean(protectDrafts),
            mergedAdapters
          ]
        });
        results[item.panelId] = frameRes?.result?.status || DISPATCH_RESULT.ERROR;
      } catch {
        results[item.panelId] = DISPATCH_RESULT.PERMISSION_REQUIRED;
      }
    })
  );

  return { ok: true, results };
}


async function handleFrameReload(tabId, { targets = [] }) {
  if (!Number.isInteger(tabId) || tabId < 0 || !Array.isArray(targets) || targets.length === 0) {
    return { ok: false, reloaded: [] };
  }

  if (!chrome?.webNavigation?.getAllFrames || !chrome?.scripting?.executeScript) {
    return { ok: false, reloaded: [] };
  }
  let allFrames = [];
  try {
    allFrames = await chrome.webNavigation.getAllFrames({ tabId });
  } catch {
    return { ok: false, reloaded: [] };
  }

  const assignments = matchTargetFrames(allFrames, targets);
  const reloaded = [];

  await Promise.allSettled(
    assignments.map(async (item) => {
      try {
        await chrome.scripting.executeScript({
          target: { tabId, frameIds: [item.frameId] },
          func: () => { location.reload(); }
        });
        reloaded.push(item.panelId);
      } catch {
        // Caller will fall back to frame.src if reload in place fails
      }
    })
  );

  return { ok: true, reloaded };
}


async function handleSnapshotFrameUrls(tabId, { targets = [] }) {
  if (!Number.isInteger(tabId) || tabId < 0 || !Array.isArray(targets) || targets.length === 0) {
    return { ok: false, urls: {} };
  }
  if (!chrome?.webNavigation?.getAllFrames) {
    return { ok: false, urls: {} };
  }
  let allFrames = [];
  try {
    allFrames = await chrome.webNavigation.getAllFrames({ tabId });
  } catch {
    return { ok: false, urls: {} };
  }
  const assignments = matchTargetFrames(allFrames, targets);
  const frameUrlMap = new Map(allFrames.map((f) => [f.frameId, f.url]));
  const urls = {};
  for (const item of assignments) {
    const liveUrl = frameUrlMap.get(item.frameId);
    if (typeof liveUrl === 'string' && liveUrl.startsWith('https://')) {
      urls[item.panelId] = liveUrl;
    }
  }
  return { ok: true, urls };
}

chrome.action.onClicked.addListener(() => {
  openOrFocusWorkspaceTab().catch((err) => {
    console.error('[MAW:SW] Failed to open workspace tab:', err);
  });
});

chrome.tabs.onRemoved.addListener((closedTabId) => {
  unregisterWorkspaceTab(closedTabId).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === MESSAGE_TYPES.REGISTER_WORKSPACE_TAB) {
    registerWorkspaceTab(sender?.tab?.id)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MESSAGE_TYPES.SYNC_CUSTOM_DOMAINS) {
    syncAllRules()
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MESSAGE_TYPES.DISPATCH_TO_FRAMES) {
    handleFrameDispatch(sender?.tab?.id, message.payload || {})
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MESSAGE_TYPES.RELOAD_FRAMES) {
    handleFrameReload(sender?.tab?.id, message.payload || {})
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err), reloaded: [] }));
    return true;
  }

  if (message.type === MESSAGE_TYPES.SNAPSHOT_FRAME_URLS) {
    handleSnapshotFrameUrls(sender?.tab?.id, message.payload || {})
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err), urls: {} }));
    return true;
  }

  if (message.type === MESSAGE_TYPES.OPEN_EXTERNAL_LOGIN) {
    const url = message.payload?.url;
    if (typeof url !== 'string' || !url.startsWith('https://')) {
      sendResponse({ ok: false, error: 'HTTPS URL만 열 수 있습니다.' });
      return false;
    }
    chrome.tabs
      .create({ url, active: true })
      .then((tab) => sendResponse({ ok: true, data: { tabId: tab.id } }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  return false;
});


// Native Chrome commands (Alt+P, Alt+N): works even when cursor is inside an AI iframe,
// and ONLY triggers when the active tab is a registered Multi AI Workspace tab.
if (chrome?.commands?.onCommand) {
  chrome.commands.onCommand.addListener(async (command) => {
    try {
      const workspaceTabIds = await getRegisteredTabIds();
      if (workspaceTabIds.length === 0) return;
      const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const activeTab = activeTabs && activeTabs[0];
      if (!activeTab || !workspaceTabIds.includes(activeTab.id)) return;
      chrome.tabs.sendMessage(activeTab.id, { type: 'MAW_COMMAND', command }).catch(() => {});
    } catch {
      // ignore
    }
  });
}
