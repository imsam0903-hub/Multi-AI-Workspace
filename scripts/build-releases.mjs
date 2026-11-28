/**
 * Multi AI Workspace v0.6.0 - Dual Edition Release Builder
 *
 * Produces two distinct manifest configurations from the same codebase:
 * 1. Local Edition (manifest.json): Full single-tab 3-panel iframe + Ctrl+Enter + 📋 copy (Developer Mode).
 * 2. Chrome Web Store Edition (store-manifest.json): Strips declarativeNetRequest & broad host_permissions
 *    to comply strictly with Chrome Web Store header-modification policies.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export function buildStoreManifest(localManifest) {
  const store = structuredClone(localManifest);
  store.name = 'Multi AI Workspace (Store Edition)';
  store.permissions = ['storage'];
  delete store.host_permissions;
  delete store.optional_host_permissions;
  return store;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const localManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const storeManifest = buildStoreManifest(localManifest);
  const outDir = path.join(ROOT, 'dist');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, 'manifest.store.json'),
    JSON.stringify(storeManifest, null, 2) + '\n',
    'utf8'
  );
  console.log('Generated dist/manifest.store.json (Store Edition, permissions:', storeManifest.permissions.join(', '), ')');
}
