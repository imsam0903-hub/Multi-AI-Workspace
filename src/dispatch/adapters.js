/**
 * Service-specific & generic frame input/send adapters (v0.4.1).
 *
 * Executed ONCE per Ctrl+Enter / Send action ONLY inside matched sub_frames
 * (via explicit frameIds from chrome.webNavigation.getAllFrames — never touches frame 0).
 */

export const ADAPTER_SELECTORS = Object.freeze({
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
});

/**
 * Matches webNavigation.getAllFrames() entries against selected panel targets.
 * Excludes frameId === 0 (chrome-extension:// workspace.html) and non-HTTPS frames.
 */
export function matchTargetFrames(allFrames = [], targets = []) {
  const allWebFrames = (Array.isArray(allFrames) ? allFrames : []).filter(
    (f) => f && f.frameId > 0 && typeof f.url === 'string' && f.url.startsWith('https://')
  );
  // Prioritize direct children of workspace.html (parentFrameId === 0) so nested auth/sandbox iframes are never picked
  const directFrames = allWebFrames.filter((f) => f.parentFrameId === 0 || f.parentFrameId === undefined);
  const webFrames = directFrames.length > 0 ? directFrames : allWebFrames;

  const usedFrameIds = new Set();
  const assignments = [];

  for (const target of targets) {
    let targetHost = '';
    try {
      targetHost = new URL(target.url).hostname.toLowerCase();
    } catch {
      continue;
    }

    const found = webFrames.find((f) => {
      if (usedFrameIds.has(f.frameId)) return false;
      try {
        const frameHost = new URL(f.url).hostname.toLowerCase();
        return frameHost === targetHost || frameHost.endsWith(`.${targetHost}`) || targetHost.endsWith(`.${frameHost}`);
      } catch {
        return false;
      }
    });

    if (found) {
      usedFrameIds.add(found.frameId);
      assignments.push({
        panelId: target.panelId,
        providerId: target.providerId,
        frameId: found.frameId,
        url: found.url
      });
    }
  }

  return assignments;
}

/**
 * Self-contained function injected into a SINGLE matched sub_frame via explicit frameIds: [frameId].
 */
export async function injectAndDispatchInFrame(panelId, providerId, promptText, autoSend, selectorTable) {
  const currentHost = location.hostname.toLowerCase();
  const config =
    selectorTable[currentHost] ||
    Object.entries(selectorTable).find(([host]) => host !== 'default' && currentHost.endsWith(`.${host}`))?.[1] ||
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

  try {
    editor.focus({ preventScroll: true });

    if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
      const proto =
        editor instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(editor, promptText);
      else editor.value = promptText;

      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: promptText }));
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
        // Fallback for Quill (Gemini) & ProseMirror (ChatGPT/Claude) in background frames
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
  } catch {
    return { panelId, providerId, status: 'ERROR' };
  }

  if (!autoSend) {
    return { panelId, providerId, status: 'FILLED' };
  }

  // Wait up to 1.5s for React/Angular/ProseMirror to enable the send button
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
