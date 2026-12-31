'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdateController } = require('../update-controller');

const tick = () => new Promise(resolve => setImmediate(resolve));
const latest = { isUpdateAvailable: true, updateInfo: { version: '2.0.1', releaseName: 'Wave',
  releaseNotes: [{ version: '2.0.1', note: 'Fix' }, { version: '2.0.0', note: 'Launch' }] } };
function setup(preferences = {}, packaged = true) {
  const updater = new EventEmitter();
  const data = {
    preferences, updater, events: [], tokens: [], restarts: [], checks: 0,
    file: true, busy: false, hook: false, check: () => latest, download: () => ['cache.exe'],
  };
  updater.checkForUpdates = async () => { data.checks++; return data.check(); };
  updater.downloadUpdate = async token => {
    data.tokens.push(token);
    const files = await data.download();
    updater.emit('update-downloaded', latest.updateInfo);
    // Mirrors the order in electron-updater's BaseUpdater.executeDownload.
    if (updater.autoInstallOnAppQuit) data.hook = true;
    return files;
  };
  updater.quitAndInstall = (...args) => data.restarts.push(args);
  return Object.assign(data, createUpdateController({
    preferences, packaged, updater, now: () => 1710111122223, busy: () => data.busy,
    makeToken: () => ({ cancelled: false, cancel() { this.cancelled = true; } }),
    publish: status => data.events.push(status), exists: file => data.file && file === 'cache.exe',
    persist: next => {
      if (data.readOnly) throw new Error('read only');
      data.preferences = next;
    }, log() {},
  }));
}

test('development mode permits settings only, manual mode skips startup checks', async () => {
  const dev = setup({ old: 1 }, false);
  assert.equal((await dev.action('mode:manual')).success, true);
  assert.deepEqual(dev.preferences, { old: 1, mode: 'manual' });
  assert.equal((await dev.action('mode:unknown')).success, false);
  for (const command of ['check', 'download', 'install']) assert.equal((await dev.action(command)).error, 'inactive');
  assert.equal(dev.checks, 0);
  const c = setup(dev.preferences);
  await c.startup();
  assert.equal(c.checks, 0);
  c.check = () => ({ ...latest, isUpdateAvailable: false });
  await c.action('check');
  assert.equal(c.snapshot().state, 'not-available');
  assert.equal(c.preferences.checkedAt, 1710111122223);
  assert.equal(c.preferences.old, 1);
});

test('ask preserves old preferences, skipped release is recoverable from a manual check', async () => {
  const c = setup({ old: 1, checkedAt: 12 });
  assert.equal(c.snapshot().checkedAt, 12);
  await c.startup();
  assert.equal(c.snapshot().mode, 'ask');
  assert.equal(c.snapshot().state, 'available');
  assert.equal(c.snapshot().releaseNotes, '2.0.1\nFix\n\n2.0.0\nLaunch');
  assert.equal(c.snapshot().releaseName, 'Wave');
  assert.equal(c.tokens.length, 0);
  c.readOnly = true;
  assert.equal(c.action('ignore').success, false);
  assert.equal(c.action('mode:silent').success, false);
  assert.equal(c.snapshot().state, 'available');
  c.readOnly = false;
  c.action('ignore');
  assert.equal(c.preferences.ignoredVersion, '2.0.1');
  const next = setup({ ...c.preferences, mode: 'silent' });
  await next.startup();
  assert.equal(next.snapshot().state, 'dismissed');
  await next.action('check');
  assert.equal(next.snapshot().state, 'available');
  assert.equal(next.tokens.length, 0);
  await next.action('download');
  assert.equal(next.snapshot().state, 'downloaded');
  assert.equal(next.preferences.ignoredVersion, '');
  assert.equal(next.preferences.old, 1);
});

test('deduplicates checks and downloads, retries only failed stage, and publishes one terminal error', async () => {
  const c = setup();
  const fail = code => {
    const err = Object.assign(new Error('fail'), { code });
    c.updater.emit('error', err);
    throw err;
  };
  c.check = () => fail('ENOTFOUND');
  await Promise.all([c.action('check'), c.action('check')]);
  assert.equal(c.checks, 1);
  assert.equal(c.snapshot().code, 'network');
  assert.equal(c.preferences.checkedAt, undefined);
  c.check = () => latest;
  await c.action('retry');
  assert.equal(c.snapshot().state, 'available');
  c.download = () => fail('ENOSPC');
  await Promise.all([c.action('download'), c.action('download')]);
  assert.equal(c.tokens.length, 1);
  assert.equal(c.snapshot().code, 'space');
  assert.deepEqual(c.events.filter(s => s.state === 'error').map(s => s.stage), ['check', 'download']);
  c.download = () => {
    c.updater.emit('download-progress', { percent: 42, transferred: 420, total: 1000, bytesPerSecond: 50 });
    assert.equal(c.snapshot().percent, 42);
    return ['cache.exe'];
  };
  await c.action('retry');
  assert.equal(c.snapshot().percent, 100);
  assert.equal(c.snapshot().transferred, 1000);
  assert.equal(c.checks, 2);
  assert.equal(c.tokens.length, 2);
  c.events.forEach((s, i) => assert.equal(s.revision, i + 1));
  assert.equal(c.updater.autoInstallOnAppQuit, false);
  assert.deepEqual(c.restarts, []);
});

test('invalid release metadata cannot claim success', async () => {
  const c = setup();
  c.check = () => ({ isUpdateAvailable: true });
  assert.equal((await c.startup()).success, false);
  assert.equal(c.snapshot().code, 'feed');
  assert.equal(c.snapshot().stage, 'check');
});

test('silent transfer defers, pauses on live activity, ignores late completion and resumes once', async () => {
  const c = setup({ mode: 'silent' });
  c.busy = true;
  await c.startup();
  assert.equal(c.snapshot().deferred, true);
  assert.equal(c.tokens.length, 0);
  let finish;
  c.download = () => new Promise(resolve => { finish = resolve; });
  c.busy = false;
  c.activityChanged();
  await tick();
  assert.equal(c.tokens.length, 1);
  assert.equal(c.updater.autoInstallOnAppQuit, false);
  c.busy = true;
  c.activityChanged();
  assert.equal(c.tokens[0].cancelled, true);
  c.updater.emit('download-progress', { percent: 70 });
  assert.equal(c.snapshot().percent, 0);
  finish(['cache.exe']);
  await tick();
  assert.equal(c.hook, false);
  assert.equal(c.snapshot().state, 'available');
  assert.equal(c.snapshot().deferred, true);
  c.download = () => ['cache.exe'];
  c.busy = false;
  c.activityChanged();
  c.activityChanged();
  await tick();
  assert.equal(c.tokens.length, 2);
  assert.equal(c.snapshot().state, 'downloaded');
  assert.equal(c.hook, true);
  assert.equal(c.updater.autoInstallOnAppQuit, false);
  assert.equal(c.snapshot().installOnQuit, true);
  assert.deepEqual(c.restarts, []);
});

test('cancel, later and ignore stop deferred and active background work', async () => {
  for (const command of ['cancel', 'later', 'ignore', 'mode:manual']) {
    const c = setup({ mode: 'silent' });
    c.busy = true;
    await c.startup();
    await c.action(command);
    c.busy = false;
    c.activityChanged();
    await tick();
    assert.equal(c.tokens.length, 0);
    assert.equal(c.snapshot().deferred, false);
    await c.action('download');
    assert.equal(c.snapshot().state, 'downloaded');
  }
  const c = setup({ mode: 'silent' });
  let finish;
  c.download = () => new Promise(resolve => { finish = resolve; });
  await c.startup();
  await tick();
  c.action('cancel');
  finish(['cache.exe']);
  await tick();
  c.activityChanged();
  await tick();
  assert.equal(c.tokens.length, 1);
  assert.equal(c.snapshot().state, 'available');
});

test('cancel then immediate retry waits for old updater singleton to settle', async () => {
  const c = setup();
  await c.startup();
  let finish;
  c.download = () => new Promise(resolve => { finish = resolve; });
  const first = c.action('download');
  await tick();
  c.action('cancel');
  c.download = () => ['cache.exe'];
  const second = c.action('download');
  assert.equal(c.tokens.length, 1);
  finish(['cache.exe']);
  await Promise.all([first, second]);
  assert.equal(c.tokens.length, 2);
  assert.equal(c.snapshot().state, 'downloaded');
});

test('only an opted-in, clean, explicit and idle full exit arms the quit hook', async () => {
  for (const [mode, actions, user, busy, file, armed] of [
    ['ask', [], true, false, true, false],
    ['ask', ['later'], true, false, true, true],
    ['ask', ['later', 'unschedule'], true, false, true, false],
    ['silent', [], false, false, true, false],
    ['silent', [], true, true, true, false],
    ['silent', [], true, false, false, false],
    ['silent', ['unschedule'], true, false, true, false],
    ['silent', [], true, false, true, true],
  ]) {
    const c = setup({ mode });
    await c.startup();
    if (mode === 'ask') await c.action('download');
    await tick();
    assert.equal(c.hook, true);
    for (const action of actions) c.action(action);
    c.file = file;
    c.busy = busy;
    c.beforeQuit(user);
    assert.equal(c.updater.autoInstallOnAppQuit, armed);
    assert.equal(c.updater.autoRunAppAfterInstall, false);
    assert.deepEqual(c.restarts, []);
  }
});

test('restart needs explicit action, idle HUD and a valid download, with install retry support', async () => {
  const c = setup();
  await c.startup();
  await c.action('download');
  c.busy = true;
  assert.equal(c.action('install').error, 'busy');
  c.busy = false;
  c.file = false;
  assert.equal(c.action('install').error, 'download');
  c.file = true;
  await c.action('retry');
  const install = c.updater.quitAndInstall;
  c.updater.quitAndInstall = () => c.updater.emit('error', new Error('failed'));
  assert.equal(c.action('install').error, 'install');
  assert.equal(c.snapshot().stage, 'install');
  c.updater.quitAndInstall = install;
  assert.equal(c.action('retry').success, true);
  assert.equal(c.snapshot().state, 'installing');
  assert.deepEqual(c.restarts, [[true, true]]);
  assert.equal(c.action('install').success, false);
});

test('delayed startup respects an early cancellation and manual checks reveal a skipped version', async () => {
  const c = setup();
  const early = c.action('check');
  await c.action('cancel');
  await early;
  await c.startup();
  assert.equal(c.snapshot().state, 'idle');
  assert.equal(c.checks, 0);
  const next = setup({ ignoredVersion: '2.0.1' });
  await Promise.all([next.startup(), next.action('check')]);
  assert.equal(next.checks, 1);
  assert.equal(next.snapshot().state, 'available');
  assert.equal(next.snapshot().automatic, false);
});
