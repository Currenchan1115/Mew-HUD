'use strict';

// electron-updater emits events and settles promises for the same operation.
// Publish terminal states from the promises only. Its NSIS installer is the
// exception: quitAndInstall() reports failures via the error event.
const modes = new Set(['ask', 'silent', 'manual']);
const ok = Object.freeze({ success: true });
const reject = error => ({ success: false, error });
const bytes = value => Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
function errorCode(error) {
  const hint = [error?.code, error?.statusCode, error?.message].join(' ');
  if (/ENOSPC|not enough space|disk full|no space left/i.test(hint)) return 'space';
  if (/404|invalid.signature|checksum|sha512|ERR_UPDATER|latest\.yml|release feed/i.test(hint)) return 'feed';
  if (/network|ENOTFOUND|ECONN|EAI_AGAIN|ERR_(INTERNET|NAME|CONNECTION|PROXY|NETWORK|TIMED)|ENET|timed? ?out|EHOST|ETIMEDOUT|50[0234]/i.test(hint)) return 'network';
  return 'other';
}

function createUpdateController({ updater, packaged, makeToken, busy, preferences = {}, persist,
  publish, now = Date.now, exists = require('node:fs').existsSync, log = console.warn }) {
  let prefs = { ...preferences };
  let mode = modes.has(prefs.mode) ? prefs.mode : 'ask';
  let pending = null, installer = null, stopping = false, explicitSchedule = false;
  let checkedThisSession = false;
  let status = {
    state: 'idle', revision: 0, mode, packaged,
    checkedAt: Number.isFinite(prefs.checkedAt) ? prefs.checkedAt : undefined,
    ignoredVersion: typeof prefs.ignoredVersion === 'string' ? prefs.ignoredVersion : undefined,
  };
  function set(change) {
    status = { ...status, ...change, revision: status.revision + 1 };
    if (!stopping) publish({ ...status });
  }
  function save(changes) {
    const next = { ...prefs, ...changes };
    try {
      persist(next);
      prefs = next;
      return true;
    } catch (error) {
      log('[Updater] Preferences not saved', error);
      return false;
    }
  }
  function failure(stage, error) {
    log('[Updater] ' + stage, error);
    set({ state: 'error', stage, code: errorCode(error), deferred: false, installOnQuit: false });
    return reject(stage);
  }
  function summary(info) {
    const notes = info.releaseNotes;
    return {
      version: info.version,
      releaseName: typeof info.releaseName === 'string' ? info.releaseName : '',
      releaseNotes: typeof notes === 'string' ? notes : Array.isArray(notes)
        ? notes.map(n => [n?.version, n?.note].filter(x => typeof x === 'string').join('\n')).join('\n\n')
        : '',
    };
  }
  function run(stage, automatic, work) {
    const job = { stage, automatic, cancelled: false };
    pending = job;
    job.promise = Promise.resolve().then(() => work(job)).catch(error => {
      if (job.cancelled || stopping) return ok;
      return failure(stage, error);
    }).finally(() => {
      if (pending === job) pending = null;
      if (!stopping) activityChanged();
    });
    return job.promise;
  }
  const transfer = { percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 };
  function check(automatic = false) {
    if (!packaged || stopping) return reject('inactive');
    if (automatic && (mode === 'manual' || checkedThisSession || status.state !== 'idle')) return ok;
    if (pending?.stage === 'check') {
      // A manual check joined an in-flight startup check. Reveal ignored releases too.
      if (!automatic && pending.automatic) {
        pending.automatic = false;
        set({ automatic: false, mute: false });
      }
      return pending.promise;
    }
    if (pending || status.state === 'installing' || installer) return reject('invalid');
    checkedThisSession = true;
    set({ state: 'checking', automatic, stage: undefined, code: undefined,
      version: undefined, releaseNotes: undefined, releaseName: undefined,
      mute: automatic && mode !== 'ask', deferred: false, installOnQuit: false, ...transfer });
    return run('check', automatic, async job => {
      if (job.cancelled || stopping) return ok;
      const result = await updater.checkForUpdates();
      if (job.cancelled || stopping) return ok;
      const info = result?.updateInfo || result?.versionInfo;
      if (!info?.version || typeof result.isUpdateAvailable !== 'boolean') {
        throw new Error('Invalid release feed');
      }
      const checkedAt = now();
      save({ checkedAt });
      const ignored = status.ignoredVersion === info.version;
      const dismiss = job.automatic && ignored;
      const available = result.isUpdateAvailable;
      const deferred = available && mode === 'silent' && !ignored;
      set({ ...summary(info), checkedAt, deferred, automatic: job.automatic,
        state: !available ? 'not-available' : dismiss ? 'dismissed' : 'available',
        mute: dismiss || deferred || (job.automatic && mode !== 'ask') });
      return ok;
    });
  }
  function download(automatic = false) {
    if (pending?.stage === 'download' && !pending.cancelled) return pending.promise;
    if (pending || !status.version || !['available', 'dismissed', 'error'].includes(status.state) ||
        (status.state === 'error' && !['download', 'install'].includes(status.stage))) return reject('invalid');
    if (automatic && (busy() || mode !== 'silent')) return reject('busy');
    if (status.ignoredVersion === status.version) {
      if (automatic || !save({ ignoredVersion: '' })) return reject('prefs');
    }
    set({ state: 'downloading', ...transfer, stage: undefined, code: undefined, automatic,
      ignoredVersion: prefs.ignoredVersion, deferred: false, mute: automatic, installOnQuit: false });
    return run('download', automatic, async job => {
      if (job.cancelled || stopping) return ok;
      job.token = makeToken();
      try {
        const files = await updater.downloadUpdate(job.token);
        if (job.cancelled || stopping) return ok;
        // Never reconstruct readiness from preferences or directly execute a
        // cached file. downloadUpdate validates the release and its own cache.
        if (!files?.[0] || !exists(files[0])) throw new Error('Installer missing');
        installer = files[0];
        explicitSchedule = false;
        const total = status.total || status.transferred;
        set({ state: 'downloaded', percent: 100, total, transferred: total, bytesPerSecond: 0,
          installOnQuit: mode === 'silent', mute: mode === 'silent' });
        return ok;
      } finally {
        if (!stopping) updater.autoInstallOnAppQuit = false;
      }
    });
  }
  function cancel(deferred = false) {
    if (!status.deferred && !['checking', 'downloading'].includes(status.state)) return reject('invalid');
    const job = pending;
    if (job) {
      job.cancelled = true;
      job.token?.cancel();
    }
    updater.autoInstallOnAppQuit = false;
    set({ state: status.version ? 'available' : 'idle', mute: true, deferred, ...transfer });
    return ok;
  }
  function activityChanged() {
    if (!packaged || stopping) return;
    if (busy() && pending?.automatic && !pending.cancelled && status.state === 'downloading') {
      cancel(true);
    } else if (!pending && !busy() && mode === 'silent' && status.state === 'available' && status.deferred) {
      void download(true);
    }
  }
  function install() {
    if (busy()) return reject('busy');
    if (!installer || !(status.state === 'downloaded' || status.state === 'error' && status.stage === 'install')) return reject('invalid');
    if (!exists(installer)) {
      installer = null;
      return failure('download', new Error('Installer missing'));
    }
    set({ state: 'installing', automatic: false, installOnQuit: false, stage: undefined, code: undefined });
    try {
      // Only a direct Install action may restart the application.
      updater.quitAndInstall(true, true);
      return status.state === 'error' ? reject('install') : ok;
    } catch (error) { return failure('install', error); }
  }
  function action(command) {
    if (stopping || status.state === 'installing') return reject('invalid');
    if (typeof command === 'string' && command.startsWith('mode:')) {
      const next = command.slice(5);
      if (!modes.has(next)) return reject('invalid');
      if (next === mode) return ok;
      if (!save({ mode: next })) return reject('prefs');
      mode = next;
      if (pending?.automatic && !pending.cancelled &&
          (mode === 'manual' || pending.stage === 'download' && mode !== 'silent')) cancel();
      const scheduled = !!installer && (mode === 'silent' || explicitSchedule);
      set({ mode, installOnQuit: scheduled, deferred: mode === 'silent' &&
        status.state === 'available' && !status.mute && status.version !== status.ignoredVersion,
        mute: installer ? scheduled : status.mute });
      activityChanged();
      return ok;
    }
    if (!packaged) return reject('inactive');
    // A canceled updater transfer may still be unwinding. Wait for it before
    // starting a new explicit request so both cannot write the same cache.
    if (pending?.cancelled && (command === 'check' || command === 'download')) {
      return pending.promise.then(() => action(command));
    }
    switch (command) {
      case 'check': return check();
      case 'download': return download();
      case 'install': return install();
      case 'retry':
        if (status.state !== 'error') return reject('invalid');
        return status.stage === 'check' ? check() : status.stage === 'install' ? install() : download();
      case 'cancel': return cancel();
      case 'unschedule':
        if (status.state !== 'downloaded') return reject('invalid');
        explicitSchedule = false;
        set({ installOnQuit: false, mute: false });
        return ok;
      case 'later':
        if (status.state === 'downloaded') {
          explicitSchedule = true;
          set({ mute: true, installOnQuit: true });
          return ok;
        }
        if (!['available','dismissed','error'].includes(status.state)) return reject('invalid');
        if (status.state === 'error') set({ mute: true, deferred: false });
        else set({ state: 'dismissed', mute: true, deferred: false });
        return ok;
      case 'ignore':
        if (!status.version || !['available','dismissed'].includes(status.state)) return reject('invalid');
        if (!save({ ignoredVersion: status.version })) return reject('prefs');
        set({ state: 'dismissed', ignoredVersion: status.version, mute: true, deferred: false });
        return ok;
      default: return reject('invalid');
    }
  }
  if (packaged) {
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.autoRunAppAfterInstall = false;
    updater.on('update-downloaded', () => {
      // BaseUpdater registers its quit listener synchronously after this
      // event. The download's finally block disarms it until beforeQuit.
      if (!stopping && status.state === 'downloading' && pending && !pending.cancelled) {
        updater.autoInstallOnAppQuit = true;
      }
    });
    updater.on('download-progress', progress => {
      if (stopping || pending?.cancelled || status.state !== 'downloading') return;
      const percent = Number.isFinite(progress.percent) ? Math.min(100, Math.max(0, progress.percent)) : 0;
      set({ percent, transferred: bytes(progress.transferred), total: bytes(progress.total),
        bytesPerSecond: bytes(progress.bytesPerSecond) });
    });
    updater.on('error', error => {
      if (!stopping && status.state === 'installing') failure('install', error);
    });
  }
  return {
    action, activityChanged, snapshot: () => ({ ...status }), startup: () => check(true),
    beforeQuit(userRequested) {
      if (stopping) return;
      stopping = true;
      if (!packaged) return;
      if (status.state === 'downloading') pending?.token?.cancel();
      // NSIS's native quit hook calls install(true, false) on a clean exit,
      // never quitAndInstall(). Gate it before HUD/export cleanup clears busy().
      updater.autoInstallOnAppQuit = Boolean(userRequested && status.state === 'downloaded' &&
        status.installOnQuit && installer && exists(installer) && !busy());
    },
  };
}

module.exports = { createUpdateController };
