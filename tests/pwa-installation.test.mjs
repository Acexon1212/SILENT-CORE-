import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const manifest = JSON.parse(await readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
const worker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const entry = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('install manifest contains the core PWA identity and launch settings', () => {
  assert.equal(manifest.name, 'SILENT CORE — Market Analysis');
  assert.equal(manifest.short_name, 'SILENT CORE');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'any');
  assert.equal(manifest.prefer_related_applications, false);
});

test('install manifest advertises both required icon sizes', () => {
  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512'));
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/svg+xml');
    assert.ok(icon.src.startsWith('icons/'));
  }
});

test('app entry links the manifest and supports standalone mobile launch', () => {
  assert.match(entry, /rel="manifest"/);
  assert.match(entry, /apple-mobile-web-app-capable/);
  assert.match(entry, /viewport-fit=cover/);
});

test('service worker versions its shell and excludes authenticated market APIs from cache', () => {
  assert.match(worker, /silent-core-shell-v4/);
  assert.ok(worker.includes('Never cache market data, Supabase requests, authentication, or API responses.'));
  assert.match(worker, /SKIP_WAITING/);
  assert.match(worker, /request\.mode === 'navigate'/);
});
