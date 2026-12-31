const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {EventEmitter} = require('node:events');
function fixture() {
  const timers = new Map();
  class Window extends EventEmitter {
    webContents = new EventEmitter();
    loadURL(url) { this.url=url; return new Promise((ok,no)=>{this.load=ok;this.fail=no}); }
    isDestroyed(){return !!this.dead}
    destroy(){this.dead=true;this.emit('closed')}
    isVisible(){return !!this.visible}
    showInactive(){this.visible=true}
    setBounds(){} setIgnoreMouseEvents(){} setAlwaysOnTop(){} setVisibleOnAllWorkspaces(){} setContentProtection(){}
  }
  const code=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
  const env={path,__dirname,app:{isPackaged:false},overlayWin:null,serverReady:true,serverPort:4517,
    screen:{getPrimaryDisplay:()=>({bounds:{width:1920,height:1080}})},BrowserWindow:Window,
    isQuitting:false,console:{log(){},error(){}},sendDashboardStatus(){},updateTrayMenu(){},
    require:()=>({reloadConfig:()=>({server:{port:3000}})}),
    setTimeout(fn,ms){timers.set(fn,ms);return fn},clearTimeout(fn){timers.delete(fn)},
    run(ms){const job=[...timers].find(([,delay])=>delay===ms);assert.ok(job);timers.delete(job[0]);job[0]()},timers};
  vm.runInNewContext(code.slice(code.indexOf('let overlayPhase ='),code.indexOf('const matchKeys')),env);
  env.createOverlay();
  return env;
}
test('Wave requires both page and init; stale callbacks cannot unlock a replacement',async()=>{
  const e=fixture(),old=e.overlayWin;
  assert.match(old.url, /:4517\//);
  old._reportHud('ready');
  assert.equal(e.isOverlayRunning(),false);
  e.reloadOverlay();
  old.load();old._reportHud('ready');
  const current=e.overlayWin;
  current.load();await Promise.resolve();
  assert.equal(e.isOverlayRunning(),false);
  current._reportHud('ready');
  assert.ok(e.isOverlayRunning());
  current._reportHud('offline');
  assert.equal(e.isOverlayRunning(),false);
  current._reportHud('ready');
  assert.ok(e.isOverlayRunning());
  current.emit('unresponsive');current.emit('responsive');
  assert.deepEqual([...e.timers.values()],[30000]);
  e.closeOverlay();assert.equal(e.timers.size,0);
});
test('missing init and repeated page failures stop after three retries and allow manual retry',async()=>{
  const e=fixture();
  e.overlayWin.load();await Promise.resolve();e.run(12000);
  for(const ms of [500,1000,2000]){
    assert.equal(e.overlayStatus().phase,'recovering');
    e.run(ms);e.overlayWin.fail(Error('offline'));await Promise.resolve();
  }
  assert.equal(e.overlayStatus().phase,'failed');
  assert.equal(e.timers.size,0);
  e.toggleOverlay();assert.equal(e.overlayStatus().phase,'opening');
  e.overlayWin.emit('unresponsive');e.run(8000);
  e.toggleOverlay();assert.equal(e.timers.size,0);
});
