const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

function fixture() {
  const code = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const webContents = new EventEmitter();
  const opened = [];
  const dashboardWin = { webContents, isDestroyed: () => false };
  const hooks = {};
  webContents.setWindowOpenHandler = fn => { hooks.open = fn };
  const scope = {
    dashboardWin, URL, desktopText: key => key, desktopFailure: key => key,
    shell: { openExternal: async url => { opened.push(url) } },
    ipcMain: { handle: (key,fn) => { hooks[key] = fn }, on() {} },
  };
  vm.runInNewContext(code.slice(code.indexOf('const dashboardLinks ='), code.indexOf('function createDashboard('))
    + 'routeDashboardLinks(dashboardWin);'
    + code.slice(code.indexOf('const getDashboardForEvent ='), code.indexOf("ipcMain.handle('set-tips")),scope);
  return { opened, hooks, webContents };
}

test('dashboard links reach the default browser once per action', async () => {
  const { opened, hooks, webContents } = fixture();
  const targets = [
    'https://space.bilibili.com/351008262',
    'https://github.com/Currenchan1115/Mew-HUD',
    'https://github.com/Currenchan1115/Mew-HUD/releases',
    'https://pan.quark.cn/s/010aade0407e',
    'https://sb6657.cn/memes/AllBarrage',
  ];
  for (const url of targets) {
    const result = await hooks['open-external']({sender:webContents},url);
    assert.equal(result.success,true);
  }
  assert.deepEqual(opened, targets);
  assert.equal(hooks.open({url:targets[0]}).action,'deny');
  let prevented = false;
  webContents.emit('will-navigate',{preventDefault(){prevented=true}},targets[1]);
  assert.equal(prevented,true);
  assert.deepEqual(opened.slice(targets.length), targets.slice(0,2));
});
