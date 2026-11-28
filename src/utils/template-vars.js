/**
 * Variable Prompt Template parser and renderer (`{{variable}}`).
 */

const VAR_REGEX = /\{\{\s*([^{}]+?)\s*\}\}/g;

export function extractTemplateVariables(templateText = '') {
  if (typeof templateText !== 'string' || !templateText) return [];
  const seen = new Set();
  const vars = [];
  let match;
  VAR_REGEX.lastIndex = 0;
  while ((match = VAR_REGEX.exec(templateText)) !== null) {
    const name = match[1].trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      vars.push(name);
    }
  }
  return vars;
}

export function fillTemplateVariables(templateText = '', values = {}) {
  if (typeof templateText !== 'string') return '';
  return templateText.replace(VAR_REGEX, (full, rawName) => {
    const key = rawName.trim();
    if (Object.hasOwn(values, key) && String(values[key]).trim() !== '') {
      return String(values[key]);
    }
    return full;
  });
}
