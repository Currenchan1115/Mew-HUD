// Shared with the group3 side cards. Keep filenames relative to the HUD root.
window.mewIcons = (() => {
  const names = Object.assign(Object.create(null), {
    kill:'img01Kill1', death:'img02Death1', money:'img03Money1',
    armor:'11-armor', armor_helmet:'imgVector1', defuser:'img10DefusePliers1', c4:'09-c4',
    smokegrenade:'img04SmokeGrenade1', flashbang:'imgVector', hegrenade:'img07RoundFragGrenade2',
    molotov:'06-molotov', incgrenade:'imgIncendiaryGrenadeVector1', decoy:'13-decoy-grenade',
    awp:'imgSelectedItems3', streak1:'1-kill', streak2:'2-kill', streak3:'3-kill',
    streak4:'4-kill', streak5:'img5Kill1'
  });
  for (const key of ["ak47", "aug", "bizon", "cz75a", "deagle", "elite", "famas", "fiveseven", "g3sg1", "galilar", "glock", "hkp2000", "knife", "m249", "m4a1", "m4a1_silencer", "mac10", "mag7", "mp5sd", "mp7", "mp9", "negev", "nova", "p250", "p90", "revolver", "sawedoff", "scar20", "sg556", "ssg08", "taser", "tec9", "ump45", "usp_silencer", "xm1014"]) names[key]='weapon-'+key;
  const aliases=Object.assign(Object.create(null),{
    smoke:'smokegrenade',frag:'hegrenade',incendiary:'incgrenade',firebomb:'incgrenade',
    inferno:'molotov',m4a4:'m4a1',mp5navy:'mp5sd',usp_silencer_off:'usp_silencer',
    m4a1_silencer_off:'m4a1_silencer',kevlar:'armor',assaultsuit:'armor_helmet',kit:'defuser'
  });
  function key(raw) {
    const k=String(raw||'').toLowerCase().replace(/^(weapon|item)_/,'').replace(/[^a-z0-9_]/g,'');
    return /^(knife|bayonet)/.test(k) ? 'knife' : aliases[k] || k;
  }
  function url(raw) {
    const k=key(raw);
    if (names[k]) {
      const base = names[k].startsWith('weapon-') || k==='awp' ? 'group3/assets/' : 'assets/mew-glyphs/';
      return base+names[k]+'.svg';
    }
    return (location.protocol==='file:'?'http://localhost:3000':'')+'/assets/icons/icons/equipment/'+(k||'world')+'.svg';
  }
  function mark(el,name) {
    if (el.dataset.glyph===name) return;
    el.dataset.glyph=name;
    el.style.setProperty('--mew-glyph',name?'url("'+url(name)+'")':'none');
  }
  function inventory(container,items,held,center=false) {
    if (!container) return;
    const flat=[];
    for (const item of items||[]) {
      const name=key(item?.name||item);
      if (!names[name]) continue;
      const count=Math.min(name==='flashbang'?2:1,Number(item?.count)||1);
      for(let i=0;i<count && flat.length<4;i++)flat.push(name);
    }
    const active=flat.indexOf(key(held));
    const stamp=flat.join(',')+':'+active;
    if (container.dataset.loadout===stamp) return;
    container.dataset.loadout=stamp;
    while(container.children.length>flat.length) container.lastElementChild.remove();
    flat.forEach((name,i)=>{
      const el=container.children[i]||container.appendChild(document.createElement('div'));
      el.className=(center?'cc':'card')+'__equip-icon active'+(i===active?' is-held':'');
      el.style.transform='translateX('+(-i*(center?18:16))+'px)';
      mark(el,name);
    });
  }
  return {key,url,mark,inventory};
})();
