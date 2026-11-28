/**
 * Workspace panel selection & keyboard shortcut helpers (v1.0.0 GA).
 * Note: Alt+P (toggle prompt bar) and Alt+N (new chat all) are handled natively by
 * Chrome's `commands` API so they work even when focus is inside an AI iframe without
 * double-firing. Alt+1..4 remain scoped to workspace.html keydown.
 */

export function computeSoloSelection(panels = [], targetPanelId) {
  const onlyTargetSelected = panels.every((p) =>
    p.panelId === targetPanelId ? p.selected !== false : p.selected === false
  );
  return panels.map((p) => ({
    ...p,
    selected: onlyTargetSelected ? true : p.panelId === targetPanelId
  }));
}

export function classifyWorkspaceShortcut(event) {
  if (!event || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) {
    return null;
  }
  const code = String(event.code || '');
  const key = String(event.key || '').toLowerCase();

  if (code === 'Digit1' || key === '1') return { action: 'toggleMaximize', index: 0 };
  if (code === 'Digit2' || key === '2') return { action: 'toggleMaximize', index: 1 };
  if (code === 'Digit3' || key === '3') return { action: 'toggleMaximize', index: 2 };
  if (code === 'Digit4' || key === '4') return { action: 'toggleMaximize', index: 3 };
  return null;
}
