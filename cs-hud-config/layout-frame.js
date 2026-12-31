// A local exhibition round, rendered by 10card-md3 and the group3 card renderer.
(() => {
  let round, last, features, initialState
  const vertical=()=>document.getElementById('verticalSideCards')?.contentWindow
  const xy=[[-1035,-1520],[-1530,-959],[-1991,513],[-450,-620],[-1800,-1700],[701,-1408],[640,-590],[210,357],[-623,567],[110,-1730]]
  const local=(folder,file)=>/^data:image\/(png|jpeg|webp);base64,/i.test(file)?file:'http://localhost:3000/'+folder+'/'+encodeURIComponent(file)
  function sample(info){
    const {hud,rosters,clubs}=info
    const teams=['CT','T'].map((id,i)=>{
      const team=clubs[i]
      return {id,name:team?.gameName||team?.name||id,logo:team?.logo?local('team-logos',team.logo):'',primaryColor:team?.primaryColor}
    })
    const records=Array.from({length:10},(_,i)=>{
      const side=i<5?0:1, profile=rosters[side]?.[i%5], teamId=teams[side].id
      // Empty slots still need measurable cards, but never borrow a portrait.
      return {...profile,teamId,steamId:String(76561190000000000n+BigInt(i)),displayName:profile?.displayName||profile?.demoName||teamId+' '+(i%5+1),
        photo:profile?.photo?local('player-photos',profile.photo):'',photoCenter:profile?.photoCenter?local('player-photos',profile.photoCenter):''}
    })
    const players=records.map((r,i)=>{
      const name='weapon_'+['m4a1_silencer','awp','m4a1','famas','m4a1_silencer','ak47','ak47','awp','galilar','ak47'][i]
      return {steamid:r.steamId,name:r.displayName,team:r.teamId,observerSlot:i,isObserved:i===1,isAlive:true,
        position:{x:xy[i][0],y:xy[i][1],z:0},forward:{x:Math.cos(i),y:Math.sin(i)},
        kills:18-i,deaths:12+i%3,armor:100,hp:[100,87,100,46,100,94,100,53,100,78][i],hasHelmet:true,hasDefuser:i===2||i===4,
        money:3300-i*250,equipmentValue:5450-i*165,grenades:['smokegrenade','flashbang','hegrenade'].slice(i%3).map(type=>({type,count:1})),
        weapons:{active:name,primary:name,activeAmmo:{clip:i===1?5:23,reserve:i===1?30:90},slots:{weapon_0:{name,state:'active',ammo_clip:i===1?5:23,ammo_reserve:i===1?30:90}}}}
    })
    return {type:'init',players:records,teams,config:{hud,features:{...features,radar:true,killFeed:true,scoreboard:true}},
      match:{id:'preview',teamA:'CT',teamB:'T',format:'BO3',currentMapIndex:1,maps:[
        {mapName:'de_dust2',pickedBy:'teamA',scoreA:13,scoreB:10},{mapName:'de_mirage',pickedBy:'teamB'},{mapName:'de_nuke',pickedBy:'decider'}]},
      state:{players,map:{name:'de_mirage',phase:'live',round:19},teams:{CT:{score:11,name:teams[0].name},T:{score:8,name:teams[1].name}},
        roundHistory:[1,1,0,0,1,0,1,1,1,0,1,0,0,1,0,1,0,1,0].map((n,i)=>({
          round:i+1,winner:n?'T':'CT',reason:i%3===0?'kill':n?'bomb':i%2?'time':'defuse'
        })),
        bomb:{state:'carried',carrier:players[6].steamid},round:{phase:'live',timer:{seconds:84}}}}
  }
  function initialize(info){
    features=info.features
    round=sample(info)
    initialState=round.state
    window.setOverlayScale(info.hud.overlayScale)
    window.layoutInit(round)
    showFeed()
    window.MewMusicCard.show(info.music,true)
    const measureFeed=()=>{
      const width=Math.max(0,...Array.from(document.querySelectorAll('.kf__entry'),el=>el.offsetWidth))
      parent.postMessage({type:'mew-layout-feed',width},'*')
    }
    const observer=new ResizeObserver(measureFeed)
    document.querySelectorAll('.kf__entry').forEach(el=>observer.observe(el))
    window.MD3AIInsights.preview({kind:'stats',title:'半场数据',body:round.players[1].displayName+' 已完成 4 次首杀，队伍赢下其中 3 个回合。'})
    document.fonts.ready.then(()=>requestAnimationFrame(()=>parent.postMessage({type:'mew-layout-ready'},'*')))
  }
  function showFeed(){
    const feed=new window.MD3KillFeed({root:document.getElementById('killfeed'),lifetime:86400000})
    const name=i=>round.players[i].displayName
    for(const [a,b,weapon,detail] of [[1,6,'awp',{headshot:true}],[5,3,'ak47',{assisterName:name(7)}],[1,8,'awp',{roundKills:2,penetrated:true}]]){
      feed.addEvent({killerTeam:a<5?'ct':'t',victimTeam:b<5?'ct':'t',killerName:name(a),victimName:name(b),weapon,...detail})
    }
  }
  function simulate(mode){
    const players=initialState.players.map((p,i)=>{
      if(mode==='death'&&[0,6].includes(i)||mode==='clutch'&&![1,5,8].includes(i))return {...p,isAlive:false,hp:0}
      if(mode==='flash'&&[1,4,5].includes(i))return {...p,isFlashed:true,flashDuration:255}
      return {...p}
    })
    const timeout=mode==='pause'?{active:true,team:'CT',duration:30,seconds:21}:{active:false}
    round.state={...initialState,players,timeout,bomb:{...initialState.bomb,carrier:players[mode==='clutch'||mode==='death'?5:6].steamid}}
    window.layoutState({type:'state',state:round.state})
    vertical()?.postMessage({type:'layout-sample',sample:{type:'state',state:round.state}},'*')
  }
  function render(msg){
    const {hud,clean,focus}=msg
    document.body.classList.toggle('simple-center-card-mode',hud.simpleCenterCardMode)
    document.body.classList.toggle('camera-connection-mode',hud.cameraConnectionMode)
    if(msg.role!==last?.role) {
      window.toggleStatsBoard?.(msg.role==='table')
      if(msg.role==='team'||last?.role==='team'){
        round.config.hud={...hud,autoCollapseTeamNames:msg.role==='team'?false:hud.autoCollapseTeamNames}
        window.layoutInit(round)
        if(!document.getElementById('killfeed').childElementCount)showFeed()
      }
    }
    document.body.style.opacity=clean?hud.overlayOpacity:1
    if(msg.scenario!==last?.scenario)simulate(msg.scenario)
    window.MewType?.apply(hud.typography,hud.fontSources)
    window.setComponentLayout(hud.componentLayout,hud.componentScale)
    if(msg.panel!==(last?.panel||0))window.mewMatch?.toggle(7+(msg.panel||last.panel))
    if(msg.barStage!==last?.barStage)window.md3Radar?.setBarStage(msg.barStage)
    for(const [k,id] of [['scoreboard','topScoreboard'],['radar','radar-container'],['killFeed','killfeed'],['music','mew-music-host']]){
      document.getElementById(id).style.setProperty('--mew-preview-alpha',String(features[k]||(!clean&&focus===k)?1:clean?0:.35))
    }
    vertical()?.postMessage({type:'layout-edit',hud},'*')
    last=msg
  }
  window.addEventListener('message',event=>{
    if(event.source===vertical()&&event.data?.type==='columns-ready'&&round){
      vertical().postMessage({type:'layout-sample',sample:round},'*')
      if(last)vertical().postMessage({type:'layout-edit',hud:last.hud},'*')
      return
    }
    if(event.source!==parent||event.data?.type!=='mew-layout')return
    if(!round)initialize(event.data)
    if(last && ['cameraConnectionMode','simpleCenterCardMode','sideCardLayout','waveSideCards','hudColorMode','radarPlayerMode']
      .some(k=>last.hud[k]!==event.data.hud[k])){
      round.config.hud={...event.data.hud,autoCollapseTeamNames:event.data.role==='team'?false:event.data.hud.autoCollapseTeamNames}
      window.layoutInit(round)
      const feed=document.getElementById('killfeed')
      if(!feed.childElementCount)showFeed()
    }
    render(event.data)
  })
})()
