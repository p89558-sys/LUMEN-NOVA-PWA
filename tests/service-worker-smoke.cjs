#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function verifyServiceWorker(appDirectory, expectedCache) {
  const file = path.join(__dirname, '..', appDirectory, 'sw.js');
  const source = fs.readFileSync(file, 'utf8');

  // Parse the actual checked-out Service Worker source.
  new vm.Script(source, { filename: file });

  const handlers = new Map();
  const cacheNames = [];
  const precachedUrls = [];
  const cachedResponse = { source: 'cache' };
  const networkResponse = { source: 'network' };

  const cache = {
    async addAll(urls) {
      precachedUrls.push(...urls);
    }
  };

  const context = {
    self: {
      addEventListener(eventName, handler) {
        handlers.set(eventName, handler);
      }
    },
    caches: {
      async open(name) {
        cacheNames.push(name);
        return cache;
      },
      async match(request) {
        return request === './index.html' ? cachedResponse : undefined;
      }
    },
    async fetch() {
      return networkResponse;
    }
  };

  vm.runInNewContext(source, context, { filename: file });

  assert.ok(handlers.has('install'), appDirectory + ': install listener missing');
  assert.ok(handlers.has('fetch'), appDirectory + ': fetch listener missing');

  let installPromise;
  handlers.get('install')({
    waitUntil(promise) {
      installPromise = promise;
    }
  });
  assert.ok(installPromise, appDirectory + ': install did not call waitUntil');
  await installPromise;

  assert.deepEqual(cacheNames, [expectedCache]);
  assert.deepEqual(
    precachedUrls,
    ['./', './index.html', './style.css', './app.js', './manifest.webmanifest']
  );

  let cachedFetchPromise;
  handlers.get('fetch')({
    request: './index.html',
    respondWith(promise) {
      cachedFetchPromise = promise;
    }
  });
  assert.equal(await cachedFetchPromise, cachedResponse);

  let networkFetchPromise;
  handlers.get('fetch')({
    request: './not-precached.json',
    respondWith(promise) {
      networkFetchPromise = promise;
    }
  });
  assert.equal(await networkFetchPromise, networkResponse);

  return {
    app: appDirectory,
    syntax: 'PASS',
    evaluation: 'PASS',
    install: 'PASS',
    precachedAssets: precachedUrls.length,
    cacheHit: 'PASS',
    networkFallback: 'PASS'
  };
}

(async () => {
  const results = [];
  results.push(await verifyServiceWorker('LUMEN_PWA', 'lottery-539-v011'));
  results.push(await verifyServiceWorker('NOVA_PWA', 'lottery-4star-v011'));
  process.stdout.write(JSON.stringify({
    node: process.version,
    results
  }, null, 2) + '\n');
})().catch(error => {
  process.stderr.write((error.stack || String(error)) + '\n');
  process.exitCode = 1;
});
