'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'word-images-ui.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const bytes = new Blob(['synthetic image bytes'], { type: 'image/png' });

class Events {
  constructor() { this.listeners = new Map(); }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }
  removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
  dispatch(type) { for (const listener of this.listeners.get(type) || []) listener({ type }); }
  listenerCount() { return [...this.listeners.values()].reduce((n, list) => n + list.size, 0); }
}
class Element extends Events {
  constructor(tag) {
    super(); this.tag = tag; this.children = []; this.className = ''; this.hidden = false;
    this.classList = { add() {}, remove() {} };
  }
  append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
  appendChild(child) { this.append(child); return child; }
  setAttribute() {}
  remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
}
function setup(count = 1) {
  const requests = [], urls = [], revoked = [];
  const root = new Events();
  root.WordImages = {
    normalizeImages: images => images,
    getBlob(image) {
      return new Promise((resolve, reject) => requests.push({ image, resolve, reject }));
    }
  };
  root.URL = {
    createObjectURL(blob) { assert.equal(blob, bytes); const url = 'blob:synthetic-' + urls.length; urls.push(url); return url; },
    revokeObjectURL(url) { revoked.push(url); }
  };
  const document = new Events();
  document.visibilityState = 'visible'; document.createElement = tag => new Element(tag);
  vm.runInNewContext(code, { window: root, document });
  const container = new Element('div');
  const images = Array.from({ length: count }, (_, i) => ({ ref: 'gdrive:synthetic-' + i, name: 'Image ' + i, type: 'image/png' }));
  const view = root.WordImageUI.render(container, images);
  const figures = container.children[0].children;
  const picture = i => figures[i].children[0].children[0];
  const status = i => figures[i].children[1];
  return { root, document, requests, urls, revoked, container, view, picture, status, images };
}

test('a reconnect notification before an old image request fails is retained and retries automatically', async () => {
  const app = setup();
  assert.equal(app.requests.length, 1);
  app.root.dispatch('word-images-ready');
  app.requests[0].reject(Object.assign(new Error('expired old request'), { auth: true }));
  await settle();
  assert.equal(app.requests.length, 2, 'the new connection must retry the rejected old request without a click');
  app.requests[1].resolve(bytes); await settle(); app.picture(0).onload();
  assert.equal(app.status(0).hidden, true);
  assert.equal(app.requests.length, 2);
  app.view.destroy();
});

test('several recovery notifications during one request coalesce to one retry and do not loop on failure', async () => {
  const app = setup();
  for (let i = 0; i < 5; i++) app.root.dispatch('word-images-ready');
  assert.equal(app.requests.length, 1, 'no concurrent fetch for the same image');
  app.requests[0].reject(new Error('old connection unavailable')); await settle();
  assert.equal(app.requests.length, 2);
  app.requests[1].reject(new Error('connection still unavailable')); await settle(); await settle();
  assert.equal(app.requests.length, 2, 'a failed retry waits for a new recovery event');
  app.view.destroy();
});

test('focus, pageshow, and visible return retry failed images without reloading a successful image', async () => {
  const app = setup(2);
  app.requests[0].resolve(bytes); app.requests[1].reject(new Error('offline'));
  await settle(); app.picture(0).onload();
  app.root.dispatch('focus');
  assert.equal(app.requests.length, 3);
  assert.equal(app.requests[2].image.ref, app.images[1].ref);
  app.root.dispatch('pageshow'); app.document.dispatch('visibilitychange');
  assert.equal(app.requests.length, 3);
  app.requests[2].resolve(bytes); await settle(); app.picture(1).onload();
  app.root.dispatch('word-images-ready'); await settle();
  assert.equal(app.requests.length, 3, 'successful photos and successful retried requests stay in place');
  assert.equal(app.status(0).hidden, true); assert.equal(app.status(1).hidden, true);
  app.view.destroy();
});

test('background events wait until the page is visible before retrying a failed image', async () => {
  const app = setup();
  app.requests[0].reject(new Error('offline')); await settle();
  app.document.visibilityState = 'hidden';
  app.document.dispatch('visibilitychange'); app.root.dispatch('focus'); app.root.dispatch('online');
  assert.equal(app.requests.length, 1);
  app.document.visibilityState = 'visible'; app.document.dispatch('visibilitychange');
  assert.equal(app.requests.length, 2);
  app.requests[1].resolve(bytes); await settle();
  app.view.destroy();
});

test('destroy removes recovery listeners and cancels a queued retry from an old card', async () => {
  const app = setup();
  app.root.dispatch('word-images-ready'); app.view.destroy();
  assert.equal(app.root.listenerCount(), 0); assert.equal(app.document.listenerCount(), 0);
  app.requests[0].reject(new Error('expired old request')); await settle();
  for (const event of ['online', 'word-images-ready', 'focus', 'pageshow']) app.root.dispatch(event);
  app.document.dispatch('visibilitychange');
  assert.equal(app.requests.length, 1); assert.equal(app.urls.length, 0);
  assert.equal(app.container.children.length, 0);
});
