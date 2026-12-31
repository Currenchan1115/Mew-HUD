const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {fork} = require('node:child_process');
const {once,EventEmitter} = require('node:events');
const WS = require('ws');
const Broadcaster = require('../websocket');
const {writeJsonAtomic} = require('../runtime-paths');

test('failed file replacement leaves the previous data intact', t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mew-write-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const p=path.join(dir,'archive.json');
  writeJsonAtomic(p,[1]);
  t.mock.method(fs,'renameSync',()=>{throw Error('locked')});
  assert.throws(()=>writeJsonAtomic(p,[2]),/locked/);
  assert.deepEqual(JSON.parse(fs.readFileSync(p)),[1]);
  assert.deepEqual(fs.readdirSync(dir),['archive.json']);
});

test('one stalled socket does not stall other HUDs or leave a heartbeat running', t=>{
  const b=new Broadcaster(null,{},()=>({}));
  b.wss={}; b._sendInit=()=>{};
  let beat;
  t.mock.method(global,'setInterval',fn=>{beat=fn;return {unref(){}}});
  const slow=Object.assign(new EventEmitter(),{readyState:1,terminate(){this.closed=true},ping(){this.pings=(this.pings||0)+1}});
  b._handleConnection(slow,{});
  beat(); slow.emit('pong'); beat();
  assert.equal(slow.pings,2);beat();assert.ok(slow.closed);assert.equal(b.clients.size,0);
  const peer={readyState:1,send(x){this.got=JSON.parse(x)}};
  slow.bufferedAmount=5*1024*1024;slow.closed=false;
  b.clients.add(slow);b.clients.add(peer);
  b.broadcastState({map:{name:'de_mirage'}},new Set(['map']));
  assert.ok(slow.closed);assert.equal(peer.got.map.name,'de_mirage');assert.equal(b.clients.size,1);
});

test('real HTTP, reconnect, shared assets, damaged archives and parent exit', {timeout:18000}, async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mew-fork-'));
  const file=n=>path.join(dir,n);
  const save=(n,x)=>writeJsonAtomic(file(n+'.json'),x);
  const read=n=>JSON.parse(fs.readFileSync(file(n+'.json')));
  save('config',{server:null,hud:null,application:{preserve:true}});
  save('players',[{id:'p',steamId:'11',teamId:'t',photo:'both.png',photoCenter:'solo.png',obsSource:'cam'},
    {id:'q',steamId:'12',teamId:'t',photoCenter:'both.png'}]);
  save('teams',[{id:'t',logo:'same.svg'},{id:'u',logo:'same.svg'}]);
  save('match',{});save('matches',[]);
  const child=fork(path.resolve(__dirname,'../server.js'),[],{silent:true,env:{...process.env,PORT:'0',UMA_HUD_DATA_DIR:dir,UMA_HUD_RESOURCE_DIR:path.resolve(__dirname,'..')}});
  const closed=once(child,'exit');
  t.after(async()=>{if(child.exitCode===null)child.kill();await closed;fs.rmSync(dir,{recursive:true,force:true})});
  child.stderr.pipe(process.stderr);child.stdout.resume();
  const [msg]=await Promise.race([once(child,'message'),closed.then(()=>{throw Error('server quit early')})]);
  assert.equal(msg.type,'server-ready');
  const root='http://127.0.0.1:'+msg.port;
  const call=(p,body,method=body?'POST':'GET')=>fetch(root+p,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await (await call('/api/status')).json()).endpoints.ws,'ws://localhost:'+msg.port+'/ws');
  const connect=async()=>{
    const socket=new WS(root.replace('http','ws')+'/ws');
    const [data]=await once(socket,'message');socket.close();return JSON.parse(data);
  };
  assert.equal((await connect()).players.length,2);
  const glyph=fs.readFileSync(path.resolve(__dirname,'../hud/fonts/BarlowCondensed-Black.ttf'));
  const glyphId=require('node:crypto').createHash('sha256').update(glyph).digest('hex')+'.ttf';
  fs.mkdirSync(file('hud-fonts'),{recursive:true});
  fs.writeFileSync(file('hud-fonts/'+glyphId),glyph);
  assert.deepEqual(Buffer.from(await (await call('/hud-fonts/'+glyphId)).arrayBuffer()),glyph);
  assert.equal((await call('/hud-fonts/'+glyphId+'.json')).status,404);
  assert.equal((await call('/hud-fonts/config.json')).status,404);
  const slot='/api/session-players/slot-CT-1';
  const edit={matchId:'',baseId:'p',patch:{displayName:'TEMP'}};
  assert.ok((await call(slot,edit,'PUT')).ok);
  assert.equal((await call(slot,{...edit,baseId:'q',image:'invalid',rebind:true},'PUT')).status,400);
  assert.equal((await call(slot,{matchId:'old'},'DELETE')).status,409);
  assert.equal((await call('/api/session-players?matchId=old')).status,409);
  const [retained]=await (await call('/api/session-players?matchId=')).json();
  assert.equal(retained.displayName,'TEMP');
  assert.equal(retained.sessionBaseId,'p');
  assert.ok((await call(slot,{matchId:''},'DELETE')).ok);
  assert.deepEqual((await (await call('/api/live-state?includeMatch=1')).json()).activeMatch,{});
  const res=await call('/api/players',{steamId:'11',displayName:'NEW'});
  const p=await res.json();assert.equal(p.id,'p');assert.equal(p.obsSource,'cam');assert.equal(p.photoCenter,'solo.png');
  for(const image of ['player-photos/both.png','player-photos/solo.png','team-logos/same.svg'])fs.writeFileSync(file(image),'test');
  const roster=[{id:'p',previous:'11',steam:'76561198000000101',side:'CT'},
    {id:'q',previous:'12',steam:'76561198000000102',side:'T'}];
  const link=(links,live=false,matchId='')=>call('/api/players/link-roster',{links,live,matchId});
  const before=read('players');
  assert.equal((await link([roster[0],{...roster[1],previous:'changed'}])).status,409);
  assert.equal((await link([roster[0],{...roster[1],steam:roster[0].steam}])).status,409);
  assert.equal((await link(roster,true)).status,409);
  assert.equal((await link(roster,false,'switched')).status,409);
  assert.deepEqual(read('players'),before);
  const saved=await (await link(roster)).json();
  assert.deepEqual(saved.map(p=>p.steamId),roster.map(r=>r.steam));
  assert.equal(saved[0].obsSource,'cam');
  assert.deepEqual(read('players'),saved);
  const accountId=roster[0].steam;
  const endpoint='/api/session-players/'+accountId;
  const payload={map:{name:'de_mirage',round:2,phase:'live'},round:{phase:'live'},
    allplayers:{[accountId]:{team:'CT',name:'Player',observer_slot:1,state:{health:100}}}};
  assert.ok((await call('/gsi',payload)).ok);
  const layout=await (await call(endpoint,{matchId:'',baseId:'p',patch:{waveOffX:32}},'PUT')).json();
  assert.equal(layout[0].sessionKind,'layout');
  const custom=await (await call(endpoint,edit,'PUT')).json();
  assert.equal(custom[0].sessionKind,'custom');
  const direct={...roster[0],previous:accountId,owners:['p']};
  assert.equal((await link([direct],true)).status,409);
  assert.equal((await connect()).players.find(p=>p.steamId===accountId).displayName,'TEMP');
  assert.ok((await link([{...direct,replaceSession:true}],true)).ok);
  assert.deepEqual(await (await call('/api/session-players')).json(),[]);
  assert.deepEqual((await connect()).players,saved);
  assert.deepEqual(read('players'),saved);
  // Real roster rebinds use one atomic update even when old aliases and
  // duplicate profiles refer to the same account.
  const [a,b]=roster.map(row=>row.steam);
  const account=BigInt(a)-76561197960265728n;
  const dup={id:'alias',steamId:'[U:1:'+account+']',displayName:'Alias',waveOffX:22};
  const old={id:'legacy',steamId:'STEAM_1:'+account%2n+':'+account/2n,obsSource:'Studio'};
  const extra={id:'unrelated',steamId:'76561198000000345'};
  const original=[...saved,dup,old,extra];
  save('players',original);
  const transfer={id:'q',steam:a,previous:b,owners:['p','alias','legacy'],side:'CT'};
  assert.equal((await link([{...transfer,owners:['p']}])).status,409);
  assert.equal((await link([transfer,{...transfer,steam:b}])).status,409);
  assert.deepEqual(read('players'),original);
  const moved=await (await link([transfer])).json();
  assert.deepEqual(moved,[{...saved[0],steamId:''},{...saved[1],steamId:a},
    {...dup,steamId:''},{...old,steamId:''},extra]);
  assert.deepEqual(read('players'),moved);
  assert.deepEqual((await connect()).players,moved);
  assert.equal((await link([transfer])).status,409);
  assert.ok((await link([{id:'p',steam:a,previous:'',owners:['q']}])).ok);
  assert.deepEqual(read('players').map(p=>p.steamId),[a,'','','',extra.steamId]);
  save('players',original);
  assert.ok((await link([{id:'p',previous:a,steam:a,owners:['legacy','alias','p']}])).ok);
  assert.deepEqual(read('players').map(p=>p.steamId),[a,b,'','',extra.steamId]);
  save('players',saved);
  const swap=[{id:'q',steam:a,previous:b,owners:['p']},{id:'p',steam:b,previous:a,owners:['q']}];
  assert.ok((await link(swap)).ok);
  assert.deepEqual(read('players'),[{...saved[0],steamId:b},{...saved[1],steamId:a}]);
  assert.ok((await link([{id:'p',previous:b,steam:a,owners:['q']},{id:'q',previous:a,steam:b,owners:['p']}])).ok);
  assert.deepEqual(read('players'),saved);
  for(let n=0;n<12;n++){
    const patch=n%2?{waveOffX:n}:{displayName:'name-'+n};
    assert.ok((await call('/api/players/p',patch,'PUT')).ok);
  }
  assert.equal(read('players')[0].displayName,'name-10');
  assert.equal(read('players')[0].waveOffX,11);
  assert.equal(read('players')[0].obsSource,'cam');
  const veto=[{action:'ban',team:'teamA',mapName:'de_mirage'},{action:'pick',team:'teamB',mapName:'de_dust2'}];
  const activeBefore=read('match');
  const copy=await (await call('/api/matches?activate=0',{id:'draft',teamA:'a',teamB:'b',veto})).json();
  assert.deepEqual(copy.veto,veto);
  assert.deepEqual(read('match'),activeBefore);
  assert.ok((await call('/api/matches/draft',{format:'BO3'},'PUT')).ok);
  assert.deepEqual(read('matches').find(x=>x.id==='draft').veto,veto);
  assert.deepEqual(read('match'),activeBefore);
  const records=['first','second'].map(id=>({id,teamA:id,teamB:'other'}));
  save('matches',records);
  let previous='';
  for(let n=0;n<10;n++){
    const id=records[n%2].id;
    assert.ok((await call('/api/matches/'+id+'/activate',{},'POST')).ok);
    assert.deepEqual(await (await call('/api/session-players')).json(),[]);
    assert.ok((await call(slot,{...edit,matchId:id},'PUT')).ok);
    assert.equal((await call(slot,{matchId:previous},'DELETE')).status,409);
    assert.equal((await (await call('/api/live-state?includeMatch=1')).json()).activeMatch.id,id);
    previous=id;
  }
  assert.deepEqual(read('matches'),records);
  assert.ok((await call(slot,{matchId:previous},'DELETE')).ok);
  save('match',{});save('matches',[]);
  assert.ok((await call('/api/players/p',undefined,'DELETE')).ok);
  assert.ok(fs.existsSync(file('player-photos/both.png')));assert.ok(!fs.existsSync(file('player-photos/solo.png')));
  assert.ok((await call('/api/teams/t',undefined,'DELETE')).ok);
  assert.equal(read('players')[0].teamId,'');assert.ok(fs.existsSync(file('team-logos/same.svg')));
  save('config',{application:{preserve:'latest'}});
  assert.ok((await call('/api/hud-config',{waveSideCards:true})).ok);
  assert.equal(read('config').application.preserve,'latest');
  assert.equal((await connect()).config.hud.waveSideCards,true);
  for(const [name,url,body] of [['config','/api/features',{playerCards:false}],['players','/api/players',{steamId:'22'}],['teams','/api/teams',{name:'xx'}],['matches','/api/match',{id:'new'}]]){
    fs.writeFileSync(file(name+'.json'),'{');
    assert.equal((await call(url,body)).status,500);
    assert.equal(fs.readFileSync(file(name+'.json'),'utf8'),'{');
  }
  assert.deepEqual(read('match'),{});
  fs.writeFileSync(file('match.json'),'{');
  const pkt={map:{name:'de_mirage',round:2,phase:'live',team_ct:{score:1},team_t:{score:1}},round:{phase:'live'},allplayers:{'11':{team:'CT',name:'test',state:{health:100},weapons:{weapon_0:null,weapon_1:{name:33}}}}};
  assert.ok((await call('/gsi',pkt)).ok);
  const init=await connect();
  assert.equal(init.config.hud.waveSideCards,true);
  assert.equal(init.state.map.name,'de_mirage');assert.equal(init.state.players[0].name,'test');
  child.disconnect();assert.equal((await closed)[0],0);
});
test('server recovery is bounded and ignores stale exit, startup failure and intentional stop',()=>{
  const code=fs.readFileSync(path.resolve(__dirname,'../main.js'),'utf8');
  const lifecycle=code.slice(code.indexOf('let serverReady ='),code.indexOf('function createTrayIcon()'))+
    code.slice(code.indexOf('const deskIssues ='),code.indexOf('let overlayReason ='));
  const jobs=new Set(),children=[];
  const env={path,__dirname,serverProcess:null,isQuitting:false,dashboardWin:null,
    console:{log(){},warn(){},error(){}},publishMusicPhase(){},overlayServerChanged(){},process:{env:{}},
    setTimeout(fn,ms){const task={fn,ms};jobs.add(task);return task},
    clearTimeout(task){jobs.delete(task)},
    fork(){const c=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),stderr:new EventEmitter(),kill(){}});children.push(c);return c}};
  require('node:vm').runInNewContext(lifecycle,env);
  env.startServer();children[0].emit('close',1);
  assert.equal(require('node:vm').runInNewContext('deskIssues.length',env),1);
  assert.equal(jobs.size,0);
  env.startServer();
  for(let i=0;i<4;i++){
    const c=children.at(-1);
    c.emit('message',{type:'server-ready'});c.emit('exit',1);
    if(i===3)break;
    assert.equal(jobs.size,1);
    const task=[...jobs][0];jobs.delete(task);assert.equal(task.ms,1000*2**i);task.fn();
    c.emit('close',1);assert.equal(env.serverProcess,children.at(-1));
  }
  assert.equal(jobs.size,0);
  env.startServer();children.at(-1).emit('message',{type:'server-ready'});
  env.stopServer();children.at(-1).emit('exit',1);assert.equal(jobs.size,0);
});
