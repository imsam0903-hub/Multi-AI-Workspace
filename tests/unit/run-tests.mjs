/**
 * Multi AI Workspace v1.1.1 - Automated Verification Suite (Node 18+ Compatible)
 * Run with: node tests/unit/run-tests.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildScopedFrameRule, extractHostname, FRAME_RULE_ID } from '../../src/background/frame-rules.js';
import { LocalStore } from '../../src/storage/store.js';
import { classifyPromptShortcut } from '../../src/ui/prompt-editor.js';
import { MESSAGES } from '../../src/i18n/messages.js';
import { validateCustomProvider, validateBackupPayload } from '../../src/security/input-validator.js';
import { ADAPTER_SELECTORS, matchTargetFrames } from '../../src/dispatch/adapters.js';
import { extractTemplateVariables, fillTemplateVariables } from '../../src/utils/template-vars.js';
import { computeSoloSelection, classifyWorkspaceShortcut } from '../../src/utils/response-bundle.js';
import { buildStoreManifest } from '../../scripts/build-releases.mjs';
import { DEFAULT_SETTINGS, LAYOUTS, detectDefaultLanguage } from '../../src/utils/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

console.log('\n=== Multi AI Workspace v1.1.1 Automated Verification ===\n');

await test('A-1: Manifest V3 v1.1.1 classic SW, no sidePanel, ZERO content_scripts', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(m.manifest_version, 3);
  assert.equal(m.version, '1.1.1');
  assert.equal(m.background.type, undefined);
  assert.equal(m.side_panel, undefined);
  assert.ok(!m.permissions.includes('sidePanel'));
  assert.equal(m.content_scripts, undefined);
  assert.equal(m.commands['toggle-prompt-bar'].suggested_key.default, 'Alt+P');
  assert.equal(m.commands['new-chat-all'].suggested_key.default, 'Alt+N');
  assert.equal(detectDefaultLanguage('ko-KR'), 'ko');
  assert.equal(detectDefaultLanguage('ja'), 'ja');
  assert.equal(detectDefaultLanguage('en-US'), 'en');
  assert.equal(detectDefaultLanguage('ro-RO'), 'ro');
  assert.equal(detectDefaultLanguage('zh-CN'), 'zh');
  assert.equal(detectDefaultLanguage('fr-FR'), 'fr');
  assert.equal(detectDefaultLanguage('vi-VN'), 'vi');
  assert.equal(detectDefaultLanguage('ar-SA'), 'en');
  assert.equal(detectDefaultLanguage(''), 'en');
});

await test('A-2: Dual-edition store manifest strips declarativeNetRequest & host_permissions', () => {
  const localM = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const storeM = buildStoreManifest(localM);
  assert.deepEqual(storeM.permissions, ['storage']);
  assert.equal(storeM.host_permissions, undefined);
});

await test('A-2b: Manifest locale references resolve for both editions in English and Korean', () => {
  const localM = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const storeM = buildStoreManifest(localM);
  assert.equal(storeM.optional_host_permissions, undefined);
  assert.equal(localM.default_locale, 'en');
  assert.equal(storeM.default_locale, 'en');
  for (const locale of ['en', 'ko']) {
    const messages = JSON.parse(fs.readFileSync(path.join(ROOT, '_locales', locale, 'messages.json'), 'utf8'));
    for (const manifest of [localM, storeM]) {
      const refs = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map(m => m[1]);
      assert.equal(refs.length, 6);
      for (const key of refs) assert.ok(messages[key]?.message, `${locale} / ${key}`);
      assert.ok(messages.appDescription.message.length <= 132);
      for (const provider of ['ChatGPT', 'Gemini', 'Claude', 'Grok']) {
        assert.ok(messages.appDescription.message.includes(provider));
      }
    }
    assert.notEqual(messages.appName.message, messages.storeAppName.message);
  }
});

await test('A-3: Security scan - zero eval, zero innerHTML, zero window.confirm, zero ES import in SW', () => {
  const swCode = fs.readFileSync(path.join(ROOT, 'src/background/service-worker.js'), 'utf8');
  assert.ok(!/^\s*import\s+/m.test(swCode));
  assert.ok(swCode.includes('MAW_SNAPSHOT_FRAME_URLS'));
  assert.ok(!swCode.includes('MAW_COLLECT_ALL_RESPONSES'), 'Response scraping cleanly removed');

  const walk = (dir) => {
    let out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) out = out.concat(walk(p));
      else if (e.name.endsWith('.js') || e.name.endsWith('.html')) out.push(p);
    }
    return out;
  };
  for (const file of walk(path.join(ROOT, 'src'))) {
    const code = fs.readFileSync(file, 'utf8');
    assert.ok(!/\beval\s*\(/.test(code), `eval found in ${file}`);
    assert.ok(!/\.innerHTML\b/.test(code), `innerHTML found in ${file}`);
    assert.ok(!/window\.confirm\s*\(/.test(code), `window.confirm found in ${file}`);
    assert.ok(!/stopImmediatePropagation/.test(code), `stopImmediatePropagation found in ${file}`);
  }
});

await test('A-4: Complete i18n parity across all 10 languages (ko, en, ja, zh, es, fr, de, pt, ro, vi)', () => {
  const langs = ['ko', 'en', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ro', 'vi'];
  const baseKeys = Object.keys(MESSAGES.en).sort();
  for (const lang of langs) {
    assert.deepEqual(Object.keys(MESSAGES[lang]).sort(), baseKeys, `Key mismatch in ${lang}`);
  }
});

await test('B-1: Workspace shortcuts Alt+1..4, Alt+N, Alt+P and Solo toggle', () => {
  assert.deepEqual(classifyWorkspaceShortcut({ altKey: true, key: '2' }), { action: 'toggleMaximize', index: 1 });
  // Alt+P and Alt+N are handled exclusively by chrome.commands (no double-firing in keydown)
  assert.equal(classifyWorkspaceShortcut({ altKey: true, key: 'P', code: 'KeyP' }), null);
  assert.equal(classifyWorkspaceShortcut({ altKey: true, key: 'n', code: 'KeyN' }), null);
  assert.deepEqual(classifyWorkspaceShortcut({ altKey: true, key: '1', code: 'Digit1' }), { action: 'toggleMaximize', index: 0 });
  assert.equal(classifyWorkspaceShortcut({ altKey: false, key: '1' }), null);

  const solo = computeSoloSelection([{ panelId: 'p1', selected: true }, { panelId: 'p2', selected: true }], 'p2');
  assert.deepEqual(solo.map((p) => p.selected), [false, true]);
});

await test('B-2: Template category tags, inline edit, and lastUrl session persistence', async () => {
  const store = new LocalStore(null);
  assert.equal(DEFAULT_SETTINGS.restoreLastUrls, true);

  const t1 = await store.saveTemplate({ title: '코드 리뷰', content: '{{코드}} 검토해줘', tag: 'coding' });
  await store.saveTemplate({ title: '번역', content: '{{문장}} 번역해줘', tag: 'translation' });

  assert.equal((await store.getTemplates('all')).length, 2);
  assert.equal((await store.getTemplates('coding')).length, 1);

  // Inline edit keeps ID and updates tag & content
  await store.saveTemplate({ id: t1.id, title: '심화 코드 리뷰', content: '{{코드}} 보안 검토', tag: 'review' });
  assert.equal((await store.getTemplates('coding')).length, 0);
  assert.equal((await store.getTemplates('review'))[0].title, '심화 코드 리뷰');

  // Panel lastUrl persists & round-trips
  const ws = await store.getWorkspace();
  ws.panels[0].lastUrl = 'https://chatgpt.com/c/abc-123';
  await store.saveWorkspace(ws);
  assert.equal((await store.getWorkspace()).panels[0].lastUrl, 'https://chatgpt.com/c/abc-123');
});

await test('B-3: History search/pin, selector overrides, presets, templates & frame matching regression', async () => {
  const store = new LocalStore(null);
  const h1 = await store.addHistory({ id: 'h1', prompt: '파이썬 정리', targets: ['chatgpt'], createdAt: '2026-11-28T09:00:00Z' });
  await store.addHistory({ id: 'h2', prompt: '자바스크립트', targets: ['gemini'], createdAt: '2026-11-28T10:00:00Z' });
  await store.toggleHistoryPin(h1.id);
  assert.equal((await store.getHistory())[0].id, 'h1');
  assert.equal((await store.getHistory('파이썬')).length, 1);

  await store.saveSelectorOverride('chatgpt.com', { editor: '#custom-ed' });
  assert.equal((await store.getSelectorOverrides())['chatgpt.com'].editor, '#custom-ed');

  assert.deepEqual(extractTemplateVariables('{{주제}} 요약'), ['주제']);
  assert.equal(fillTemplateVariables('{{주제}} 요약', { 주제: 'AI' }), 'AI 요약');
  assert.equal(classifyPromptShortcut({ key: 'Enter', code: 'Enter', ctrlKey: true }), 'send');
  assert.equal(classifyPromptShortcut({ key: 'Enter', code: 'Enter', ctrlKey: true, shiftKey: true }), 'fill');
  assert.equal(extractHostname('https://www.perplexity.ai/'), 'www.perplexity.ai');
  assert.equal(buildScopedFrameRule([1], ['example.com']).id, FRAME_RULE_ID);
  assert.equal(validateCustomProvider({ name: 'OK', url: 'https://example.com/' }).valid, true);
  assert.equal(validateBackupPayload({ app: 'Multi AI Workspace' }).valid, true);
  assert.ok(ADAPTER_SELECTORS['chatgpt.com'].editors.length > 0);
  assert.equal(
    matchTargetFrames(
      [{ frameId: 0, parentFrameId: -1, url: 'chrome-extension://x/w.html' }, { frameId: 5, parentFrameId: 0, url: 'https://chatgpt.com/' }],
      [{ panelId: 'p1', providerId: 'chatgpt', url: 'https://chatgpt.com/' }]
    )[0].frameId,
    5
  );
  await store.saveCustomPreset({ name: '테스트', layout: LAYOUTS.ONE_BY_TWO, providerIds: ['chatgpt', 'gemini'] });
  assert.equal((await store.getAllPresets()).length, 4);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})\n`);
if (failed > 0) process.exit(1);
