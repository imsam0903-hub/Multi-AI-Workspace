/**
 * IME-safe unified prompt keyboard handler (v0.4.2).
 *
 * Shortcut design:
 * - Ctrl+Enter (or Cmd+Enter): Fill & send to all checked AI panels immediately.
 * - Ctrl+Shift+Enter (or Cmd+Shift+Enter): Fill ONLY (do not click send) so user can review.
 * - Plain Enter / Shift+Enter: Normal newline inside the unified prompt textarea.
 * - Works cleanly even right after Windows Korean IME composition (defers 1 tick to commit Hangul).
 */

export function classifyPromptShortcut(event) {
  if (!event || event.repeat || event.altKey) return 'none';
  if (!(event.ctrlKey || event.metaKey)) return 'none';
  if (event.key !== 'Enter' && event.code !== 'Enter') return 'none';
  return event.shiftKey ? 'fill' : 'send';
}

export function shouldTriggerCtrlEnterSend(event) {
  return classifyPromptShortcut(event) === 'send';
}

export function bindPromptEditor(textarea, { onCtrlEnterSend, onCtrlShiftEnterFill }) {
  if (!textarea) return () => {};

  const onKeyDown = (event) => {
    const action = classifyPromptShortcut(event);
    if (action === 'none') return;
    event.preventDefault();
    setTimeout(() => {
      if (action === 'send' && onCtrlEnterSend) {
        onCtrlEnterSend(textarea.value);
      } else if (action === 'fill' && onCtrlShiftEnterFill) {
        onCtrlShiftEnterFill(textarea.value);
      }
    }, 0);
  };

  textarea.addEventListener('keydown', onKeyDown);
  return () => textarea.removeEventListener('keydown', onKeyDown);
}
