const fs = require('fs');
const path = require('path');

function getResourceDir() {
  return process.env.UMA_HUD_RESOURCE_DIR || __dirname;
}

function getDataDir() {
  return process.env.UMA_HUD_DATA_DIR || path.join(__dirname, 'local', 'data');
}

function resourcePath(...segments) {
  return path.join(getResourceDir(), ...segments);
}

function dataPath(...segments) {
  return path.join(getDataDir(), ...segments);
}

function copyFileIfMissing(source, destination) {
  if (fs.existsSync(destination) || !fs.existsSync(source)) return;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}

function copyDirectoryIfMissing(source, destination) {
  if (!fs.existsSync(source)) return;
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const sourceEntry = path.join(source, entry.name);
    const destinationEntry = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryIfMissing(sourceEntry, destinationEntry);
    } else if (entry.isFile()) {
      copyFileIfMissing(sourceEntry, destinationEntry);
    }
  }
}

function ensureDataLayout() {
  const dataDir = getDataDir();
  const seedDir = resourcePath('seed');
  fs.mkdirSync(dataDir, { recursive: true });

  for (const filename of ['config.json', 'players.json', 'teams.json', 'match.json', 'matches.json']) {
    copyFileIfMissing(path.join(seedDir, filename), path.join(dataDir, filename));
  }

  copyDirectoryIfMissing(path.join(seedDir, 'player-photos'), path.join(dataDir, 'player-photos'));
  copyDirectoryIfMissing(path.join(seedDir, 'team-logos'), path.join(dataDir, 'team-logos'));
  copyDirectoryIfMissing(path.join(seedDir, 'event-icons'), path.join(dataDir, 'event-icons'));
  copyDirectoryIfMissing(path.join(seedDir, 'event-ads'), path.join(dataDir, 'event-ads'));
}

// A reader sees either the previous complete file or the new one.
function writeJsonAtomic(file, value) {
  const json = JSON.stringify(value, null, 2);
  const tmp = file + '.' + process.pid + '.' + require('node:crypto').randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, json, { flag: 'wx', flush: true });
    fs.renameSync(tmp, file);
  } catch (error) {
    try { fs.unlinkSync(tmp); } catch {}
    throw error;
  }
}

function readJson(file, fallback) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
  const value = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!value || typeof value !== 'object' || Array.isArray(value) !== Array.isArray(fallback)
      || (Array.isArray(value) && value.some(row => !row || typeof row !== 'object' || Array.isArray(row)))) {
    throw new TypeError('Invalid data in ' + path.basename(file));
  }
  return value;
}

module.exports = {
  readJson, writeJsonAtomic,
  getResourceDir,
  getDataDir,
  resourcePath,
  dataPath,
  ensureDataLayout,
};
